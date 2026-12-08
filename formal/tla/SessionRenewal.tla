---------------------------- MODULE SessionRenewal ----------------------------
(***************************************************************************)
(* Concurrent session renewal across CLI/TUI processes, with the two       *)
(* credential stores, crash points and a racing logout.                    *)
(*                                                                         *)
(* Code map:                                                               *)
(*   Start, AcquireLock, Recheck, release  src/lib/auth-runtime.ts         *)
(*                                         createAuthRuntime().ensure      *)
(*   ReadCookie                            src/lib/auth-broker.ts          *)
(*                                         renewFromStoredCookie           *)
(*   Http, Declined                        auth-broker.ts                  *)
(*                                         sessionFromHttpRefresh ->       *)
(*                                         api.ts refreshAccessToken...    *)
(*   PersistCookie                         auth-broker.ts                  *)
(*                                         persistCapturedRefreshCookie    *)
(*   SaveSession                           auth-runtime.ts adapter.save-   *)
(*                                         Session -> session.ts saveSession*)
(*   lock                                  session.ts withSessionRefreshLock*)
(*                                         (abstracted as one atomic step) *)
(*   Reclaim                               session.ts recoverStaleRefresh- *)
(*                                         Lock (owner crashed, lease out) *)
(*   Lo*                                   src/lib/sign-out.ts             *)
(*                                         signOutEverywhere               *)
(*   Server side                           doubtfire-api authentication_api*)
(*                                         POST /auth/access-token, DELETE *)
(*                                         /auth                           *)
(*                                                                         *)
(* Variables                                                               *)
(*   sessFile    session.json: an access-token id or None                  *)
(*   cookieFile  refresh cookie in the managed browser-state store         *)
(*   fresh       access tokens whose expiry is still in the future         *)
(*   srvRefresh  refresh cookies the server accepts                        *)
(*   rotatedAway refresh cookies the server replaced during a renewal      *)
(*   lock        holder of the refresh lock                                *)
(*   pc, cached, cookieRead, respTok, respCookie, outcome, crashedIn       *)
(*               per-process locals of ensure()                            *)
(*   lo, loSess, loCookie  progress of the logout process                  *)
(*                                                                         *)
(* Rotate = TRUE models a server that rotates the refresh cookie on        *)
(* renewal. Upstream doubtfire-api 11.1.x does not (POST /auth/access-token*)
(* sets no cookie), but the client code handles a rotated cookie, so both  *)
(* settings are checked.                                                   *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Procs, None, MaxId, MaxExpire, MaxCrash, Rotate, WithLogout,
          LogoutUnderLock,
          Bug_NoLock, Bug_NoRecheck, Bug_SaveBeforeCookie,
          Bug_ClearOnDecline, Bug_CookieReadOutsideLock

VARIABLES pc, lock, sessFile, cookieFile, fresh, srvRefresh, rotatedAway,
          nextId, expired, cached, cookieRead, respTok, respCookie, outcome,
          crashedIn, lo, loSess, loCookie

vars == <<pc, lock, sessFile, cookieFile, fresh, srvRefresh, rotatedAway,
          nextId, expired, cached, cookieRead, respTok, respCookie, outcome,
          crashedIn, lo, loSess, loCookie>>

CS == {"recheck", "readCookie", "http", "persistCookie", "saveSession", "release"}
Ids == 0..(MaxId + 2)
IdOrNone == Ids \cup {None}

TypeOK ==
  /\ pc \in [Procs -> {"start", "wantLock", "done", "crashed"} \cup CS]
  /\ lock \in Procs \cup {None, "logout"}
  /\ sessFile \in IdOrNone
  /\ cookieFile \in IdOrNone
  /\ fresh \subseteq Ids
  /\ srvRefresh \subseteq Ids
  /\ rotatedAway \subseteq Ids
  /\ nextId \in Ids
  /\ expired \in 0..MaxExpire
  /\ cached \in [Procs -> IdOrNone]
  /\ cookieRead \in [Procs -> IdOrNone]
  /\ respTok \in [Procs -> IdOrNone]
  /\ respCookie \in [Procs -> IdOrNone]
  /\ outcome \in [Procs -> {"none", "ready", "auth_required"}]
  /\ crashedIn \in [Procs -> CS \cup {"none"}]
  /\ lo \in {"idle", "remote", "locking", "clearing", "done"}
  /\ loSess \in BOOLEAN /\ loCookie \in BOOLEAN

\* Start: one usable-looking session (token 1) and one refresh cookie (2).
Init ==
  /\ pc = [p \in Procs |-> "start"]
  /\ lock = None
  /\ sessFile = 1 /\ cookieFile = 2
  /\ fresh = {1} /\ srvRefresh = {2} /\ rotatedAway = {}
  /\ nextId = 2 /\ expired = 0
  /\ cached = [p \in Procs |-> None]
  /\ cookieRead = [p \in Procs |-> None]
  /\ respTok = [p \in Procs |-> None]
  /\ respCookie = [p \in Procs |-> None]
  /\ outcome = [p \in Procs |-> "none"]
  /\ crashedIn = [p \in Procs |-> "none"]
  /\ lo = "idle" /\ loSess = FALSE /\ loCookie = FALSE

IsFresh(tok) == tok # None /\ tok \in fresh

srvVars == <<fresh, srvRefresh, rotatedAway, nextId, expired>>
loVars == <<lo, loSess, loCookie>>
locals == <<cached, cookieRead, respTok, respCookie>>

Finish(p, result) ==
  /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ outcome' = [outcome EXCEPT ![p] = result]

\* ensure(): cached = loadSession(); fresh enough -> ready without a lock.
Start(p) ==
  /\ pc[p] = "start"
  /\ cached' = [cached EXCEPT ![p] = sessFile]
  /\ cookieRead' = [cookieRead EXCEPT ![p] =
                      IF Bug_CookieReadOutsideLock THEN cookieFile ELSE @]
  /\ IF IsFresh(sessFile)
       THEN Finish(p, "ready")
       ELSE pc' = [pc EXCEPT ![p] = "wantLock"] /\ UNCHANGED outcome
  /\ UNCHANGED <<lock, sessFile, cookieFile, srvVars, respTok, respCookie,
                 crashedIn, loVars>>

AcquireLock(p) ==
  /\ pc[p] = "wantLock"
  /\ IF Bug_NoLock THEN UNCHANGED lock
                   ELSE lock = None /\ lock' = p
  /\ pc' = [pc EXCEPT ![p] = "recheck"]
  /\ UNCHANGED <<sessFile, cookieFile, srvVars, locals, outcome, crashedIn, loVars>>

\* insideLock = loadSession(): another process may have renewed meanwhile.
Recheck(p) ==
  /\ pc[p] = "recheck"
  /\ IF IsFresh(sessFile) /\ ~Bug_NoRecheck
       THEN pc' = [pc EXCEPT ![p] = "release"]
            /\ outcome' = [outcome EXCEPT ![p] = "ready"]
       ELSE pc' = [pc EXCEPT ![p] = "readCookie"] /\ UNCHANGED outcome
  /\ UNCHANGED <<lock, sessFile, cookieFile, srvVars, locals, crashedIn, loVars>>

ReadCookie(p) ==
  /\ pc[p] = "readCookie"
  /\ LET c == IF Bug_CookieReadOutsideLock THEN cookieRead[p] ELSE cookieFile IN
     /\ cookieRead' = [cookieRead EXCEPT ![p] = c]
     /\ IF c = None
          THEN pc' = [pc EXCEPT ![p] = "release"]
               /\ outcome' = [outcome EXCEPT ![p] = "auth_required"]
          ELSE pc' = [pc EXCEPT ![p] = "http"] /\ UNCHANGED outcome
  /\ UNCHANGED <<lock, sessFile, cookieFile, srvVars, cached, respTok,
                 respCookie, crashedIn, loVars>>

\* POST /auth/access-token accepted: a new access token, maybe a new cookie.
Http(p) ==
  /\ pc[p] = "http"
  /\ cookieRead[p] \in srvRefresh
  /\ nextId + 2 <= MaxId + 2
  /\ LET tok == nextId + 1
         ck  == nextId + 2 IN
     /\ fresh' = fresh \cup {tok}
     /\ respTok' = [respTok EXCEPT ![p] = tok]
     /\ IF Rotate
          THEN /\ srvRefresh' = (srvRefresh \ {cookieRead[p]}) \cup {ck}
               /\ rotatedAway' = rotatedAway \cup {cookieRead[p]}
               /\ respCookie' = [respCookie EXCEPT ![p] = ck]
          ELSE UNCHANGED <<srvRefresh, rotatedAway, respCookie>>
     /\ nextId' = nextId + 2
  /\ pc' = [pc EXCEPT ![p] = IF Bug_SaveBeforeCookie THEN "saveSession"
                                                     ELSE "persistCookie"]
  /\ UNCHANGED <<lock, sessFile, cookieFile, expired, cached, cookieRead,
                 outcome, crashedIn, loVars>>

\* The server declines the cookie: both stores must be left as they are.
Declined(p) ==
  /\ pc[p] = "http"
  /\ cookieRead[p] \notin srvRefresh
  /\ pc' = [pc EXCEPT ![p] = "release"]
  /\ outcome' = [outcome EXCEPT ![p] = "auth_required"]
  /\ IF Bug_ClearOnDecline
       THEN sessFile' = None /\ cookieFile' = None
       ELSE UNCHANGED <<sessFile, cookieFile>>
  /\ UNCHANGED <<lock, srvVars, locals, crashedIn, loVars>>

PersistCookie(p) ==
  /\ pc[p] = "persistCookie"
  /\ cookieFile' = IF respCookie[p] = None THEN cookieFile ELSE respCookie[p]
  /\ pc' = [pc EXCEPT ![p] = IF Bug_SaveBeforeCookie THEN "release"
                                                     ELSE "saveSession"]
  /\ outcome' = [outcome EXCEPT ![p] = IF Bug_SaveBeforeCookie THEN "ready" ELSE @]
  /\ UNCHANGED <<lock, sessFile, srvVars, locals, crashedIn, loVars>>

SaveSession(p) ==
  /\ pc[p] = "saveSession"
  /\ sessFile' = respTok[p]
  /\ pc' = [pc EXCEPT ![p] = IF Bug_SaveBeforeCookie THEN "persistCookie"
                                                     ELSE "release"]
  /\ outcome' = [outcome EXCEPT ![p] = IF Bug_SaveBeforeCookie THEN @ ELSE "ready"]
  /\ UNCHANGED <<lock, cookieFile, srvVars, locals, crashedIn, loVars>>

Release(p) ==
  /\ pc[p] = "release"
  /\ lock' = IF lock = p THEN None ELSE lock
  /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ UNCHANGED <<sessFile, cookieFile, srvVars, locals, outcome, crashedIn, loVars>>

Crash(p) ==
  /\ pc[p] \in CS
  /\ Cardinality({q \in Procs : pc[q] = "crashed"}) < MaxCrash
  /\ crashedIn' = [crashedIn EXCEPT ![p] = pc[p]]
  /\ pc' = [pc EXCEPT ![p] = "crashed"]
  /\ UNCHANGED <<lock, sessFile, cookieFile, srvVars, locals, outcome, loVars>>

\* A crashed owner stops its heartbeat; the lease runs out and is reclaimed.
Reclaim ==
  /\ lock \in Procs /\ pc[lock] = "crashed"
  /\ lock' = None
  /\ UNCHANGED <<pc, sessFile, cookieFile, srvVars, locals, outcome, crashedIn, loVars>>

\* Time passes: the stored access token expires.
Expire ==
  /\ expired < MaxExpire
  /\ sessFile # None /\ sessFile \in fresh
  /\ fresh' = fresh \ {sessFile}
  /\ expired' = expired + 1
  /\ UNCHANGED <<pc, lock, sessFile, cookieFile, srvRefresh, rotatedAway, nextId,
                 locals, outcome, crashedIn, loVars>>

\* signOutEverywhere: loadSession, DELETE /auth (revokes the access token and
\* the refresh token whose cookie it carries), then clearSession and
\* clearAllBrowserSessionState in parallel. With LogoutUnderLock the local
\* clearing waits for the refresh lock; the remote call stays outside it,
\* because its own 401 retry takes the same lock.
LoBegin ==
  /\ WithLogout /\ lo = "idle"
  /\ lo' = "remote"
  /\ UNCHANGED <<pc, lock, sessFile, cookieFile, srvVars, locals, outcome, crashedIn,
                 loSess, loCookie>>

LoRemote ==
  /\ lo = "remote"
  /\ fresh' = IF sessFile = None THEN fresh ELSE fresh \ {sessFile}
  /\ srvRefresh' = IF cookieFile = None THEN srvRefresh ELSE srvRefresh \ {cookieFile}
  /\ lo' = "locking"
  /\ UNCHANGED <<pc, lock, sessFile, cookieFile, rotatedAway, nextId,
                 expired, locals, outcome, crashedIn, loSess, loCookie>>

LoLock ==
  /\ lo = "locking"
  /\ IF LogoutUnderLock THEN lock = None /\ lock' = "logout" ELSE UNCHANGED lock
  /\ lo' = "clearing"
  /\ UNCHANGED <<pc, sessFile, cookieFile, srvVars, locals, outcome, crashedIn,
                 loSess, loCookie>>

LoClearSession ==
  /\ lo = "clearing" /\ ~loSess
  /\ sessFile' = None /\ loSess' = TRUE
  /\ UNCHANGED <<pc, lock, cookieFile, srvVars, locals, outcome, crashedIn, lo, loCookie>>

LoClearCookie ==
  /\ lo = "clearing" /\ ~loCookie
  /\ cookieFile' = None /\ loCookie' = TRUE
  /\ UNCHANGED <<pc, lock, sessFile, srvVars, locals, outcome, crashedIn, lo, loSess>>

LoDone ==
  /\ lo = "clearing" /\ loSess /\ loCookie
  /\ lo' = "done"
  /\ lock' = IF lock = "logout" THEN None ELSE lock
  /\ UNCHANGED <<pc, sessFile, cookieFile, srvVars, locals, outcome, crashedIn,
                 loSess, loCookie>>

Logout == LoBegin \/ LoRemote \/ LoLock \/ LoClearSession \/ LoClearCookie \/ LoDone

Step(p) == Start(p) \/ AcquireLock(p) \/ Recheck(p) \/ ReadCookie(p) \/ Http(p)
           \/ Declined(p) \/ PersistCookie(p) \/ SaveSession(p) \/ Release(p)

Next == (\E p \in Procs : Step(p) \/ Crash(p)) \/ Reclaim \/ Expire \/ Logout

Spec == Init /\ [][Next]_vars
        /\ \A p \in Procs : WF_vars(Step(p))
        /\ WF_vars(Reclaim) /\ WF_vars(Logout)

-----------------------------------------------------------------------------
\* P-01  At most one process is inside the renewal critical section.
MutualExclusion == Cardinality({p \in Procs : pc[p] \in CS}) <= 1

\* P-02  A renewal request is only sent while the stored session is not
\*       usable (single flight across processes: the loser reuses the result).
NoRedundantRenewal == \A p \in Procs : pc[p] = "http" => ~IsFresh(sessFile)

CrashedInWindow == \E q \in Procs : crashedIn[q] = "persistCookie"

\* P-03  A renewal never presents a refresh cookie that a sibling renewal
\*       already rotated away (unless a crash lost the replacement).
NeverUsesRotatedCookie ==
  \A p \in Procs :
    (pc[p] = "http" /\ cookieRead[p] \in rotatedAway) => CrashedInWindow

\* P-04  The refresh cookie is stored before the session that depends on it:
\*       the cookie file names a rotated-away cookie only inside the
\*       response -> persistRefreshCookie window.
CookieStoredFirst ==
  (cookieFile # None /\ cookieFile \in rotatedAway) =>
     \/ \E p \in Procs : pc[p] = "persistCookie"
     \/ CrashedInWindow

\* P-05 (finding F-1 when Rotate) The same without the crash allowance.
CookieNeverStranded ==
  (cookieFile # None /\ cookieFile \in rotatedAway) =>
     \E p \in Procs : pc[p] = "persistCookie"

\* P-06  A declined refresh leaves both credential stores untouched.
DeclinePreservesStores ==
  [][(\E p \in Procs : pc[p] = "http" /\ pc'[p] = "release")
       => UNCHANGED <<sessFile, cookieFile>>]_vars

\* P-07  Once logout has finished, no credential is stored. Held because
\*       sign-out clears under the refresh lock (finding F-2 before that).
LogoutIsFinal == lo = "done" => (sessFile = None /\ cookieFile = None)

\* P-08  ready is only reported with a session file that was usable when
\*       the decision was taken; here: a ready process never leaves an empty
\*       session file behind unless logout ran.
ReadyImpliesSession ==
  \A p \in Procs :
    (outcome[p] = "ready" /\ pc[p] = "done" /\ lo = "idle") => sessFile # None

\* P-09  Every ensure() call ends (ready / auth_required) or its process
\*       crashed; a crashed lock owner never blocks the others forever.
Termination == <>(\A p \in Procs : pc[p] \in {"done", "crashed"})
=============================================================================

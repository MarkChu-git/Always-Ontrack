(*
  Which captured credentials may be offered to POST /auth.

  doubtfire-api answers 419 for anything but a pending one-time login token,
  so replaying a live token throws a working credential away (#65, #79).
  Model of `verifyLiveCredential` and `sessionFromPairedCredential` in
  src/lib/login-finalize.ts, over every HTTP status. Catalogue ids are in
  formal/INVARIANTS.md.

  X-01  A credential minted by POST /auth/access-token is never exchanged.
  X-02  An undeclared credential is exchanged only after a definite 401 or
        419; a 403, a 5xx or a transport failure never sends it there.
  X-03  Every credential ends in exactly one of: kept, exchanged, rejected.
*)
module CredentialExchange

type contract =
  | AccessToken  (* minted by POST /auth/access-token: live by definition *)
  | LegacyAuth   (* a one-time token from the sign_in landing URL *)
  | Undeclared   (* a bookmarklet that predates the contract field *)

(* The answer to the one authenticated read. *)
type probe =
  | Status of nat
  | TransportFailure

type verification = | Accepted | Rejected | Unverified

(* src/lib/auth.ts classifyAuthFailure: only 401 and 419 are auth failures. *)
let definite_rejection (status: nat) : bool = status = 401 || status = 419

let verify (p: probe) : verification =
  match p with
  | TransportFailure -> Unverified
  | Status s ->
    if 200 <= s && s < 300 then Accepted
    else if definite_rejection s then Rejected
    else Unverified

type outcome =
  | Kept        (* used as the live API token it already is *)
  | Exchanged   (* offered to POST /auth *)
  | Refused     (* reported as a rejected pairing: pair again *)

(* `exchange_ok`: POST /auth accepted the token. *)
let finalize (c: contract) (p: probe) (exchange_ok: bool) : outcome =
  match c with
  | LegacyAuth -> if exchange_ok then Exchanged else Refused
  | _ ->
    if verify p <> Rejected then Kept
    else if c = AccessToken then Refused
    else if exchange_ok then Exchanged
    else Refused

(* True when the credential was sent to POST /auth at all, accepted or not. *)
let offered_to_exchange (c: contract) (p: probe) : bool =
  match c with
  | LegacyAuth -> true
  | AccessToken -> false
  | Undeclared -> verify p = Rejected

(* X-01 *)
let minted_token_is_never_exchanged (p: probe) (exchange_ok: bool)
  : Lemma (finalize AccessToken p exchange_ok <> Exchanged /\
           not (offered_to_exchange AccessToken p))
  = ()

(* X-02 *)
let undeclared_needs_a_definite_rejection (p: probe)
  : Lemma (offered_to_exchange Undeclared p <==>
           (exists (s: nat). p == Status s /\ (s = 401 \/ s = 419)))
  = match p with
    | TransportFailure -> ()
    | Status s -> ()

let a_403_or_5xx_keeps_the_credential (s: nat) (exchange_ok: bool)
  : Lemma (requires s = 403 \/ (500 <= s /\ s < 600))
          (ensures finalize Undeclared (Status s) exchange_ok = Kept /\
                   finalize AccessToken (Status s) exchange_ok = Kept)
  = ()

(* X-03: `finalize` is total by construction; a kept credential was never offered. *)
let kept_was_never_offered (c: contract) (p: probe) (exchange_ok: bool)
  : Lemma (finalize c p exchange_ok = Kept ==> not (offered_to_exchange c p))
  = ()

let exchanged_was_offered_and_accepted (c: contract) (p: probe) (exchange_ok: bool)
  : Lemma (finalize c p exchange_ok = Exchanged ==> (offered_to_exchange c p /\ exchange_ok))
  = ()

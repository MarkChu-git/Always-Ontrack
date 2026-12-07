# Invariant catalogue

Rules the code relies on without stating them as types or tests, each either
proved or refuted with a counterexample. Four tools are used, each where it
fits:

| Tool | What it checks | How it is tied to the code |
| --- | --- | --- |
| **LemmaScript** (Dafny) | Contracts written as `//@` comments on the real TypeScript | It verifies the source itself; nothing to keep in step |
| **TLA+** (TLC) | Interleavings of several processes, crashes included | Code map in the spec header; behaviour changes are re-modelled by hand |
| **Lean 4** | Properties of a small functional model, for every input | `test/formal-conformance.test.ts` reads the model out of the proof file and compares it with the code |
| **F\*** | The same, for decision tables and string framing | Same conformance test |

Run everything with `bun run formal` (or `formal:tla`, `formal:lean`,
`formal:fstar`, `formal:lemmascript`). CI runs each in
`.github/workflows/formal.yml`.

Every proof is also shown able to fail. Each runner applies **mutants** — one
changed line of a model or of verified source — and fails unless the tool
rejects every one. 19 mutants, 19 rejected.

## Findings

Two invariants did not hold. TLC produced a counterexample for each.

| ID | Invariant that failed | Counterexample | Status |
| --- | --- | --- | --- |
| **F-2** | P-07: once sign-out returns, no credential is stored | Process A is mid-renewal and holds the refresh lock. Sign-out, which took no lock, clears the session and the cookie store. A's response arrives and A saves the renewed session: the user is signed in again after signing out. 15 steps. | **Fixed here.** `signOutEverywhere` now clears local credentials under the refresh lock (`src/lib/sign-out.ts`); `test/sign-out-race.test.ts` fails without it. The pre-fix behaviour is kept as the mutant `LogoutOutsideLock`. |
| **F-1** | P-05: the stored refresh cookie is never one the server has already replaced | The server rotates the cookie on renewal; the process crashes after the response and before `persistRefreshCookie`. The store keeps the replaced cookie and the next renewal is declined. 10 steps. | **Open, by design.** A response and a disk write cannot be made atomic from the client. It needs a server that rotates cookies, which doubtfire-api 11.1.x does not (`Rotate=FALSE` passes). The cost is one extra sign-in. Recorded as an expected violation so it is noticed if the model changes. |

## Proved

### Session renewal across processes — TLA+, `formal/tla/SessionRenewal.tla`

Three processes, one crash, a rotating and a non-rotating server; about 5 000
to 16 000 distinct states per run.

| ID | Invariant | Mutant that breaks it |
| --- | --- | --- |
| P-01 | At most one process is inside the renewal critical section | `NoLock` |
| P-02 | A renewal is sent only while the stored session is not usable | `NoRecheck` |
| P-03 | A renewal never presents a cookie a sibling renewal replaced | `CookieReadOutsideLock` |
| P-04 | The refresh cookie is stored before the session that depends on it | `SaveBeforeCookie` |
| P-06 | A declined refresh leaves both credential stores untouched | `ClearOnDecline` |
| P-07 | Once sign-out returns, no credential is stored | `LogoutOutsideLock` |
| P-08 | "ready" is reported only with a session file in place | — |
| P-09 | Every `ensure()` ends, and a crashed lock owner blocks nobody forever | — |

### Verified TypeScript — LemmaScript, `formal/lemmascript/`

44 verification conditions on the shipped source of five files.

| ID | Where | Invariant | Mutant |
| --- | --- | --- | --- |
| S-01 | `session.ts` `isRefreshLockFresh` | A lock is owned until strictly more than the lease has passed | `<=` → `<` |
| S-02 | `session.ts` `refreshLockHeartbeatMs` | The heartbeat is at least 1 ms and at most a third of the lease, so a lock renewed on time is never judged stale | `/ 3` → `/ 2` |
| S-03 | `login-method.ts` `resolveLoginMethod` | `--sso` always means the terminal method; pairing is chosen only when asked and nothing overrides it; exactly one of four outcomes | `--sso` ignored with `--auto` |
| S-04 | `login-method.ts` `defaultLoginMethod`, `parseLoginMethodChoice` | The non-interactive default is never the terminal method; `1`/`2`/`3` map to the documented methods | — |
| S-05 | `submission-lifecycle.ts` `transitionSubmissionAttempt` | Each event leads to its one state, the journal grows by exactly one entry that names the new state, identity is preserved, and no transition returns to `prepared` or stays put | dispatch leaves the state `prepared` |
| S-06 | `submission-lifecycle.ts` journal helpers | A journal entry records the attempt it was derived from; earlier entries are never rewritten | — |
| S-07 | `utils.ts` flag helpers | `isFlag` is exactly "starts with `--`"; a flag's value is the argument after it; collected values are non-empty non-flags that occur in the input | `--` → `-` |
| S-08 | `command-input.ts` | The byte budget check is exactly `used + next > max` | — |

### Models, for every input — Lean 4, `formal/lean/`

| ID | File | Invariant | Mutant |
| --- | --- | --- | --- |
| L-01 | `SubmissionLifecycle.lean` | An attempt is dispatched at most once, over every event sequence | a second dispatch from `unknown`; cancel leaving `prepared` |
| L-02 | same | `cancelled`, `failed`, `unknown`, `succeeded` are final: an upload with an unknown outcome is never retried | same |
| L-03 | same | `succeeded` is reached only from `accepted` | — |
| D-01 | `RangedDownload.lean` | Against a faithful server the reassembled download is the file, for every cap and length | resuming one byte too far |
| D-02 | same | Every accepted range moves the offset forward, so the loop ends | — |
| T-01 | `IsoDate.lean` | Comparing two equal-length decimal numerals as text is comparing them as numbers, which is what `isCurrentUnit` relies on for `YYYY-MM-DD` | dropping the "earlier digits equal" condition |

### Decision tables and framing — F\*, `formal/fstar/`

| ID | File | Invariant | Mutant |
| --- | --- | --- | --- |
| C-01 | `CookieHeader.fst` | The refresh `Cookie` header has exactly one `;` and no CR or LF whatever the stored values hold | not stripping `;`; not stripping the username |
| C-02 | same | A value without those characters is sent unchanged | — |
| X-01 | `CredentialExchange.fst` | A token minted by `POST /auth/access-token` is never offered to `POST /auth` | a rejected minted token falls back to the exchange |
| X-02 | same | An undeclared credential is exchanged only after a definite 401 or 419, for every HTTP status | 403 counted as a rejection |
| X-03 | same | A kept credential was never offered; an exchanged one was offered and accepted | — |

## What this does not show

- The TLA+ model abstracts the lock to one atomic step and the file system to
  two variables. It is kept in step with the code by reading, not by a tool.
- The Lean and F\* proofs are about models. The conformance test covers the
  transition table, the rejection statuses and the cookie header exhaustively;
  `RangedDownload` and `IsoDate` are tied to the code only by the BUG-060 and
  BUG-072 properties in `test/regressions/`.
- LemmaScript is a tech preview. Its translation of TypeScript to Dafny is
  trusted, and `//@ skip` marks the functions it was not asked to verify (most
  of each file).
- No proof uses `sorry`, `admit`, `assume` or an axiom; the runners refuse a
  file that does.

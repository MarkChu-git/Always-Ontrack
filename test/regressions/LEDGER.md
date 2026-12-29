# Regression ledger

Every defect this repository has fixed, the property that now holds it, and the
mutant that proves the property can fail. Sources: every commit on `master`
whose subject or body describes a fix (`git log --grep` for fix, bug, regress,
correct, harden, prevent — 28 of 56 commits), read one by one, plus the fixes
made while this stack was written.

- A **property** is a `fast-check` test in this directory. Each replays the
  originally reported input as an explicit example, then generated inputs
  around it. `FC_SEED` (default 20261207) and `FC_NUM_RUNS` (default 100) are
  read by `test/support/fc.ts`; a failure prints the seed and the shrunk
  counterexample.
- A **mutant** is an entry in `scripts/regressions/mutants.ts` that puts the
  bug back into the source. `bun run test:mutants` applies each one, runs the
  property file and fails unless the property fails. All 27 are killed.

## Defects with a property

| ID | Fixed in | Defect | Property file | Mutant |
| --- | --- | --- | --- | --- |
| BUG-013 | #80 | A prompt whose input reached EOF never settled, so the CLI exited 0 mid-command | `prompt` | yes |
| BUG-014 | #80 | A second prompt on already-ended input hung | `prompt` | yes |
| BUG-015 | #80 | An unterminated last line piped into a prompt was dropped | `prompt` | yes |
| BUG-016 | this stack | A prompt on a *destroyed* input (EIO on a hung-up terminal) hung: the stream closes without ending and readline never notices. Found by the BUG-014 property (`[["Monash username: "], true]`) | `prompt` | yes |
| BUG-017 | #79 | The stored-session probe launched a browser, and waited 12 s, for a state no page could read a credential from | `stored-browser-state` | yes |
| BUG-018 | #79 | A token the probe read from a page was replayed through `POST /auth` (419) | `login-finalize`, `auth-broker` | yes |
| BUG-019 | #79 | Renewing the saved login went through a browser instead of HTTP | `auth-broker` | yes |
| BUG-020..025 | #77 | `auth status` said "expired" ten minutes after login although the refresh cookie renews it: missing `renewableUntil`, URL-encoded cookie user never matched, non-RFC 3339 expiry passed through, cookie without expiry treated as dead | `auth-broker` | yes (020) |
| BUG-037 | #41 | A probe that captured nothing retired the stored browser state, destroying the week-long refresh cookie | `stored-browser-state` | yes |
| BUG-038, 039 | #40, #41 | A silent renewal did not persist the cookie the server rotated to; a cookie that cannot be saved failed a usable renewal | `auth-broker` | yes (038) |
| BUG-042, 043 | #65 | A 403 or transient failure was read as a rejection of a live token; a live token fell back to the `POST /auth` exchange (419). BUG-041 was specific to pairing sign-in and went with it | `login-finalize` | yes |
| BUG-054 | #48 | A browser capture did not persist the refresh cookie it observed | `auth-broker` | yes |
| BUG-055 | #48 | A refresh cookie scoped to a parent domain was not recognised | `refresh-cookie-scope` | yes (2) |
| BUG-060 | #39 | A download larger than 10 MB was saved as its first range chunk | `api-downloads` | yes (2) |
| BUG-061 | #39 | Placeholder detection matched files the server never serves and missed one it does | `api-downloads` | yes |
| BUG-062 | #39 | A plan extension was sent as an object; Grape coerces an integer | `api-downloads` | yes |
| BUG-063 | #39 | Task resources were validated as ZIP whatever type the server declared | `api-downloads` | yes |
| BUG-070 | #94 | Sign-out did not send the refresh cookie, so the server kept the refresh token alive | `upstream-drift` | yes |
| BUG-071 | #94 | A portfolio-only task's comment was posted after the upload; the server requires it with the upload | `upstream-drift` | yes |
| BUG-072 | #94 | The TUI hid a unit once its end date passed although its teaching period was still active | `upstream-drift` | yes |
| BUG-073 | #94 | A proxy's 200 HTML page reached an adapter as if it were a payload | `upstream-drift` | yes |
| BUG-074 | #94 | `auth/method` answering `null` crashed callers reading fields off it | `upstream-drift` | yes |
| BUG-080 | #46 | `npm publish artifacts/x.tgz` was parsed as a GitHub shorthand and failed with exit 128 | `workflows` | yes |
| BUG-081 | #52 | A release gate called the production API and failed on a WAF rate limit | `workflows` | yes |
| BUG-082 | this stack | A confirmed status write could reach the server twice: on a reused connection that resets, the runtime re-sends PUT by itself | `test/chaos/transport-faults` | yes |
| BUG-083 | this stack | A response cut off inside its body was reported as a non-retryable `INTERNAL_ERROR` instead of a retryable `REMOTE_UNAVAILABLE` | `test/chaos/transport-faults` | yes |

## Defects without a property, and why

| Fixed in | Defect | Held by |
| --- | --- | --- |
| #76 | The page spent the one-time landing token before the CLI could (419 on every first login) | `test/auto-login-real-browser.test.ts`, which drives real Chromium against a loopback Okta/OnTrack stand-in. The bug is a race inside a browser; a generated input adds nothing a fake page would not hide. |
| #85 | Two workflows installed with lifecycle scripts; the audit check depended on git | `test/workflow-security.test.ts` (already quantified over every workflow) and `test/check-audit.test.ts` |
| #87 | The release verified npm 29 s after publish and got E404 | `test/workflow-security.test.ts`. The fix is a shell poll loop inside a workflow step. |
| #78 | Vulnerable dependencies failed `bun audit` | The audit gate itself (`scripts/check-audit.ts`) |
| #41 | The real-site smoke script expected pretty-printed JSON | `scripts/smoke-real.mjs` needs a live account; not run in CI |
| #64 | A README poster border was clipped | An image; no executable behaviour |

`feat: harden agent watch streams` (0ab8027) and `feat: harden discovery
probes` (3f99b79, 38d2b8c) match the search but are features with no recorded
defect; their invariants are covered by the formal models in the next PR of
this stack.

## Observations

- **OBS-1** The task-resource type check reads the filename from `filename=`
  only. doubtfire-api never sends `filename*=` alone, so this is not a defect
  today; the BUG-061 property excludes that header shape for the resources
  endpoint and says so.
- **OBS-2** `refreshCookieHeader` replays the stored cookie values verbatim
  (minus `;`, CR and LF). A value holding another control character makes the
  runtime reject the header, so sign-out fails rather than sending a malformed
  cookie. The values only ever come from a `Set-Cookie`, so the BUG-070
  property generates RFC 6265 cookie values.

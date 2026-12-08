# Upstream compatibility

This client talks to Doubtfire, the server behind Monash OnTrack. This page
records what it was last compared against and what the comparison found.

Compared on 2026-12-08 against the `11.1.x` branches, the newest release
line upstream (`development` on doubtfire-api last moved in 2024):

- `doubtfire-lms/doubtfire-api` at `88f81af` (release 11.1.0-42)
- `doubtfire-lms/doubtfire-web` at `e2854a9`

## Rerun the comparison

```sh
git clone --depth 1 https://github.com/doubtfire-lms/doubtfire-api
git clone --depth 1 https://github.com/doubtfire-lms/doubtfire-web
bun run upstream:check -- --api doubtfire-api --web doubtfire-web
```

The script reads the Grape routes, entities and status rules this client
depends on and compares them with `test/fixtures/upstream/11.1.x/snapshot.json`.
It exits 1 on any contract difference. Run it without `--check` to rewrite the
snapshot after you have handled the difference.

`test/upstream-drift.test.ts` then holds the client to the snapshot: every API
path `src/lib/api.ts` builds must exist upstream, and every status a student
can set here must be one upstream lets a student trigger.

## What the comparison found

| Finding | Upstream rule | What the client did | Now |
| --- | --- | --- | --- |
| Sign-out left the refresh token valid | `DELETE /auth` destroys the refresh token only when the request carries the `refresh_token` cookie (`authentication_api.rb:484`) | Sent only the access-token headers, so a week-long refresh token survived `ontrack logout` | `signOut` sends the stored cookie pair |
| Upload to a portfolio-only task failed with 422 | A `ready_for_feedback` upload to an `assess_in_portfolio_only` task needs `comment` in the same request (`portfolio_evidence_api.rb:70`) | Uploaded first and posted the comment as a second call | The comment travels in the upload; a missing one is refused before dispatch |
| A finished unit could vanish too early | The web home page lists a unit while it and its teaching period are `active`; a period stays active past `end_date` until marking ends | Used `end_date` alone | The TUI reads `GET /teaching_periods` and falls back to `end_date` |
| An HTML page answered with 200 was treated as data | Not an upstream behaviour; a firewall in front of OnTrack does this | Returned the page text to the caller | Rejected as an invalid response |
| A file over the server's size limit was sent in full before being refused | `GET /settings` exposes `maxSubmissionFileSize` since 11.1.0-41; `task.rb` refuses a larger file with 403 once it has arrived (default 10 MB) | Checked only its own 50 MiB cap | Reads the limit and refuses a larger file before sending; a server without the field stays the judge |
| `GET /auth/method` answering `null` crashed callers | doubtfire-web's latest fix handles a null settings response on sign-in | Read fields off `null` | Treated as an empty method record |

## Rules this client re-implements

- **Student status triggers.** Upstream lets a student trigger `ready_for_feedback`,
  `not_started`, `working_on_it`, `need_help` and `assess_in_portfolio`
  (`task.rb`, `trigger_transition`). Six statuses are closed to students:
  `complete`, `demonstrate`, `discuss`, `rediscuss`, `fail`, `feedback_exceeded`.
  The client's list matches.
- **Tokens.** An access token lasts 2 hours; the refresh token lasts 7 days
  and lives in the `refresh_token` and `username` cookies on path `/api/auth`.
  An expired or unknown token answers 419.

## Known difference, left as it is

- **A project the student has withdrawn from.** `GET /projects` lists only
  enrolled projects (`Project.for_user`), so `projects.list` never shows one.
  `GET /projects/:id` still answers for it, and doubtfire-web `e2854a9` now
  checks the list before opening a project by id. This client does not: a
  command given such an id directly still reads it. `ProjectEntity` hides
  `enrolled` from students, so the check would cost a second request on
  every call that names a project.

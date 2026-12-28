<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/cover-dark.jpg" />
    <img src="./assets/brand/cover-light.jpg" alt="Always Ontrack — never miss a task again. The agent-first command line for Monash OnTrack / Doubtfire." width="880" />
  </picture>
</p>

<p align="center">
  <img src="./assets/brand/logo.svg" alt="" width="96" />
</p>

<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/wordmark-dark.svg" />
    <img src="./assets/brand/wordmark-light.svg" alt="Always Ontrack" width="300" />
  </picture>
</h1>

<p align="center">
  An agent-first CLI and TUI for Monash OnTrack / Doubtfire
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/ontrack-cli"><img src="https://img.shields.io/npm/v/ontrack-cli?style=flat-square&label=npm&labelColor=000000&color=171717" alt="npm" /></a>
  <a href="https://github.com/MarkChu-git/Always-Ontrack/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/MarkChu-git/Always-Ontrack/ci.yml?branch=master&style=flat-square&label=ci&labelColor=000000" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-171717?style=flat-square&labelColor=000000" alt="Apache-2.0" /></a>
</p>

<p align="center">
  <a href="./README.zh-CN.md">简体中文</a> · <a href="docs/authentication.md">Authentication</a> · <a href="docs/agent-usage.md">Agent usage</a> · <a href="docs/commands.md">Commands</a> · <a href="docs/workflows.md">Workflows</a> · <a href="docs/troubleshooting.md">Troubleshooting</a> · <a href="docs/development.md">Development</a>
</p>

OnTrack knows what's due and what your tutor said. Now your terminal does too,
and so does your agent.

## What it does

| | |
| --- | --- |
| **Sign in once** | A browser on this machine, pairing with any signed-in browser, or username and password in the terminal. Sessions renew silently where the login method allows it. |
| **See your work** | Units, tasks, due dates and what needs you next, on a full screen with `ontrack` or one list at a time with `projects`, `units`, `tasks`, `inbox` and `task show`. |
| **Follow feedback** | Read what your tutor wrote with `feedback list`, or leave `feedback watch` or `watch` open and see it as it arrives. |
| **Move files** | Task sheets, resources and your own submissions come down with `pdf` and `task resources`. Files go up with `submission upload`, a dry run until `--confirm`. |
| **Drive it from an agent** | [Paste one message](#use-it-with-your-coding-agent) and your agent installs it. JSON in, JSON out, and nothing is submitted until it is confirmed. |
| **Diagnose** | `doctor` checks your setup and says what to fix. `discover --probe` shows which parts of OnTrack your account can reach. |

## Use it with your coding agent

Paste this into Claude Code, Codex, Cursor or any agent that can run commands:

```text
Install ontrack-cli, the command line for Monash OnTrack, and set it up for me.
1. Run `bun --version`. If Bun is missing or older than 1.5.0, install or update it.
2. Run `bun add --global ontrack-cli`, then check that `ontrack --help` works.
3. Ask me to run `ontrack login` in my own terminal, and wait until I say it is
   done. Never ask me for my password or MFA code.
4. Run `ontrack agent list` to see what you can call, then list my projects.
Do not submit files or change a task's status unless I ask you to.
Guide: https://github.com/MarkChu-git/Always-Ontrack/blob/master/docs/agent-usage.md
```

Then just ask: "What's due this week?", "What did my tutor say about D4?",
"Download the task sheet for P3."

Your agent sends JSON and gets JSON back:

```bash
ontrack agent list                  # what it can call
ontrack agent describe task.show    # how to call one command
ontrack agent call projects.list --input-json '{}'
ontrack agent call tasks.list --input-json '{"project_id":87}' \
  --fields abbreviation,status,due_date --limit 20 --compact
```

The last line of flags keeps the output short, so it costs fewer tokens. Every
command, with an example: [docs/agent-usage.md](docs/agent-usage.md).

## Installation

Requirements: Bun `1.5.0+`; macOS, Linux, or Windows (the Lightpanda spike is
currently limited to macOS/Linux — Windows fails closed until executable ACL
validation is implemented); network access when you choose to install a reviewed
browser runtime manually.

Global install (recommended):

```bash
bun add --global ontrack-cli
```

This provides the `ontrack` executable. To run from a
source checkout instead:

```bash
bun install
bun run build
bun dist/cli.js auth-method   # or: bun run dev -- auth-method
```

## Quick start

The shortest stable path from install to useful output.

1. Sign in — `ontrack login` asks how: a browser on this machine (recommended),
   pairing (any already signed-in browser), or terminal username/password:

   ```bash
   ontrack login
   ```

2. Confirm the cached account and list your data:

   ```bash
   ontrack whoami
   ontrack projects
   ontrack units
   ontrack tasks
   ```

3. Inspect a specific task (batch selectors work too: `--abbr P1,D4`, `--all-tasks`):

   ```bash
   ontrack task show --project-id 87 --abbr D4
   ```

4. Read feedback, watch live updates, and download PDFs:

   ```bash
   ontrack feedback list --project-id 87 --abbr D4
   ontrack feedback watch --project-id 87 --abbr D4
   ontrack pdf task --project-id 87 --abbr D4
   ontrack pdf submission --project-id 87 --abbr D4
   ```

5. Preview, then confirm an upload (without `--confirm` it is a safe preflight
   that sends no write request):

   ```bash
   ontrack submission upload --project-id 87 --abbr D4 --file ./report.pdf
   ontrack submission upload --project-id 87 --abbr D4 --file ./report.pdf --confirm
   ```

Running `ontrack` with no arguments opens the full-screen TUI in an interactive
terminal. Use `ontrack welcome` for the legacy numbered launcher. End-to-end
recipes: [docs/workflows.md](docs/workflows.md).

## Authentication

`ontrack login` in an interactive terminal recommends a browser window on this
machine (renewable session) and still offers pairing or terminal
username/password. `--pair` / `--auto` / `--sso` skip the prompt. Pairing sends
the credential end-to-end encrypted; `--auto` captures a refresh cookie that can
renew silently; `--sso` types credentials in the terminal and fills Okta in a
hidden browser. Both sign in through a private browser profile the CLI keeps, so
Okta can recognize this machine between logins. Manual redirect URL import and direct
`--auth-token` login remain as fallbacks. A paired session cannot renew: the
credential that renews a session is an HttpOnly cookie no bookmark can read, so
it lasts as long as its access token and `login` says so. See
[docs/authentication.md](docs/authentication.md) for every login flow, the
session cache locations, login output, and logout.

## Command reference

| Command | Purpose |
| --- | --- |
| `ontrack` | Full-screen task TUI in interactive terminals |
| `ontrack welcome` | Legacy numbered launcher with guided task selection |
| `ontrack login` / `logout` / `whoami` | Interactive sign-in (this machine / pairing / terminal), session cleanup, cached account |
| `ontrack auth-method` / `auth status` / `auth ensure` | Authentication method and credential lifecycle |
| `ontrack projects` / `units` / `tasks` / `inbox` | List project, unit, and task data |
| `ontrack task show` / `task resources` / `task set-status` | Task detail, resource archives, student status transitions |
| `ontrack feedback list` / `feedback watch` / `watch` | Feedback reads and live tracking |
| `ontrack pdf task` / `pdf submission` | Download task and submission PDFs |
| `ontrack submission upload` / `upload-new-files` | Dry-run by default; `--confirm` dispatches once |
| `ontrack doctor` / `discover` / `discover --probe` | Diagnostics and API discovery |
| `ontrack capabilities` / `schema` | Agent protocol discovery (compatibility Adapter) |

The full reference with every flag and safety note: [docs/commands.md](docs/commands.md).

## Environment variables

Lightpanda is an explicit, local-only, credential-free experiment; see
[docs/development.md](docs/development.md#lightpanda-experiment) for the gates
and the public-page probe.

<details>
<summary>All environment variables</summary>

| Variable | Purpose | Notes |
| --- | --- | --- |
| `ONTRACK_BASE_URL` | Override the default API base URL | Defaults to `https://ontrack.infotech.monash.edu/api` |
| `ONTRACK_RELAY_URL` | Override the pairing-relay base URL | Set empty to disable pairing; https required except loopback |
| `ONTRACK_BROWSER_PATH` | Set the Chromium-family browser executable path for SSO automation | Used unless the explicit Lightpanda experiment is enabled |
| `ONTRACK_BROWSER` | Set to `lightpanda` only with the two Lightpanda gates below | Credential-free compatibility spike; real login fails closed |
| `ONTRACK_EXPERIMENTAL_LIGHTPANDA` | Set to `1` to acknowledge the Lightpanda experiment | Required together with `ONTRACK_BROWSER=lightpanda` |
| `ONTRACK_LIGHTPANDA_PATH` | Absolute path to the reviewed local Lightpanda binary | Required for the experiment; the CLI never discovers Lightpanda from `PATH` |
| `ONTRACK_SSO_PROFILE` | Set to `ephemeral` to sign in with a throwaway browser every time | By default the CLI keeps a private SSO browser profile so Okta recognizes this machine; `ontrack logout` deletes it |
| `ONTRACK_ENABLE_SYSTEM_BROWSER_PROFILE` | Explicitly allow live browser-profile credential discovery | Disabled by default; do not enable for shared/untrusted profiles |
| `ONTRACK_BROWSER_USER_DATA_DIR` | Override Chromium/Chrome user data root | Used only with `ONTRACK_ENABLE_SYSTEM_BROWSER_PROFILE=1` |
| `ONTRACK_BROWSER_PROFILE_DIR` | Override profile directory name under user data root | Used only with explicit profile reuse; defaults to `Default` |
| `FORCE_COLOR` | Force colored terminal output | Example: `FORCE_COLOR=1` |
| `NO_COLOR` | Disable colored output | Useful for plain logs or CI |
| `XDG_CONFIG_HOME` | Override the config root on Linux and macOS | Affects session storage |
| `APPDATA` | Config root on Windows | Affects session storage |

</details>

## Current scope

The current version supports real-account-driven read flows, live feedback
tracking, PDF download, and upload operations, but keeps write capabilities
intentionally narrow.

Supported now: login; units, projects, tasks, and inbox reads; feedback reads
and live conversation watch; task and submission PDF download; submission
upload; new evidence or new file upload; posting a comment after upload; student
task status transitions (`task set-status`).

Not expanded yet: more complex staff-side write workflows, and persistent long-term watch deduplication across processes.

If you plan to extend the project, the main entry point is [cli.ts](src/cli.ts)
and the protocol layer is [api.ts](src/lib/api.ts).

## Troubleshooting and development

All known issues and fixes — unit-listing 403s, inbox fallback, missing browser
executables, `419 Authentication Timeout`, ambiguous abbreviations, upload key
mismatches, and missing colors — live in
[docs/troubleshooting.md](docs/troubleshooting.md).

Local setup, tests, coverage gates, the real-account smoke check, and the
Lightpanda spike live in [docs/development.md](docs/development.md).

## License

[Apache-2.0](./LICENSE)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/cover-dark.jpg" />
    <img src="./assets/brand/cover-light.jpg" alt="Always Ontrack. Never miss a task again." width="880" />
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
  <a href="./README.zh-CN.md">简体中文</a> · <a href="https://ontrack.hanyang.app">Website</a> · <a href="https://ontrack.hanyang.app/docs/start/">Docs</a> · <a href="https://ontrack.hanyang.app/changelog">Changelog</a>
</p>

OnTrack knows what's due and what your tutor said. Now your terminal does too,
and so does your agent.

## What it does

| | |
| --- | --- |
| **Sign in once** | A browser on this machine, or username and password in the terminal. Sessions renew silently where the login method allows it. |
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
Guide: https://ontrack.hanyang.app/docs/agent-calls.md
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

The last line of flags keeps the output short, so it costs fewer tokens.
[Set up your agent](https://ontrack.hanyang.app/docs/agents/) says what else it can do.

## Installation

You need Bun `1.5.0` or later, on macOS, Linux or Windows.

```bash
bun add --global ontrack-cli
```

This installs the `ontrack` command. To run it from a source checkout, see
[docs/development.md](docs/development.md).

## Quick start

1. Sign in — `ontrack login` asks how: a browser on this machine (recommended)
   or terminal username/password:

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

In a terminal, `ontrack` with no arguments opens the [full-screen app](https://ontrack.hanyang.app/docs/app/). On
Windows and musl Linux it opens a numbered menu.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/app-dark.jpg" />
    <img src="./assets/brand/app-light.jpg" alt="The full-screen task list, with every task grouped by status." width="880" />
  </picture>
</p>

## Docs

Everything else is at **[ontrack.hanyang.app/docs](https://ontrack.hanyang.app/docs/start/)**:
[signing in](https://ontrack.hanyang.app/docs/sign-in/), [handing in work](https://ontrack.hanyang.app/docs/submit/),
[every command](https://ontrack.hanyang.app/docs/commands/), [settings](https://ontrack.hanyang.app/docs/settings/) and
[troubleshooting](https://ontrack.hanyang.app/docs/troubleshooting/).

## Development

Setup, tests and the project's layout: [docs/development.md](docs/development.md).

## License

[Apache-2.0](./LICENSE)

# Development

← [README](../README.md)

## Local development

### Install dependencies

```bash
bun install
```

### Build

```bash
bun run build
```

Compiled output goes to `dist/`. Run it from the checkout:

```bash
bun dist/cli.js auth-method   # or, without building: bun run dev -- auth-method
```

### Build a native executable

```bash
bun run build:native   # native/ontrack, or native/ontrack.exe on Windows
bun run smoke:native   # starts it offline, including the TUI
```

`build:native` compiles the CLI ahead of time with `bun compile`. The result is
one executable of about 140 MB that needs neither Bun nor `node_modules`, and
starts several times faster than `dist/cli.js`. It runs only on the operating
system and architecture that built it. CI builds one per system and keeps it as
a workflow artifact for three days; releases and npm still ship `dist/` only.
Bun 1.5 marks ahead-of-time compilation as experimental.

Unlike `dist/cli.js`, which Bun runs, the executable does not read `.env` or
`bunfig.toml` from the current directory. Set `ONTRACK_*` variables in the
environment.

### Run tests

```bash
bun test
```

### Development runs

```bash
bun run dev -- tasks --project-id 87
```

### The TUI

```bash
bun run tui
bun scripts/tui-shots.tsx /tmp/shots          # PNGs from sample data, no session
PIXEL_RENDERER=cells bun run tui             # as a terminal without graphics shows it
```

`tui-shots` takes the directory, then optionally the columns, the rows and the
height of a cell in pixels. `TUI_SHOTS` chooses what to press before each
picture, as JSON:

```bash
TUI_SHOTS='[["task","enter"],["commands","ctrl+k"]]' \
bun scripts/tui-shots.tsx /tmp/shots 150 46 36
```

[AGENTS.md](../AGENTS.md#tui) says how the code is laid out and packaged.

### Real-account smoke verification

```bash
bun run smoke:real -- --project-id 87 --abbr D4
```

This script verifies:

- `auth-method`
- `whoami`
- `doctor`
- `discover`
- `discover --probe`
- `projects`
- `tasks`
- `task show`
- `units`
- `project show`
- `unit show`
- `unit tasks`
- `inbox`
- `feedback list`
- `pdf task`
- `pdf submission`
- `watch`
- `feedback watch`

It currently avoids upload actions on purpose, to reduce the chance of mutating real account data during a smoke check.

## Testing and verification

The repository currently includes:

- [api.test.ts](../test/api.test.ts)
  - API client auth headers
  - error handling
  - PDF download
  - submission upload
  - comment posting
- [cli-helpers.test.ts](../test/cli-helpers.test.ts)
  - task selector parsing
  - watch diff logic
  - filename rules
  - upload argument parsing
- [auto-login.test.ts](../test/auto-login.test.ts)
  - SSO credential capture helpers
  - OnTrack origin/domain isolation
  - private, filtered browser-state persistence
- [auto-login-real-browser.test.ts](../test/auto-login-real-browser.test.ts)
  - real Chromium against loopback Okta and OnTrack stand-ins, with no external
    network; skipped where no system Chromium is installed
  - the first login succeeds although the page tries to spend the one-time
    login token
  - the identity provider recognizes the device on the next login
- [discovery.test.ts](../test/discovery.test.ts)
  - frontend bundle route and API extraction
- [logout.test.ts](../test/logout.test.ts)
  - local cleanup when remote sign-out fails
  - redacted failure output
- [tui-app.test.tsx](../test/tui-app.test.tsx) and the other `tui-*.test.tsx`
  - the whole TUI, driven by keys, pasted text and clicks, with sample
    services in place of the network and the native engine
- [utils.test.ts](../test/utils.test.ts)
  - base URL and redirect URL utilities
  - prompts that fail, instead of exiting 0, when stdin closes unanswered
- [whoami.test.ts](../test/whoami.test.ts)
  - allowlisted identity projection
  - JSON and human-output secret regression checks

Validation tiers. CI and the release workflow run these same scripts:

```bash
bun run verify:fast   # after each change: both typechecks and the test suite
bun run verify        # before a release: skill lock, types, tests, coverage, TUI, build and package
bun run verify:graph  # GitNexus graph checks; needs the global GitNexus 1.6.9
bun run audit:check   # full dependency audit; --base <commit> fails only on new advisories
```

If you have a valid real session, add:

```bash
bun run smoke:real -- --project-id <id> --abbr <abbr>
```

## Dependency updates

New dependency versions wait seven days before the project adopts them, so a
compromised release has time to be caught. `bunfig.toml` sets
`install.minimumReleaseAge` to 604800 seconds, so `bun add` and `bun update`
resolve only versions published at least that long ago, and Dependabot waits
the same seven days (`cooldown` in `.github/dependabot.yml`; security updates
skip the wait). Versions already in `bun.lock` install as usual.

A security fix younger than a week goes into `minimumReleaseAgeExcludes` in
`bunfig.toml` until it is a week old. Verify a changed lockfile with Bun
1.5.0, the version CI pins.

## Coverage thresholds

`bun run test:coverage` runs the test suite with coverage and checks the summary
against [config/coverage-thresholds.json](../config/coverage-thresholds.json)
via [scripts/check-coverage.ts](../scripts/check-coverage.ts). The current gates
are 80% lines and 80% functions.

## Lightpanda experiment

Lightpanda is an explicit, local-only, credential-free experiment. It is enabled only when all
of the following are true: `ONTRACK_BROWSER=lightpanda`,
`ONTRACK_EXPERIMENTAL_LIGHTPANDA=1`, and an absolute
`ONTRACK_LIGHTPANDA_PATH`. The provider starts a local
Lightpanda process with a minimal environment and an OS-assigned loopback CDP
endpoint. It validates both the reviewed executable and the returned endpoint
before connecting. Compatibility work has a hard end-to-end deadline; an
unsupported provider, failed validation, or deadline returns a stable error
rather than silently falling back or retrying forever.

The experiment runs on macOS and Linux only. On Windows it fails closed until
the CLI can check the access control list of the executable. The CLI never looks
for Lightpanda in `PATH`, and never downloads a browser: installing a reviewed
one by hand needs network access.

The normal HTTP CLI does not load Playwright or any browser provider.
Lightpanda `serve` currently exposes unauthenticated loopback CDP, so the CLI
refuses to use it for saved cookies, username/password, MFA, token capture, or
any real authentication. Real login must use the reviewed Chromium/system
provider. Do not use this experiment as a server default or assume it can bypass
Monash/Okta policy. Lightpanda can become an auth provider only after it offers
an authenticated transport, inherited listener FD, protected Unix socket, or an
equivalent peer-ownership guarantee.

From a development checkout, the only supported Lightpanda entrypoint is the
credential-free public-page probe:

```bash
ONTRACK_BROWSER=lightpanda \
ONTRACK_EXPERIMENTAL_LIGHTPANDA=1 \
ONTRACK_LIGHTPANDA_PATH=/absolute/path/to/lightpanda \
bun run spike:lightpanda
```

It fetches the public OnTrack auth-method redirect, inspects only the allowlisted
Okta login origin, returns counts/booleans instead of DOM or cookie values, and
never fills, clicks, submits, loads saved state, or captures tokens.

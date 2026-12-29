# Authentication and session management

← [README](../README.md)

`ontrack login` supports four credential paths: controlled-browser capture,
terminal username/password (hidden-browser guided Okta), manual redirect URL
import, and direct token login.
Interactive `ontrack login` (and the TUI sign-in wizard) asks which of the first
two to use. Only the terminal path types a password into the CLI or TUI.

## Recommended login: `ontrack login`

This is the default recommended path on all environments:

```bash
ontrack login
```

This flow:

1. first renews the saved refresh cookie over plain HTTP, without a browser, and skips sign-in when OnTrack accepts it; a browser is started only to probe a saved state from before doubtfire-web 11 (whose token sat in page storage) or an opted-in system browser profile
2. in an interactive terminal, recommends a browser window on this machine and still offers terminal username/password (`--auto` / `--sso` skip the prompt; non-interactive login uses the browser)
3. this-machine / `--auto` opens a visible browser window on machines with a display, captures the one-time login token from the sign-in redirect, and exchanges it itself, which also stores a refresh cookie
4. terminal / `--sso` asks for Monash username and password in the terminal and fills Okta in a hidden browser; MFA stays in the CLI or TUI
5. captures the resulting credentials, exchanging them through `/api/auth` only when they are not already API credentials
6. stores a local session cache
7. tells you how to install a browser runtime manually if one is missing

The prompt looks like this:

```text
$ ontrack login
[SIGN IN]
- 1. This machine (recommended) — Open a browser here. Renews silently for about a week.
- 2. Terminal — Type username and password here. Hidden browser fills Okta.
How do you want to sign in? [1/2] (1 recommended):
```

A saved session that still renews is reused before `--auto` or `--sso` applies;
run `ontrack logout` first to sign in afresh or as someone else. On a machine
without a display, such as over SSH, choose the terminal: a browser there stays
hidden, so you could not sign in through it.

## Terminal username/password: `--sso`, `--sso-username`, `--sso-timeout-sec`

This is the previous default login: type a Monash username and password in the
terminal (or the TUI wizard). A hidden browser fills Okta; MFA (method pick,
TOTP, Okta Verify number/push) stays in the CLI or TUI. The password must be
entered interactively — `--password` and `--sso-password` are rejected so they
cannot leak through shell history or the process list.

```bash
ontrack login --sso
ontrack login --sso --sso-username you@student.monash.edu
```

`--sso-timeout-sec` defaults to 420 (minimum 60). `--show-browser` makes the
guided browser visible for debugging; the product default for this path is
hidden. If guided SSO fails, login falls back to visible browser-assisted
capture, then to the manual redirect paste.

This path can persist a refresh cookie the same way this-machine capture does,
because the CLI controls the browser, and it signs in through the same
[SSO browser profile](#sso-browser-profile). Prefer this-machine / `--auto`
when a display is available and you want to sign in through the real pages
yourself.

## Browser capture: `--auto`, `--show-browser`, `--hide-browser`

`--auto` is an explicit alias for the default browser-capture mode. The browser
window is visible by default on machines with a display; `--hide-browser`
forces a hidden capture, and `--show-browser` forces a visible one.

The capture implementation can read credentials from:

- URL query parameters
- `/api/auth` request payload
- `/api/auth` response body
- `localStorage`
- cookies

The `sign_in?authToken=...` landing URL carries a one-time login token: OnTrack
destroys it on the first `POST /api/auth` exchange and answers any later one
with 419. The OnTrack web app in the capture window would spend it as soon as it
loads, so the capture stops the page's own exchange and the CLI exchanges the
token itself, which is also what returns the refresh cookie.

### SSO browser profile

This-machine and terminal sign-in run in a browser profile the CLI keeps for
itself:

- macOS / Linux: `~/.config/ontrack-cli/sso-browser-profile`
- Windows: `%USERPROFILE%\AppData\Roaming\ontrack-cli\sso-browser-profile`

The directory is restricted to `0700` where supported, and the CLI does not use
it if it resolves outside your home directory. Its cookies are protected by
those file permissions, not by the system keychain.

Keeping the profile between logins lets Okta recognize this machine: its device
cookie survives, so choices such as "Keep me signed in" or "Do not challenge me
on this device" stick, and its risk checks see a known device instead of a new
one every time. Tick "Keep me signed in" during a this-machine sign-in (the
hidden browser of terminal sign-in cannot). While that Okta session lasts, the
next this-machine login finishes without a password or MFA prompt, and
terminal sign-in, which uses the same profile, no longer needs the password it
asks for. Whether Okta skips MFA or the Okta Verify number challenge beyond
that is Monash's policy, not the CLI's: an organization can require the number
challenge on every push.

The profile can hold your Okta session, so treat it like a signed-in browser.
`ontrack logout` deletes it, and the next login asks for MFA again; log out
before signing in as a different user. Terminal sign-in notices when Okta
answers for someone other than the name you typed and signs in again without
the profile. Set `ONTRACK_SSO_PROFILE=ephemeral` to sign in with a throwaway
browser every time. A login that cannot open the profile, for example because
another login holds it, says so and falls back to a throwaway browser that Okta
does not recognize.

The guard that keeps the page from spending the one-time login token covers
this-machine and terminal sign-in and the opt-in system browser fast path below.

### System browser profile reuse

System browser-profile reuse is disabled by default. To opt in explicitly, set
`ONTRACK_ENABLE_SYSTEM_BROWSER_PROFILE=1` (and, if needed,
`ONTRACK_BROWSER_USER_DATA_DIR` / `ONTRACK_BROWSER_PROFILE_DIR`). This may open
your selected profile for credential discovery; the CLI never copies that
profile's complete storage state and persists only the exact OnTrack origin.
Do not enable it for a shared or untrusted system profile.

## Manual redirect import (backup only)

If you already have the final redirect URL, you can import it directly:

```bash
ontrack login --redirect-url "https://ontrack.infotech.monash.edu/sign_in?authToken=...&username=..."
```

The expected redirect format looks like this:

```text
https://ontrack.infotech.monash.edu/sign_in?authToken=...&username=...
```

That token expires 30 seconds after OnTrack issues it, and the web app spends it
on load, so copying one out of a browser that opened the page is a race you lose:
expect `login` to fail with a 419. This path is for a redirect URL you can feed
straight to the CLI without letting a browser load it.

Browser capture automatically falls back to this manual redirect mode when the
browser flow hits captcha, selector mismatch, or timeout. Treat this as a backup
path rather than a daily login path. When the CLI must print the SSO entry URL
for manual use, it preserves the full query only after HTTP(S), credential,
control-character, and length validation. Unsafe server-provided URLs are not
echoed to the terminal.

## Direct token login

If you already have a token and username:

```bash
ontrack login --auth-token <token> --username <username>
```

## Session cache and silent renewal

After login, the CLI stores the access token locally and requests a persistent
session, so the server's refresh cookie (about one week) is kept in a separate
restricted browser-state file. Authenticated commands renew near-expiry tokens
silently over plain HTTP when possible, without launching a browser, so users
do not normally sign in for every run; `ontrack login` tries the same renewal
before it asks how to sign in. Monash can still require verification when its
refresh or SSO policy expires.

OnTrack's access token is short-lived (Monash currently issues ten minutes), so
an expired access token is routine. `ontrack auth status` reports it as
`expiresAt`, and adds `renewableUntil` while a stored refresh cookie for the
same user can still renew the session: that is when the next sign-in is due.
Until then an expired access token has the status `renewable`, not `expired`.
The TUI sidebar says how long is left until then, once that is under two days,
rather than until the access token's expiry. It says nothing for a refresh
cookie that names no expiry, and `Session expired` once nothing can renew the
session.

The API client authenticates with these headers:

- `Auth-Token`
- `Username`

### Session cache location

Default session file location:

- macOS / Linux: `~/.config/ontrack-cli/session.json`
- Windows: `%APPDATA%\ontrack-cli\session.json`

The CLI creates the directory automatically and writes the session file with
stricter permissions where the platform allows it.

### Browser refresh state location

The exact-origin browser state used for silent renewal is stored separately:

- macOS / Linux: `~/.config/ontrack-cli/browser-state.json`
- Windows: `%USERPROFILE%\AppData\Roaming\ontrack-cli\browser-state.json`

The directory is restricted to `0700` and the file to `0600` where supported.
The path is fixed under the operator home and cannot be redirected by
environment variables. The CLI reads this state internally for silent renewal
and never prints it.

## Login flow output

`ontrack login` renders sign-in progress with styled terminal panels and event lines:

- sign-in method panel (this machine or terminal) in an interactive terminal
- guided Monash SSO panels when terminal username/password is chosen
- login success panel with account, role, and suggested next commands

## TUI login

Without a session, the TUI (`ontrack` with no arguments, or `bun run tui`)
starts at sign-in, with the same two methods and numbers:

- `1` browser: opens a controlled browser window on this machine.
- `2` password: asks for the username and password, and for MFA, in the TUI. A
  hidden browser fills Okta.

`Esc` cancels an attempt or goes back.

## Logout

```bash
ontrack logout
```

Logout signs out of OnTrack and deletes the local session, the browser-state
file, and the SSO browser profile, so the next login starts over, MFA included.

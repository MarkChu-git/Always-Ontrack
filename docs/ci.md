# CI checks

Every check is a package script, so it runs the same way on a laptop and in
GitHub Actions. `Verify Bun CLI` is the one required check: it fails unless
every other job in `ci.yml` succeeded.

## On every pull request

| Job | Script | What it refuses |
| --- | --- | --- |
| Test and coverage | `bun run test:coverage` | A failing test, or core coverage under 80% |
| TUI smoke | `bun run test:tui` | A TUI that does not draw, take input, or give the terminal back as it was |
| Regression mutants | `bun run test:mutants` | A fixed bug whose test no longer catches it |
| Static analysis | `bun run lint` | Oxlint findings, with type information (Vite+) |
| | `bun run fmt:check` | Unformatted TypeScript (Oxfmt, Vite+) |
| | `bun run lint:unused` | Unused files and dependencies (knip) |
| | `bun run lint:architecture` | Import cycles; `src/lib` importing the CLI or TUI (dependency-cruiser) |
| | `bun run lint:licenses` | A shipped dependency under a licence off the allowlist |
| | `bun run lint:docs` | A relative link or heading anchor that leads nowhere |
| | `bun run contract:check` | A change to the Agent command surface that is not recorded in `contracts/agent-commands.json` |
| Build and verify package | `bun run package:verify` | A tarball that does not install and start |
| | `bun run package:size` | A tarball over its byte budget |
| Reproducible build | `bun run build:reproducible` | Two builds that differ in any file |
| | `bun run tree:clean` | A build that changes tracked files |
| Install on Ubuntu, macOS, Windows | (the packed tarball) | A package that does not install globally and run |
| Native executable on Ubuntu, macOS, Windows | `bun run build:native` | A CLI that does not compile ahead of time |
| | `bun run smoke:native` | An executable that does not start, answer an Agent or render the TUI |
| GitNexus graph | `bun run verify:graph` | A code graph that cannot be built |
| Dependency audit | `bun run audit:check` | A new advisory against a dependency |
| Repository hygiene | `bun run skills:check` | Skill lock drift; workflow lint (actionlint, zizmor); shellcheck |

`formal.yml` runs the TLA+, Lean 4, F* and LemmaScript proofs when the code
they describe changes. `typescript-portability.yml` typechecks and builds with
TypeScript 7 on several systems. CodeQL and dependency review run from the
repository settings.

## Security scanners

`site.yml` checks and builds the website in `site/` on every pull request. It
deploys it after a push to `master` that changes what the site shows, and after
a release or a change to one, but only when the repository has the secret
`CLOUDFLARE_API_TOKEN`; see [site/README.md](../site/README.md).

`security.yml` runs on every pull request and every day. `Security scans` is
its single result: it fails unless every scanner succeeded.

| Job | Tool | What it refuses |
| --- | --- | --- |
| Secrets in history | Gitleaks | A credential in any commit, including removed ones |
| Known vulnerabilities | OSV-Scanner | A locked dependency with a published advisory |
| Vulnerabilities, misconfiguration and secrets | Trivy | High or critical findings in dependencies, workflows or files |
| Code patterns | Semgrep | A match for the repository's own rules (`tools/semgrep/rules.yml`) or the community security rules at a pinned commit |
| Software bill of materials | Syft | A CycloneDX document that omits a production dependency |

Each scanner binary is downloaded at a fixed version and checked against its
published SHA-256 by `scripts/ci/install-security-tools.sh`.

`scorecard.yml` runs OpenSSF Scorecard on `master` and weekly; it cannot run
on a pull request. Release tarballs carry a Sigstore build-provenance
attestation (`release.yml`).

## Agent command contract

`contracts/agent-commands.json` records every Agent command's policy and
schemas. `bun run contract:check` fails on any difference and marks the ones
that can break a caller: a removed command or field, a newly required input,
a changed type or policy. `bun run contract:accept` records a compatible
change; a breaking one needs `bun run contract:accept --breaking`, so it
appears in review as a decision.

## Transport faults

`test/chaos/` drives every Agent read and the status write through a proxy
that breaks the connection: reset before or after the request, a response cut
at several points, a close with no response, added latency. It runs with the
ordinary test suite.

## Nightly

`deep.yml` runs what is too slow or too variable for every push:

| Job | What it finds |
| --- | --- |
| E2E matrices, one process per call | Behaviour that differs between the in-process harness and a real process |
| Regression properties, 2,000 runs | A fixed bug that returns for an input the 100-run default never generated |
| Tests in a random order | A test that passes only after another one has run |
| Tests on macOS | A platform difference the install check does not reach |
| Tests on the newest Bun | A runtime change, before the pinned version moves |
| Upstream OnTrack drift | A change in doubtfire-api or doubtfire-web to something this client depends on |

## Formatting and blame

`bun run fmt` formats the TypeScript. The commit that first formatted the
repository is listed in `.git-blame-ignore-revs`, so `git blame` skips it.
The formatter leaves alone the vendored skills, the workflows, the proofs and
fixtures, and the five sources LemmaScript verifies line by line.

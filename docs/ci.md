# CI checks

Every check is a package script, so it runs the same way on a laptop and in
GitHub Actions. `Verify Bun CLI` is the one required check: it fails unless
every other job in `ci.yml` succeeded.

## On every pull request

| Job | Script | What it refuses |
| --- | --- | --- |
| Test and coverage | `bun run test:coverage` | A failing test, or core coverage under 80% |
| TUI smoke | `bun run test:tui` | A TUI that no longer renders or takes input |
| Regression mutants | `bun run test:mutants` | A fixed bug whose test no longer catches it |
| Static analysis | `bun run lint` | Oxlint findings, with type information (Vite+) |
| | `bun run fmt:check` | Unformatted TypeScript (Oxfmt, Vite+) |
| | `bun run lint:unused` | Unused files and dependencies (knip) |
| | `bun run lint:architecture` | Import cycles; `src/lib` importing the CLI or TUI (dependency-cruiser) |
| | `bun run lint:licenses` | A shipped dependency under a licence off the allowlist |
| | `bun run lint:docs` | A relative link or heading anchor that leads nowhere |
| Build and verify package | `bun run package:verify` | A tarball that does not install and start |
| | `bun run package:size` | A tarball over its byte budget |
| Reproducible build | `bun run build:reproducible` | Two builds that differ in any file |
| | `bun run tree:clean` | A build that changes tracked files |
| Install on Ubuntu, macOS, Windows | (the packed tarball) | A package that does not install globally and run |
| GitNexus graph | `bun run verify:graph` | A code graph that cannot be built |
| Dependency audit | `bun run audit:check` | A new advisory against a dependency |
| Repository hygiene | `bun run skills:check` | Skill lock drift; workflow lint (actionlint, zizmor); shellcheck |

`formal.yml` runs the TLA+, Lean 4, F* and LemmaScript proofs when the code
they describe changes. `typescript-portability.yml` typechecks and builds with
TypeScript 7 on several systems. CodeQL and dependency review run from the
repository settings.

## Nightly

`deep.yml` runs the e2e matrices with one process per call, and the regression
properties with 2,000 generated inputs under a fresh seed.

## Formatting and blame

`bun run fmt` formats the TypeScript. The commit that first formatted the
repository is listed in `.git-blame-ignore-revs`, so `git blame` skips it.
The formatter leaves alone the vendored skills, the workflows, the proofs and
fixtures, and the five sources LemmaScript verifies line by line.

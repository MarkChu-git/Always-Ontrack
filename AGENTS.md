## TUI

`src/tui/` is the full-screen interface, a React app separate from the
agent-first CLI core in `src/lib/`. It draws with Pixel
(`@zenbu-labs/pixel`): real pixels where the terminal takes kitty graphics,
text cells elsewhere. In interactive terminals, the no-argument `ontrack` entry
point opens it; `ontrack welcome` opens the numbered launcher.

| Module | Job |
| --- | --- |
| `engine.ts` | Loads the native engine and picks pixels or cells |
| `root.tsx` | Mounts the app, gives `useScreen()` and `useQuit()`, restores the terminal however the app ends |
| `keys.tsx` | Sends each key and paste to one layer |
| `writes.ts` | Status changes and uploads on their way. After quitting, the process waits for them |
| `deliberate.ts` | Keeps a double click or a held Enter from confirming what the first press opened |
| `ui.tsx`, `menu.tsx`, `icons.tsx`, `theme.ts` | Shared parts: text, fields, buttons, dialogs, menus, icons, colours |
| `app.tsx` | Which screen is open and what its keys do |
| `sidebar.tsx`, `task-list.tsx`, `task-page.tsx`, `login.tsx`, `submit-wizard.tsx` | The screens |
| `store.ts` | Loaded tasks and every action that changes them |
| `view-model.ts` | What the screens show, worked out without React or I/O |
| `data.ts`, `auth.ts`, `status.ts`, `submit.ts`, `task-extras.ts` | Thin compositions over `src/lib/` that reach the network or the disk |

- **Services are props.** `App` takes `load`, `auth`, `setStatus`, `extras` and
  `submit`, with production defaults, so no test touches the network, the disk
  or a session.
- **Finished units are hidden.** `isCurrentUnit` in `data.ts` follows the web
  home page; keep it that way.
- **Input.** Take keys only through `useInput(layer, …)`. The layers are
  `page`, `dialog` and `menu`, and only the highest one on screen gets keys. A
  focused `TextField` keeps typed text and passes Escape, Enter and the arrows
  on. It shows what it holds, so a password field is drawn as dots by its page,
  which then handles both `onKey` and `onPaste`.
- **Confirming.** Anything that writes, or replaces what is under the pointer,
  goes through `useDeliberate`.
- **Colours.** `faint` is for marks between texts. Use `muted` for text, even on
  a selected row.
- **Sizes.** Go through `useScreen()`: `s()` for sizes, `x()` and `y()` for
  distances, `line()` for the height of one line of text. `cells` is true where
  only text is drawn; an icon needs a `glyph` for it.
- **Uploads.** One idempotency key (`tui:<uuid>`) per attempt. When OnTrack
  gives no answer, say so and never retry by itself.

The website shows this app as a playable demo in `site/web/src/home/tui*.tsx`.
It imports `view-model.ts`, `tasks.ts` and `theme.ts`, so those three may import
neither Node nor React. Its layout is a copy: change it along with the screens.

To run and check it:

- `bun run tui` starts it. `bun run typecheck:tui` checks it against
  `tsconfig.tui.json`; the main `tsconfig.json` leaves `src/tui` out.
- `test/tui-*.test.tsx` drive the whole app without a terminal or the engine,
  through `drive()` in `test/support/tui-driver.tsx` and the sample data in
  `test/support/tui-fixtures.ts`. Layout is not simulated there.
- `bun scripts/tui-shots.tsx [columns] [rows] [cell height]` draws PNGs in
  `tui-shots/` with the real engine from the same sample data. Look at them after every
  visual change, and at `PIXEL_RENDERER=cells bun run tui` for text only.
- `bun run test:tui` starts the app in a pseudo-terminal with the real engine,
  in pixels and in text, and requires the terminal back as it was after every
  way the app can end.

Packaging:

- Import Pixel only as `@zenbu-labs/pixel/core` and
  `@zenbu-labs/pixel/terminal`. Its main entry needs Electron, which is not
  installed.
- `bun run build:tui` bundles React, Pixel's JavaScript and the Lucide icons into
  `dist/tui/index.js`, with their licences. It refuses any package that is not
  in `BUNDLED_PACKAGES` (`scripts/ci/check-licenses.ts`).
- The engine is a native file per platform, in the
  `@zenbu-labs/pixel-native-*` packages under `optionalDependencies`. Keep all
  of them on the version of `@zenbu-labs/pixel`.
- There is no engine for Windows or musl Linux. `runTui()` returns false there,
  and in a terminal with `TERM=dumb`, and `ontrack` then opens the numbered
  launcher.
- Pixel is pinned to the exact version 0.5.0: it was the newest one older than
  the seven days `bunfig.toml` asks for. React stays on 19.2, the version Pixel
  0.5.0 supports.

## Pull request workflow

- Never merge a pull request on green CI alone. Before merging, self-review
  the full diff with the repository `code-review` skill (Standards and Spec
  axes), report the conclusion to the user, and only then merge. Resolve
  review findings first, or get the user's explicit acceptance of them.
- Merge only when every check is green, not just the required ones.

## graphify

This project uses Graphify 0.9.31 for a knowledge graph in `graphify-out/`.
Every checkout builds its own graph there; `graphify-out/` is gitignored and
nothing in it is committed.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For product-code and product-architecture questions, first run `GRAPHIFY_QUERY_LOG_DISABLE=1 graphify query "<question>"` when `graphify-out/graph.json` exists. Use the same environment setting with `graphify path "<A>" "<B>"` and `graphify explain "<concept>"`. These return a scoped subgraph, usually much smaller than `GRAPH_REPORT.md` or raw grep output.
- A local graph that lags behind the code is not a reason to skip graphify; `bun run graphify:update` refreshes it in seconds. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- On a machine without Graphify, run `bun run graphify:setup` once. In a checkout without `graphify-out/graph.json` (a clean clone or a new worktree), run `bun run graphify:build` before the first query.
- After modifying product code, run `bun run graphify:update` only when `graphify-out/graph.json` already exists. The refresh stays local: never commit `graphify-out/`.
- Do not persist Graphify query/answer memory unless the user explicitly opts in. Redact secrets and personal data before any opt-in persistence.
- Do not send repository documents or media to a remote semantic backend unless the user explicitly selects that backend and approves the files in scope.
- See `docs/agents/graphify.md` for versioning, platform copies, exclusions, and update procedure.

## Agent skills

### GitNexus

GitNexus 1.6.9 is an optional, local code-intelligence index. It complements
Graphify: Graphify gives the architecture graph, while GitNexus provides live
symbol context and blast-radius analysis; both are built locally and
gitignored. GitNexus is not a project dependency: it is installed once per
machine as a global Bun tool (`bun install -g gitnexus@1.6.9` + `bun pm -g
trust @ladybugdb/core tree-sitter gitnexus`, see `docs/agents/gitnexus.md`),
keeping its ~1 GB dependency tree out of `node_modules`.

- All project commands use the ignored `.gitnexus-home/` registry so the MCP
  cannot enumerate repositories from the user's global GitNexus registry.
- Do not run `gitnexus setup`; it writes user-global editor configuration.
- Do not run bare `gitnexus analyze`; use `bun run gitnexus:analyze`, which
  deliberately uses `--index-only` and cannot modify `AGENTS.md`, `CLAUDE.md`,
  or install generated skills.
- Before editing a product-code symbol, use `bun run gitnexus:impact --
  "<symbol>" --file <path>` when `.gitnexus/` is available. Use Graphify first
  for broad architecture questions; use GitNexus for precise, live code impact.
- After product-code changes, refresh with `bun run gitnexus:analyze`; before a
  commit, run `bun run gitnexus:detect-changes`, which checks both staged and
  unstaged changes. Treat HIGH or CRITICAL impact findings as a reason to
  inspect the affected code before proceeding.
- Keep the MCP transport on stdio. Do not expose `gitnexus mcp --http` or send
  repository data to a remote embeddings provider without explicit approval.

See `docs/agents/gitnexus.md` for setup, update, and recovery instructions.

### Issue tracker

Issues and PRDs are tracked in this repository's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Domain docs

This is a single-context repository with its glossary in `CONTEXT.md`. See `docs/agents/domain.md`.

### Installed skill security

Generate architecture reports offline with local or embedded assets, escape all repository-derived text, and do not auto-open content that loads remote scripts.

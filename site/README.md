# Website

The page, the docs and the changelog of Always Ontrack, on one Cloudflare Worker.

| Folder | What it is |
| --- | --- |
| `web/` | The page and `/changelog`. TanStack Start, StyleX, Astryx. |
| `docs/` | `/docs`. Astro, with Astryx components drawn at build time. |
| `ui/` | What both share: tokens, theme, navigation, search, the app to try. |

```bash
cd site
bun install
bun run dev       # the page on :4320, with the docs behind it
bun run build && bun run preview
bun run check && bun test   # after a build
```

## Nobody edits it for a release

| On the site | Comes from |
| --- | --- |
| Changelog, "Lately", the version over the terminal | GitHub Releases, read while the site runs. `feat:` and `fix:` entries, and any `## Highlights` or `## Breaking` section. |
| "Everything you open OnTrack for" | The "What it does" table in `README.md` |
| The message for agents | "Use it with your coding agent" in `README.md` |
| How each command is written, under Commands | `help()` in `src/cli.ts`. What it does is in `docs/src/commands.ts`, and the build stops when the two do not match. |
| Agent commands | `contracts/agent-commands.json`, with a sentence and an example for each in `docs/src/agent-commands.ts` |
| The terminal on the page | Its views, groups, words and colours are those of `src/tui/`. Its layout, icons and sample tasks are in `ui/src/tui/`. |
| Command output in the figures and the docs | `bun run record`, which runs the real CLI against the test server with the sample tasks of the terminal |

## The docs

Each page is `docs/src/content/<slug>.mdx`, written for people who use the tool,
and has one line in `ui/src/lib/site.ts`. Only the two references are pages of
their own: `commands.astro` and `agent-commands.astro` in `docs/src/pages/`. What is only for contributors stays in
the repository's `docs/`.

A page can use `<Shown name="…" />` (a command with what it really printed),
`<Play />` (the app, to try), `<Cards slugs={[…]} />`, `<AgentMessage />` and
`<Session />`. Every page is also served as Markdown, at `/docs/<slug>.md`;
`docs/src/markdown.ts` says what each of these becomes there.

## The three bars

`ui/src/mark.ts` draws them on the graphics card. Before that starts, for people
who asked for less motion, and on machines without a graphics card, the pictures
in `web/public/mark/` stand there instead. After a change to the shader, take
them again:

```bash
CHROMIUM_PATH=/path/to/chromium bun site/scripts/still.ts   # from the repository root
```

## Astryx

Buttons, key caps, the palette and the navigation of the docs are Astryx's; their looks are in
`ui/src/theme/theme.ts`. `ui/src/lib/astryx.ts` compiles them from source, so
that a page carries only the styles it uses.

Every colour is a pair, for a light page and a dark one. The docs follow the reader's
system or what they chose in the bar (`docs/src/mode.ts`). The other pages are always dark.

## Deployment

The site is at <https://ontrack.hanyang.app>. That name is in `ui/src/lib/site.ts`,
and a deployment sets up the domain by itself.

`.github/workflows/site.yml` builds every pull request. It deploys after a push
to `master`, after a release, and when a release is edited or deleted, once the
repository has the secret `CLOUDFLARE_API_TOKEN`: one that may edit Workers and
their routes for the domain. A token that reaches several accounts also needs
the variable `CLOUDFLARE_ACCOUNT_ID`.

By hand, from this folder: `bun run build && bun run deploy`.

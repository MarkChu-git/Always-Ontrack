/** Puts the docs into the folder of files that the Start app's Worker serves. */
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { DOCS_PAGES, docsPath, markdownPath, SITE_URL } from '../ui/src/lib/site.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const assets = at('web/.cloudflare/output/v1/workers/default/assets');

/** A link inside the docs that leads nowhere stops the build. */
async function checkLinks(): Promise<void> {
  const pages = new Map<string, string>();
  for (const { slug } of DOCS_PAGES) {
    pages.set(docsPath(slug), await Bun.file(`${assets}${docsPath(slug)}index.html`).text());
    if (!(await Bun.file(assets + markdownPath(slug)).exists())) throw new Error(`${markdownPath(slug)} is missing`);
  }
  for (const [from, html] of pages) {
    for (const [, href] of html.matchAll(/ href="(\/docs\/[^"]*|#[^"]*)"/gu)) {
      const [path, id] = href!.split('#');
      // Styles, fonts and the Markdown of the page.
      if (path && !path.endsWith('/')) continue;
      const to = pages.get(path || from);
      if (to === undefined || (id && !to.includes(` id="${id}"`))) throw new Error(`${from} links to ${href}, which is not there`);
    }
  }
}

await rm(`${assets}/docs`, { recursive: true, force: true });
await cp(at('docs/dist'), `${assets}/docs`, { recursive: true });
await checkLinks();
// Agents look for this one at the root.
await cp(`${assets}/docs/llms.txt`, `${assets}/llms.txt`);
await Bun.write(`${assets}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/docs/sitemap-index.xml\n`);
console.log('docs are under /docs');

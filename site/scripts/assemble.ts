/** Puts the docs into the folder of files that the Start app's Worker serves. */
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { SITE_URL } from '../ui/src/lib/site.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const assets = at('web/.cloudflare/output/v1/workers/default/assets');

await rm(`${assets}/docs`, { recursive: true, force: true });
await cp(at('docs/dist'), `${assets}/docs`, { recursive: true });
// Agents look for this one at the root.
await cp(`${assets}/docs/llms.txt`, `${assets}/llms.txt`);
await Bun.write(`${assets}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/docs/sitemap-index.xml\n`);
console.log('docs are under /docs');

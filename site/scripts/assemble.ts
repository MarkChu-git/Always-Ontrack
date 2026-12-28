/** Puts the docs into the folder of files that the Start app's Worker serves. */
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const assets = at('web/.cloudflare/output/v1/workers/default/assets');

await rm(`${assets}/docs`, { recursive: true, force: true });
await cp(at('docs/dist'), `${assets}/docs`, { recursive: true });
// Agents look for this one at the root.
await cp(`${assets}/docs/llms.txt`, `${assets}/llms.txt`);
const site = process.env['VITE_SITE_URL'];
await Bun.write(
  `${assets}/robots.txt`,
  `User-agent: *\nAllow: /\n${site ? `Sitemap: ${site}/docs/sitemap-index.xml\n` : ''}`,
);
console.log('docs are under /docs');

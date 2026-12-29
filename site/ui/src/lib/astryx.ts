import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const home = new URL('../../node_modules/@astryxdesign/core/', import.meta.url);
const { exports } = JSON.parse(readFileSync(new URL('package.json', home), 'utf8')) as {
  exports: Record<string, { source?: string } | undefined>;
};

/**
 * Takes Astryx from its source, for StyleX to compile with our own components.
 * A page then gets the rules of what it uses, not the 346 kB of all of them.
 *
 * The palette is the exception: StyleX has one stylesheet for the whole site, and the
 * rules of a palette nobody has opened do not belong in it. It brings Astryx's own.
 */
export const astryx = (): Plugin => ({
  name: 'astryx-source',
  enforce: 'pre',
  resolveId(id, importer) {
    if (!id.startsWith('@astryxdesign/core/') || importer?.endsWith('/palette.tsx')) return;
    const source = exports[id.replace('@astryxdesign/core', '.')]?.source;
    return source && fileURLToPath(new URL(source, home));
  },
});

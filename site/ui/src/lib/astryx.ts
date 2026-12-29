import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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
export const astryx = () => ({
  name: 'astryx-source',
  enforce: 'pre' as const,
  resolveId(id: string, importer?: string) {
    if (!id.startsWith('@astryxdesign/core/') || importer?.endsWith('/palette.tsx')) return undefined;
    const source = exports[id.replace('@astryxdesign/core', '.')]?.source;
    return source && fileURLToPath(new URL(source, home));
  },
});

/**
 * How StyleX writes its rules. The targets are the first browsers that know `light-dark()`, which
 * Astryx needs anyway: for older ones it is rewritten into variables that nothing here sets.
 */
export const stylexOptions = {
  useCSSLayers: true,
  lightningcssOptions: { targets: { chrome: 123 << 16, firefox: 120 << 16, safari: (17 << 16) | (5 << 8) } },
};

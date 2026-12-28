/**
 * Bundle the TUI into `dist/tui/index.js`. The packages in `BUNDLED_PACKAGES`,
 * React among them, go inside it with their licence texts. What an installation
 * brings, such as the drawing engine for its platform, stays outside.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { bundledLicenses, readManifest } from './ci/check-licenses.ts';

const root = resolve(import.meta.dir, '..');

/** Pixel's package names its licence but does not carry the text. This copy is from its repository. */
const LICENSE_TEXTS: Readonly<Record<string, string>> = {
  '@zenbu-labs/pixel': join(import.meta.dir, 'licenses/pixel.txt'),
};

/** The names of the packages whose files are among a bundle's inputs. */
export function packagesIn(inputs: readonly string[]): string[] {
  const names = inputs.flatMap((path) => {
    const inside = path.replaceAll('\\', '/').split('node_modules/').slice(1).at(-1);
    return inside === undefined ? [] : [/^(?:@[^/]+\/)?[^/]+/u.exec(inside)![0]];
  });
  return [...new Set(names)].sort();
}

/** One comment that holds the licence of every bundled package. */
export async function licenseNotice(
  packages: readonly { readonly name: string; readonly directory: string }[],
): Promise<string> {
  const texts = await Promise.all(
    packages.map(async ({ name, directory }) => {
      const text = await readFile(LICENSE_TEXTS[name] ?? join(directory, 'LICENSE'), 'utf8');
      return `${name}\n\n${text.trim()}`;
    }),
  );
  const body = texts.join('\n\n---\n\n').replaceAll('*/', '* /');
  return `/*!\nThis file contains these packages:\n\n${body}\n*/\n`;
}

export async function bundleTui(): Promise<string> {
  const { dependencies, optionalDependencies } = readManifest(root);
  const result = await Bun.build({
    entrypoints: [join(root, 'src/tui/index.tsx')],
    root,
    target: 'bun',
    external: Object.keys({ ...dependencies, ...optionalDependencies }),
    // React's development build is slower and prints warnings over the screen.
    define: { 'process.env.NODE_ENV': '"production"' },
    // Names stay, so a stack trace in a bug report can be read.
    minify: { syntax: true, whitespace: true },
    metafile: true,
  });
  const licensed = bundledLicenses(root);
  const present = packagesIn(Object.keys(result.metafile!.inputs));
  const packages = present.map((name) => {
    const found = licensed.find((one) => one.name === name);
    if (!found) throw new Error(`${name} is in the TUI bundle but not in BUNDLED_PACKAGES.`);
    return found;
  });
  return `${await result.outputs[0]!.text()}\n${await licenseNotice(packages)}`;
}

if (import.meta.main) {
  const output = join(root, 'dist/tui/index.js');
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, await bundleTui());
}

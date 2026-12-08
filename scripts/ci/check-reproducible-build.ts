/**
 * Build twice and require byte-identical output. A build that embeds a
 * timestamp, a temporary path or an unordered listing cannot be checked
 * against the published package by anyone else.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/** SHA-256 of every file under `directory`, keyed by its path, in path order. */
export function hashTree(directory: string): Map<string, string> {
  const hashes = new Map<string, string>();
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    )) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else
        hashes.set(
          relative(directory, path),
          createHash('sha256').update(readFileSync(path)).digest('hex'),
        );
    }
  };
  walk(directory);
  return hashes;
}

/** Paths whose content differs, or that exist on one side only. */
export function diffTrees(
  first: ReadonlyMap<string, string>,
  second: ReadonlyMap<string, string>,
): string[] {
  return [...new Set([...first.keys(), ...second.keys()])]
    .filter((path) => first.get(path) !== second.get(path))
    .sort();
}

async function build(root: string): Promise<Map<string, string>> {
  const child = Bun.spawn(['bun', 'run', 'build'], {
    cwd: root,
    stdout: 'ignore',
    stderr: 'inherit',
  });
  if ((await child.exited) !== 0) throw new Error('bun run build failed.');
  return hashTree(join(root, 'dist'));
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, '../..');
  const first = await build(root);
  const second = await build(root);
  const differing = diffTrees(first, second);
  console.log(`${first.size} files built twice.`);
  if (differing.length > 0) {
    for (const path of differing) console.error(`Not reproducible: dist/${path}`);
    process.exit(1);
  }
}

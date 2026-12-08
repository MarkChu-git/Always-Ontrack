/**
 * After the build, the generators and the formatter have run, the checkout
 * must be unchanged: a tracked file that differs, or a new untracked file,
 * means something generated was committed stale or not committed at all.
 */
import { resolve } from 'node:path';

/** Paths `git status --porcelain` reports, without the two status columns. */
export function dirtyPaths(porcelain: string): string[] {
  return porcelain
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => line.slice(3));
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, '../..');
  const child = Bun.spawn(['git', 'status', '--porcelain', '--untracked-files=all'], {
    cwd: root,
    stdout: 'pipe',
    stderr: 'inherit',
  });
  const [exitCode, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()]);
  if (exitCode !== 0) process.exit(exitCode);
  const dirty = dirtyPaths(stdout);
  if (dirty.length > 0) {
    console.error('The checkout changed during the run. Commit the regenerated files:');
    for (const path of dirty) console.error(`  ${path}`);
    process.exit(1);
  }
  console.log('The checkout is unchanged.');
}

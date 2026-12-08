/**
 * Compile `src/` to JavaScript and run the architecture rules in
 * `.dependency-cruiser.cjs` over the result. The compile step exists because
 * dependency-cruiser cannot read TypeScript 7.0 sources; module paths in the
 * output mirror `src/` one to one.
 */
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '../..');
const output = join(root, '.depcruise');

async function run(command: string[]): Promise<void> {
  const child = Bun.spawn(command, { cwd: root, stdout: 'inherit', stderr: 'inherit' });
  const exitCode = await child.exited;
  if (exitCode !== 0) {
    await rm(output, { recursive: true, force: true });
    process.exit(exitCode);
  }
}

await rm(output, { recursive: true, force: true });
const emit = ['--outDir', output, '--declaration', 'false', '--sourceMap', 'false'];
await run(['bunx', 'tsc', '-p', 'tsconfig.json', ...emit]);
await run([
  'bunx',
  'tsc',
  '-p',
  'tsconfig.tui.json',
  '--noEmit',
  'false',
  '--rootDir',
  'src',
  ...emit,
]);
await run(['bunx', 'depcruise', '.depcruise', '--config', '.dependency-cruiser.cjs']);
await rm(output, { recursive: true, force: true });

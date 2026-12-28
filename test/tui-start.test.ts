import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { tuiSmokeEnvironment, verifyTui } from '../scripts/verify-package.ts';

async function withHome(use: (home: string) => Promise<void>): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), 'ontrack-tui-start-'));
  try {
    await use(home);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

test('a terminal that cannot show the TUI gets the numbered launcher', async () => {
  await withHome(async (home) => {
    const screen = await verifyTui([process.execPath, resolve('src/cli.ts')], home, home, {
      expect: 'launcher',
      env: { TERM: 'dumb' },
    });
    expect(screen).not.toContain('Error');
  });
});

test('an engine that cannot start is reported without drawing anything', async () => {
  await withHome(async (home) => {
    // Without a terminal the engine has nothing to open.
    const child = Bun.spawn([process.execPath, resolve('src/tui/index.tsx')], {
      env: tuiSmokeEnvironment(home),
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(await child.exited).toBe(1);
    expect(await new Response(child.stdout).text()).toBe('');
    expect(await new Response(child.stderr).text()).toBe('The TUI cannot be shown here.\n');
  });
});

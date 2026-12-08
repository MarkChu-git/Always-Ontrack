import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Isolated HOME and XDG_CONFIG_HOME for one test, under one temp root. */
export interface TestHome {
  root: string;
  xdgConfigHome: string;
  home: string;
  sessionPath: string;
  browserStatePath: string;
}

export async function makeTestHome(prefix = 'ontrack-test-'): Promise<TestHome> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  const xdgConfigHome = join(root, 'xdg');
  const home = join(root, 'home');
  // The managed browser-state store refuses directories group/other can access.
  await mkdir(join(xdgConfigHome, 'ontrack-cli'), { recursive: true, mode: 0o700 });
  await mkdir(join(home, '.config', 'ontrack-cli'), { recursive: true, mode: 0o700 });
  return {
    root,
    xdgConfigHome,
    home,
    sessionPath: join(xdgConfigHome, 'ontrack-cli', 'session.json'),
    browserStatePath: join(home, '.config', 'ontrack-cli', 'browser-state.json'),
  };
}

export async function cleanupTestHome(home: TestHome): Promise<void> {
  await rm(home.root, { recursive: true, force: true });
}

/** Write a saved session the CLI will accept as signed in. */
export async function seedTestSession(
  home: TestHome,
  session: { baseUrl: string } & Record<string, unknown>,
): Promise<void> {
  await writeFile(
    home.sessionPath,
    JSON.stringify({
      username: 'fixture-student',
      authToken: 'fixture-session-marker',
      savedAt: '2026-07-31T00:00:00.000Z',
      user: { id: 1, username: 'fixture-student', role: 'student' },
      ...session,
    }),
    { mode: 0o600 },
  );
}

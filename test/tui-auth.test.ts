import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encryptForCli } from '../src/lib/pair-login';
import { runChosenLogin, type LoginRequest } from '../src/tui/auth';

const ENV = {
  XDG_CONFIG_HOME: '',
  ONTRACK_RELAY_URL: 'https://pair.example.test',
  // A sign-in that does get as far as a browser fails with another message.
  ONTRACK_BROWSER: '/nonexistent/browser',
  ONTRACK_SSO_PROFILE: 'ephemeral',
};
const before = Object.fromEntries(Object.keys(ENV).map((name) => [name, process.env[name]]));
const { fetch } = globalThis;

beforeEach(async () => {
  Object.assign(process.env, ENV);
  process.env.XDG_CONFIG_HOME = await mkdtemp(join(tmpdir(), 'ontrack-tui-auth-'));
});

afterEach(async () => {
  globalThis.fetch = fetch;
  await rm(process.env.XDG_CONFIG_HOME!, { recursive: true, force: true });
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

/** OnTrack and the relay, answered by path. */
function serve(answer: (path: string) => Response | Promise<Response>): void {
  globalThis.fetch = (async (input: URL | RequestInfo) =>
    answer(new URL(String(input)).pathname)) as typeof fetch;
}

const saved = () => readdir(process.env.XDG_CONFIG_HOME!);
const method = () =>
  Response.json({ method: 'saml', redirect_to: 'https://monashuni.okta.com/login' });

/** Pair with a browser that hands over a live credential. */
function pair(signal: AbortSignal, onVerify: () => void): Promise<string> {
  let key = '';
  serve(async (path) => {
    if (path.endsWith('/auth/method')) return method();
    if (path.startsWith('/m/')) {
      return Response.json(
        await encryptForCli(key, {
          authToken: 'token-123',
          username: 'student1',
          contract: 'access-token',
        }),
      );
    }
    onVerify();
    return Response.json([]);
  });
  return runChosenLogin(
    {
      signal,
      onPairingSession: ({ pairingUrl }) => {
        key = new URLSearchParams(new URL(pairingUrl).hash.slice(1)).get('k')!;
      },
    },
    { method: 'pair' },
  );
}

test('pairing saves the session, unless it was cancelled before that', async () => {
  const cancelled = new AbortController();
  await expect(pair(cancelled.signal, () => cancelled.abort())).rejects.toMatchObject({
    message: 'The operation was aborted.',
  });
  expect(await saved()).toEqual([]);

  expect(await pair(new AbortController().signal, () => {})).toBe('student1');
  expect(await saved()).toEqual(['ontrack-cli']);
});

test.each<LoginRequest>([
  { method: 'browser' },
  { method: 'terminal', username: 'student1', password: 'secret' },
])('a cancelled sign-in opens no browser: $method', async (request) => {
  const cancelled = new AbortController();
  serve(() => {
    cancelled.abort();
    return method();
  });
  await expect(runChosenLogin({ signal: cancelled.signal }, request)).rejects.toMatchObject({
    message: 'The operation was aborted.',
  });
  expect(await saved()).toEqual([]);
});

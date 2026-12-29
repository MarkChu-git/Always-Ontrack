import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runChosenLogin, type LoginRequest } from '../src/tui/auth';

const ENV = {
  XDG_CONFIG_HOME: '',
  // A sign-in that does get as far as a browser fails with another message.
  ONTRACK_BROWSER: '/nonexistent/browser',
  ONTRACK_SSO_PROFILE: 'ephemeral',
};
const before = Object.fromEntries(Object.keys(ENV).map((name) => [name, process.env[name]]));
const { fetch } = globalThis;
let config = '';

beforeEach(async () => {
  Object.assign(process.env, ENV);
  config = await mkdtemp(join(tmpdir(), 'ontrack-tui-auth-'));
  process.env.XDG_CONFIG_HOME = config;
});

afterEach(async () => {
  globalThis.fetch = fetch;
  await rm(config, { recursive: true, force: true });
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

/** OnTrack, answering every request the same way. */
function serve(answer: () => Response): void {
  globalThis.fetch = (async () => answer()) as unknown as typeof fetch;
}

test.each<LoginRequest>([
  { method: 'browser' },
  { method: 'terminal', username: 'student1', password: 'secret' },
])('a cancelled sign-in opens no browser: $method', async (request) => {
  const cancelled = new AbortController();
  serve(() => {
    cancelled.abort();
    return Response.json({ method: 'saml', redirect_to: 'https://monashuni.okta.com/login' });
  });
  await expect(runChosenLogin({ signal: cancelled.signal }, request)).rejects.toMatchObject({
    message: 'The operation was aborted.',
  });
  expect(await readdir(config)).toEqual([]);
});

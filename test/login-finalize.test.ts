import { afterEach, beforeEach, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OnTrackApiClient } from '../src/lib/api.js';
import { setBrowserSessionStatePathForTests } from '../src/lib/auto-login.js';
import { OnTrackHttpError, OnTrackTransportError } from '../src/lib/auth.js';
import {
  finalizeCapturedLogin,
  finalizeStoredBrowserCapture,
  StoredBrowserCredentialRejectedError,
  type CapturedLoginMaterial,
} from '../src/lib/login-finalize.js';

/**
 * Which credentials may be replayed through `POST /auth` and which may not is
 * what decides whether login works at all: OnTrack answers 419 when an already
 * active access token is offered there, so a capture that is already a live API
 * token has to be persisted as-is.
 */

const BASE_URL = 'https://ontrack.example.test/api';
const LANDING_TOKEN = 'landing-token';
const EXCHANGED_TOKEN = 'exchanged-token';

const originalFetch = globalThis.fetch;
const originalConfigHome = process.env.XDG_CONFIG_HOME;
let configRoot = '';

interface RecordedCall {
  url: string;
  method: string;
}

function mockFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
): RecordedCall[] {
  const calls: RecordedCall[] = [];
  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? 'GET' });
    return handler(String(input), init);
  }) as typeof fetch;
  return calls;
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function exchangeResponse(): Response {
  return jsonResponse(
    {
      auth_token: EXCHANGED_TOKEN,
      auth_token_expiry: '2026-08-21T00:00:00.000Z',
      user: { id: 1, username: 'student1', role: 'student' },
    },
    201,
  );
}

/** The one-time login token of the sign_in landing URL. */
const LANDING: CapturedLoginMaterial = {
  authToken: LANDING_TOKEN,
  username: 'student1',
  contract: 'legacy-auth',
  source: 'browser-sso',
};

function readPersistedSession(): Promise<string> {
  return readFile(join(configRoot, 'ontrack-cli', 'session.json'), 'utf8');
}

beforeEach(async () => {
  configRoot = await mkdtemp(join(tmpdir(), 'ontrack-finalize-'));
  process.env.XDG_CONFIG_HOME = configRoot;
  setBrowserSessionStatePathForTests(join(configRoot, 'browser-state.json'));
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  setBrowserSessionStatePathForTests(undefined);
  if (originalConfigHome === undefined) {
    delete process.env.XDG_CONFIG_HOME;
  } else {
    process.env.XDG_CONFIG_HOME = originalConfigHome;
  }
  await rm(configRoot, { recursive: true, force: true });
});

test('a captured landing-URL token is exchanged', async () => {
  const calls = mockFetch((url) => {
    assert.match(url, /\/api\/auth$/);
    return exchangeResponse();
  });

  const session = await finalizeCapturedLogin(new OnTrackApiClient(BASE_URL), LANDING);

  assert.equal(session.authToken, EXCHANGED_TOKEN);
  assert.equal(session.source, 'browser-sso');
  assert.deepEqual(
    calls.map((call) => call.method),
    ['POST'],
  );
  assert.match(await readPersistedSession(), new RegExp(EXCHANGED_TOKEN));
});

test('a failed exchange keeps its error and saves no session', async () => {
  const unreachable = (): never => {
    throw new Error('connect ECONNREFUSED');
  };
  for (const [answer, expected] of [
    [() => jsonResponse({ error: 'Authentication Timeout' }, 419), OnTrackHttpError],
    [() => jsonResponse({ error: 'service unavailable' }, 503), OnTrackHttpError],
    [unreachable, OnTrackTransportError],
  ] as const) {
    mockFetch(answer);
    await assert.rejects(
      () => finalizeCapturedLogin(new OnTrackApiClient(BASE_URL), LANDING),
      expected,
    );
    await assert.rejects(() => stat(join(configRoot, 'ontrack-cli', 'session.json')));
  }
});

test('a browser access-token capture still persists with no HTTP at all', async () => {
  const calls = mockFetch(() => {
    throw new Error('no request expected');
  });

  const session = await finalizeCapturedLogin(new OnTrackApiClient(BASE_URL), {
    authToken: 'browser-access-token',
    username: 'student1',
    expiresAt: '2026-08-21T00:00:00.000Z',
    contract: 'access-token',
    source: 'access-token',
  });

  assert.equal(session.authToken, 'browser-access-token');
  assert.equal(session.source, 'access-token');
  assert.equal(calls.length, 0);
});

test('a live credential from a stored browser page is kept as-is unless OnTrack rejects it', async () => {
  // The probe marks storage, cookie and request-header tokens live, and
  // `POST /auth` answers 419 for one of those. A 403 or 5xx says nothing about
  // the credential itself.
  for (const status of [200, 403, 500]) {
    const calls = mockFetch((url, init) => {
      assert.match(url, /\/api\/projects$/);
      assert.equal(new Headers(init?.headers).get('Auth-Token'), 'page-token');
      return jsonResponse([], status);
    });

    const session = await finalizeStoredBrowserCapture(new OnTrackApiClient(BASE_URL), {
      authToken: 'page-token',
      username: 'student1',
      source: 'local_storage',
      contract: 'access-token',
    });

    assert.equal(session.authToken, 'page-token', `status ${status}`);
    assert.equal(session.source, 'browser-sso');
    assert.deepEqual(
      calls.map((call) => call.method),
      ['GET'],
      `status ${status}`,
    );
    assert.match(await readPersistedSession(), /page-token/);
  }
});

test('a stored browser credential OnTrack rejects is never offered to the /auth exchange', async () => {
  const calls = mockFetch(() => jsonResponse({ error: 'Authentication token expired.' }, 419));

  await assert.rejects(
    () =>
      finalizeStoredBrowserCapture(new OnTrackApiClient(BASE_URL), {
        authToken: 'dead-page-token',
        username: 'student1',
        source: 'auth_request',
        contract: 'access-token',
      }),
    StoredBrowserCredentialRejectedError,
  );
  assert.deepEqual(
    calls.map((call) => call.method),
    ['GET'],
  );
  await assert.rejects(() => stat(join(configRoot, 'ontrack-cli', 'session.json')));
});

test('a pending landing-URL token from a stored browser session goes through the /auth exchange', async () => {
  // The probe marks only the sign_in landing URL's one-time login token pending.
  const calls = mockFetch((url) => {
    assert.match(url, /\/api\/auth$/);
    return exchangeResponse();
  });

  const session = await finalizeStoredBrowserCapture(new OnTrackApiClient(BASE_URL), {
    authToken: 'landing-token',
    username: 'student1',
    source: 'url',
    contract: 'legacy-auth',
  });

  assert.equal(session.authToken, EXCHANGED_TOKEN);
  assert.equal(session.source, 'browser-sso');
  assert.deepEqual(
    calls.map((call) => call.method),
    ['POST'],
  );
});

test('a cancelled sign-in saves neither a session nor a refresh cookie', async () => {
  const finalize = (material: CapturedLoginMaterial, signal: AbortSignal) =>
    finalizeCapturedLogin(new OnTrackApiClient(BASE_URL), material, () => undefined, signal);
  const cancelled = new AbortController();
  const calls = mockFetch(() => {
    cancelled.abort();
    const response = exchangeResponse();
    response.headers.append('set-cookie', 'refresh_token=fresh; Path=/api/auth');
    response.headers.append('set-cookie', 'username=student1; Path=/api/auth');
    return response;
  });
  await assert.rejects(finalize(LANDING, cancelled.signal), { name: 'AbortError' });
  assert.equal(calls.length, 1);

  const none = mockFetch(() => exchangeResponse());
  const live = {
    ...LANDING,
    contract: 'access-token',
    source: 'access-token',
    expiresAt: '2027-01-01T00:00:00.000Z',
  } as const;
  for (const material of [LANDING, live]) {
    await assert.rejects(finalize(material, AbortSignal.abort()), { name: 'AbortError' });
  }
  assert.deepEqual(none, []);
  assert.deepEqual(await readdir(configRoot), []);
});

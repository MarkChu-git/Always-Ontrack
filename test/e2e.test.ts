import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'bun:test';
import type { CredentialSource } from '../src/lib/types.js';
import { runCli as runSharedCli, type CliResult } from './support/cli.ts';
import { cleanupTestHome, makeTestHome, type TestHome } from './support/temp-home.ts';

/**
 * End-to-end tests: run the real CLI dispatcher (in-process by default, see
 * test/support/cli.ts) against a loopback mock of the OnTrack API, with both
 * credential stores isolated into temp homes.
 *
 * Covered lifecycle:
 *   login (token exchange) -> persisted session + week-long refresh cookie
 *   expired session -> silent HTTP renewal via the refresh cookie
 *   declined refresh cookie -> human-verification error, credential preserved
 */

interface MockHits {
  authExchange: number;
  accessToken: number;
  projects: number;
  authMethod: number;
}

const ACCESS_TOKEN = 'e2e-access-token';
const RENEWED_TOKEN = 'e2e-renewed-token';
const REFRESH_TOKEN = 'e2e-refresh-token';
/** The pending one-time token in the sign_in landing URL. */
const LANDING_TOKEN = 'landing-url-token';
const USERNAME = 'student1';

function runCli(
  args: string[],
  home: TestHome,
  options: {
    env?: Record<string, string>;
    onStdout?: (chunk: string) => void;
    /** Piped to the CLI, then closed; without it stdin is at EOF from the start. */
    stdin?: string;
    /** Give up on a CLI that blocks, e.g. on a prompt that never gets an answer. */
    timeoutMs?: number;
  } = {},
): Promise<CliResult> {
  return runSharedCli(args, { home: home.home, xdgConfigHome: home.xdgConfigHome, ...options });
}

const makeHome = (): Promise<TestHome> => makeTestHome('ontrack-e2e-');
const cleanupHome = cleanupTestHome;

function refreshCookiePair(expires: Date): string[] {
  const expiresAttr = expires.toUTCString();
  return [
    `refresh_token=${REFRESH_TOKEN}; Path=/api/auth; Expires=${expiresAttr}; HttpOnly; Secure`,
    `username=${USERNAME}; Path=/api/auth; Expires=${expiresAttr}; HttpOnly; Secure`,
  ];
}

function signInPayload(token: string) {
  return {
    auth_token: token,
    auth_token_expiry: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    user: {
      id: 1,
      username: USERNAME,
      role: 'student',
      first_name: 'E2e',
      last_name: 'Student',
      email: 'student1@example.test',
    },
  };
}

async function readBody(request: NodeJS.TypedEmitter): Promise<string> {
  let body = '';
  for await (const chunk of request as AsyncIterable<Buffer>) {
    body += chunk.toString('utf8');
  }
  return body;
}

async function startMock(
  handler: (
    request: { url?: string; method?: string; headers: Record<string, unknown> },
    body: string,
  ) => { status: number; json?: unknown; setCookie?: string[] } | null,
): Promise<{ server: Server; baseUrl: string; hits: MockHits }> {
  const hits: MockHits = { authExchange: 0, accessToken: 0, projects: 0, authMethod: 0 };
  const server = createServer((request, response) => {
    void (async () => {
      const body = request.method === 'POST' ? await readBody(request) : '';
      if (request.url === '/api/auth' && request.method === 'POST') hits.authExchange += 1;
      if (request.url === '/api/auth/access-token') hits.accessToken += 1;
      if (request.url === '/api/projects') hits.projects += 1;
      if (request.url === '/api/auth/method') hits.authMethod += 1;
      const outcome = handler(
        request as { url?: string; method?: string; headers: Record<string, unknown> },
        body,
      );
      if (outcome === null) {
        response.writeHead(404).end();
        return;
      }
      const headers: Record<string, string | string[]> = {
        'content-type': 'application/json',
      };
      if (outcome.setCookie) {
        headers['set-cookie'] = outcome.setCookie;
      }
      response.writeHead(outcome.status, headers);
      response.end(outcome.json === null ? 'null' : JSON.stringify(outcome.json));
    })();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return { server, baseUrl: `http://127.0.0.1:${address.port}/api`, hits };
}

async function seedSession(
  home: TestHome,
  baseUrl: string,
  expiresAt: string,
  source: CredentialSource = 'browser-sso',
): Promise<void> {
  await writeFile(
    home.sessionPath,
    JSON.stringify({
      baseUrl,
      username: USERNAME,
      authToken: 'e2e-stale-token',
      savedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      expiresAt,
      user: { id: 1, username: USERNAME, role: 'student' },
      source,
    }),
    { mode: 0o600 },
  );
}

/** The refresh token the CLI keeps in its browser-state file, if any. */
async function storedRefreshToken(home: TestHome): Promise<string | undefined> {
  const state = JSON.parse(await readFile(home.browserStatePath, 'utf8')) as {
    cookies: Array<{ name: string; value: string }>;
  };
  return state.cookies.find((cookie) => cookie.name === 'refresh_token')?.value;
}

async function seedBrowserState(home: TestHome): Promise<void> {
  const expires = Math.floor((Date.now() + 7 * 24 * 60 * 60 * 1000) / 1000);
  const cookie = (name: string, value: string) => ({
    name,
    value,
    domain: '127.0.0.1',
    path: '/api/auth',
    expires,
    httpOnly: true,
    secure: true,
    sameSite: 'Lax' as const,
  });
  await writeFile(
    home.browserStatePath,
    JSON.stringify({
      cookies: [cookie('refresh_token', REFRESH_TOKEN), cookie('username', USERNAME)],
      origins: [],
    }),
    { mode: 0o600 },
  );
}

test('e2e: login with a token stores the session and the week-long refresh cookie', async () => {
  const home = await makeHome();
  const { server, baseUrl } = await startMock((request, body) => {
    if (request.url === '/api/auth/method') {
      return {
        status: 200,
        json: { method: 'saml', redirect_to: 'https://idp.example.test/sso?SAMLRequest=x' },
      };
    }
    if (request.url === '/api/auth' && request.method === 'POST') {
      const payload = JSON.parse(body) as Record<string, unknown>;
      assert.equal(payload.username, USERNAME);
      assert.equal(payload.auth_token, 'one-time-e2e-token');
      assert.equal(payload.remember, true);
      return {
        status: 201,
        json: signInPayload(ACCESS_TOKEN),
        setCookie: refreshCookiePair(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
      };
    }
    return null;
  });

  try {
    const method = await runCli(['auth-method', '--base-url', baseUrl, '--json'], home);
    assert.equal(method.exitCode, 0, method.stderr);
    assert.equal(JSON.parse(method.stdout).method, 'saml');

    const login = await runCli(
      [
        'login',
        '--auth-token',
        'one-time-e2e-token',
        '--username',
        USERNAME,
        '--base-url',
        baseUrl,
      ],
      home,
    );
    assert.equal(login.exitCode, 0, login.stderr);

    const session = JSON.parse(await readFile(home.sessionPath, 'utf8')) as {
      authToken: string;
      baseUrl: string;
      expiresAt?: string;
    };
    assert.equal(session.authToken, ACCESS_TOKEN);
    assert.equal(session.baseUrl, baseUrl);
    assert.ok(session.expiresAt && Date.parse(session.expiresAt) > Date.now());

    const stateStats = await stat(home.browserStatePath);
    assert.equal(stateStats.mode & 0o777, 0o600, 'browser-state must stay operator-only');
    const state = JSON.parse(await readFile(home.browserStatePath, 'utf8')) as {
      cookies: Array<{ name: string; value: string; expires: number }>;
    };
    const refresh = state.cookies.find((cookie) => cookie.name === 'refresh_token');
    const user = state.cookies.find((cookie) => cookie.name === 'username');
    assert.equal(refresh?.value, REFRESH_TOKEN);
    assert.equal(user?.value, USERNAME);
    assert.ok(refresh, 'refresh cookie stored');
    const refreshTtlDays = (refresh.expires * 1000 - Date.now()) / 86_400_000;
    assert.ok(
      refreshTtlDays > 6 && refreshTtlDays < 8,
      `refresh cookie should live about a week, got ${refreshTtlDays.toFixed(2)}d`,
    );
  } finally {
    server.close();
    await cleanupHome(home);
  }
}, 30_000);

test('e2e: an expired session silently renews over plain HTTP and then serves data commands', async () => {
  const home = await makeHome();
  const { server, baseUrl, hits } = await startMock((request) => {
    if (request.url === '/api/auth/access-token' && request.method === 'POST') {
      const cookie = String(request.headers.cookie ?? '');
      assert.ok(cookie.includes(`refresh_token=${REFRESH_TOKEN}`), cookie);
      assert.ok(cookie.includes(`username=${USERNAME}`), cookie);
      return { status: 201, json: signInPayload(RENEWED_TOKEN) };
    }
    if (request.url === '/api/projects') {
      assert.equal(request.headers['auth-token'], RENEWED_TOKEN);
      assert.equal(request.headers.username, USERNAME);
      return {
        status: 200,
        json: [{ id: 101, target_grade: 0, unit: { id: 55, code: 'FIT0001' } }],
      };
    }
    return null;
  });

  try {
    await seedSession(home, baseUrl, new Date(Date.now() - 60 * 1000).toISOString());
    await seedBrowserState(home);

    const projects = await runCli(['projects', '--json'], home);
    assert.equal(projects.exitCode, 0, projects.stderr);
    const parsed = JSON.parse(projects.stdout) as Array<Record<string, unknown>>;
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].id, 101);

    assert.equal(hits.accessToken, 1, 'exactly one silent renewal over plain HTTP');
    assert.equal(hits.projects, 1);

    const session = JSON.parse(await readFile(home.sessionPath, 'utf8')) as {
      authToken: string;
      expiresAt?: string;
    };
    assert.equal(session.authToken, RENEWED_TOKEN);
    assert.ok(session.expiresAt && Date.parse(session.expiresAt) > Date.now());
  } finally {
    server.close();
    await cleanupHome(home);
  }
}, 30_000);

test('e2e: a declined refresh cookie yields a human-verification error and preserves the credential', async () => {
  const home = await makeHome();
  const { server, baseUrl } = await startMock((request) => {
    if (request.url === '/api/auth/access-token' && request.method === 'POST') {
      // Production declines a bad/absent refresh cookie with 201 + null.
      return { status: 201, json: null };
    }
    if (request.url === '/api/auth/method') {
      // No redirect_to: the broker stops before any browser-based capture.
      return { status: 200, json: { method: 'database' } };
    }
    return null;
  });

  try {
    await seedSession(home, baseUrl, new Date(Date.now() - 60 * 1000).toISOString());
    await seedBrowserState(home);

    const projects = await runCli(['projects', '--json'], home);
    assert.notEqual(projects.exitCode, 0, 'command must fail without valid credentials');
    assert.match(projects.stderr, /human verification/i);

    // The stored refresh credential must survive a failed silent renewal:
    // one transient failure must never force a full re-login.
    assert.equal(await storedRefreshToken(home), REFRESH_TOKEN);
  } finally {
    server.close();
    await cleanupHome(home);
  }
}, 30_000);

test('e2e: a session saved by the removed pairing sign-in works until it expires', async () => {
  const home = await makeHome();
  const { server, baseUrl, hits } = await startMock((request) => {
    if (request.url !== '/api/projects') return null;
    assert.equal(request.headers['auth-token'], 'e2e-stale-token');
    return { status: 200, json: [] };
  });
  try {
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    await seedSession(home, baseUrl, expiresAt, 'pair-relay');
    const projects = await runCli(['projects', '--json'], home);
    assert.equal(projects.exitCode, 0, projects.stderr);
    assert.deepEqual(JSON.parse(projects.stdout), []);
    assert.equal(hits.projects, 1);
  } finally {
    server.close();
    await cleanupHome(home);
  }
});

/** A browser executable that does not exist: any launch attempt fails at once. */
function missingBrowserPath(home: TestHome): string {
  return join(home.home, 'no-browser-installed');
}

test('e2e: login renews a stored refresh cookie over plain HTTP, with no browser and no /auth replay', async () => {
  const home = await makeHome();
  const { server, baseUrl, hits } = await startMock((request) => {
    if (request.url === '/api/auth/method') {
      return {
        status: 200,
        json: { method: 'saml', redirect_to: 'https://idp.example.test/sso?SAMLRequest=x' },
      };
    }
    if (request.url === '/api/auth/access-token' && request.method === 'POST') {
      const cookie = String(request.headers.cookie ?? '');
      assert.ok(cookie.includes(`refresh_token=${REFRESH_TOKEN}`), cookie);
      assert.ok(cookie.includes(`username=${USERNAME}`), cookie);
      return { status: 201, json: signInPayload(RENEWED_TOKEN) };
    }
    return null;
  });

  try {
    await seedBrowserState(home);

    const login = await runCli(['login', '--base-url', baseUrl, '--no-open'], home, {
      env: {
        ONTRACK_HEADLESS: '1',
        ONTRACK_BROWSER_PATH: missingBrowserPath(home),
      },
      timeoutMs: 20_000,
    });
    assert.equal(login.exitCode, 0, `${login.stdout}\n${login.stderr}`);
    assert.equal(hits.accessToken, 1, 'exactly one renewal over plain HTTP');
    // A renewed token is already live: `POST /auth` would answer it with 419.
    assert.equal(hits.authExchange, 0, 'nothing may be replayed through /auth');
    assert.doesNotMatch(login.stdout, /probe failed|capture failed/i, 'no browser launch');

    const session = JSON.parse(await readFile(home.sessionPath, 'utf8')) as {
      authToken: string;
      source?: string;
      expiresAt?: string;
    };
    assert.equal(session.authToken, RENEWED_TOKEN);
    assert.equal(session.source, 'access-token');
    assert.ok(session.expiresAt && Date.parse(session.expiresAt) > Date.now());

    // The refresh credential stays in place for the next renewal.
    assert.equal(await storedRefreshToken(home), REFRESH_TOKEN);
  } finally {
    server.close();
    await cleanupHome(home);
  }
}, 30_000);

test('e2e: a declined stored refresh cookie falls through to sign-in without a browser probe', async () => {
  const home = await makeHome();
  const { server, baseUrl, hits } = await startMock((request) => {
    if (request.url === '/api/auth/method') {
      return {
        status: 200,
        json: { method: 'saml', redirect_to: 'https://idp.example.test/sso?SAMLRequest=x' },
      };
    }
    if (request.url === '/api/auth/access-token' && request.method === 'POST') {
      // Production declines a bad/absent refresh cookie with 201 + null.
      return { status: 201, json: null };
    }
    if (request.url === '/api/auth' && request.method === 'POST') {
      return { status: 201, json: signInPayload(ACCESS_TOKEN) };
    }
    return null;
  });

  try {
    await seedBrowserState(home);

    const login = await runManualPasteLogin({
      home,
      baseUrl,
      stdin: `https://ontrack.example.test/sign_in?authToken=${LANDING_TOKEN}&username=${USERNAME}\n`,
    });
    assert.equal(login.exitCode, 0, `${login.stdout}\n${login.stderr}`);
    assert.equal(hits.accessToken, 1, 'the stored cookie is offered once over HTTP');
    // A state that only holds a refresh cookie gives a page nothing to hand
    // back, so a declined cookie must not cost a browser launch.
    assert.doesNotMatch(login.stdout, /probe failed/i);

    const session = JSON.parse(await readFile(home.sessionPath, 'utf8')) as {
      authToken: string;
    };
    assert.equal(session.authToken, ACCESS_TOKEN);
    // One declined renewal is not proof the credential is dead.
    assert.equal(await storedRefreshToken(home), REFRESH_TOKEN);
  } finally {
    server.close();
    await cleanupHome(home);
  }
}, 30_000);

test('e2e: login refuses an option it does not know before doing anything', async () => {
  const home = await makeHome();
  try {
    for (const args of [['--pair'], ['--no-pair'], ['--relay-url', 'https://x.test'], ['--atuo']]) {
      const login = await runCli(['login', ...args], home, { env: { ONTRACK_HEADLESS: '1' } });
      assert.notEqual(login.exitCode, 0);
      assert.ok(login.stderr.includes(`Unknown login option: ${args[0]}.`), login.stderr);
      assert.equal(login.stdout, '');
    }
  } finally {
    await cleanupHome(home);
  }
});

test('e2e: --sso and --auto together fail fast', async () => {
  const home = await makeHome();
  try {
    const login = await runCli(['login', '--sso', '--auto'], home, {
      env: { ONTRACK_HEADLESS: '1' },
    });
    assert.notEqual(login.exitCode, 0);
    assert.match(login.stderr, /either --auto or --sso/);
  } finally {
    await cleanupHome(home);
  }
});

/**
 * Run `login` where only the manual sign_in URL paste is left: no launchable
 * browser. Without `stdin`, the paste prompt finds stdin at EOF.
 */
function runManualPasteLogin(options: {
  home: TestHome;
  baseUrl: string;
  stdin?: string;
}): Promise<CliResult> {
  return runCli(['login', '--base-url', options.baseUrl, '--no-open'], options.home, {
    env: {
      ONTRACK_HEADLESS: '1',
      ONTRACK_BROWSER_PATH: missingBrowserPath(options.home),
    },
    stdin: options.stdin,
    timeoutMs: 15_000,
  });
}

test('e2e: a non-interactive login that cannot obtain credentials fails instead of exiting 0', async () => {
  const home = await makeHome();
  const { server, baseUrl } = await startMock((request) => {
    if (request.url === '/api/auth/method') {
      return {
        status: 200,
        json: { method: 'saml', redirect_to: 'https://idp.example.test/sso?SAMLRequest=x' },
      };
    }
    return null;
  });

  try {
    const login = await runManualPasteLogin({ home, baseUrl });
    assert.notEqual(login.exitCode, 0, 'a login that saved nothing must not report success');
    assert.match(login.stderr, /sign_in URL/);
    assert.match(login.stderr, /\bclosed\b/i);
    await assert.rejects(() => stat(home.sessionPath));
  } finally {
    server.close();
    await cleanupHome(home);
  }
}, 30_000);

test('e2e: a sign_in URL piped into the manual fallback still completes login', async () => {
  const home = await makeHome();
  const { server, baseUrl, hits } = await startMock((request, body) => {
    if (request.url === '/api/auth/method') {
      return {
        status: 200,
        json: { method: 'saml', redirect_to: 'https://idp.example.test/sso?SAMLRequest=x' },
      };
    }
    if (request.url === '/api/auth' && request.method === 'POST') {
      const payload = JSON.parse(body) as Record<string, unknown>;
      assert.equal(payload.auth_token, LANDING_TOKEN);
      assert.equal(payload.username, USERNAME);
      return { status: 201, json: signInPayload(ACCESS_TOKEN) };
    }
    return null;
  });

  try {
    const login = await runManualPasteLogin({
      home,
      baseUrl,
      stdin: `https://ontrack.example.test/sign_in?authToken=${LANDING_TOKEN}&username=${USERNAME}\n`,
    });
    assert.equal(login.exitCode, 0, login.stderr);
    assert.equal(hits.authExchange, 1);
    const session = JSON.parse(await readFile(home.sessionPath, 'utf8')) as {
      authToken: string;
    };
    assert.equal(session.authToken, ACCESS_TOKEN);
  } finally {
    server.close();
    await cleanupHome(home);
  }
}, 30_000);

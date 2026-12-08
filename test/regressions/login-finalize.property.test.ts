/**
 * BUG-018, BUG-041..043: which captured credentials may be offered to
 * `POST /auth`. doubtfire-api answers 419 for anything but a pending one-time
 * login token, so replaying a live token throws a working credential away.
 * See test/regressions/LEDGER.md.
 */
import { afterEach, beforeEach, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OnTrackApiClient } from '../../src/lib/api.js';
import { OnTrackHttpError } from '../../src/lib/auth.js';
import { setBrowserSessionStatePathForTests } from '../../src/lib/auto-login.js';
import {
  finalizeCapturedLogin,
  finalizeStoredBrowserCapture,
  PairedCredentialRejectedError,
  StoredBrowserCredentialRejectedError,
} from '../../src/lib/login-finalize.js';
import { fc, fcConfig } from '../support/fc.js';

const BASE_URL = 'https://ontrack.example.test/api';
const EXCHANGED_TOKEN = 'exchanged-token';
const originalFetch = globalThis.fetch;
const originalConfigHome = process.env.XDG_CONFIG_HOME;
let root = '';

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ontrack-regress-finalize-'));
  process.env.XDG_CONFIG_HOME = root;
  setBrowserSessionStatePathForTests(join(root, 'browser-state.json'));
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  setBrowserSessionStatePathForTests(undefined);
  if (originalConfigHome === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = originalConfigHome;
  await rm(root, { recursive: true, force: true });
});

type Verification = number | 'transport';

interface Server {
  /** Tokens offered to POST /auth, in order. */
  exchanged: string[];
  /** Number of authenticated verification reads. */
  reads: number;
}

/** A doubtfire stand-in: one verification read route and the /auth exchange. */
function serve(verification: Verification, exchangeStatus: number): Server {
  const server: Server = { exchanged: [], reads: 0 };
  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'POST' && url.pathname === '/api/auth') {
      server.exchanged.push((JSON.parse(String(init?.body)) as { auth_token: string }).auth_token);
      if (exchangeStatus >= 400) return new Response('', { status: exchangeStatus });
      return Response.json(
        {
          auth_token: EXCHANGED_TOKEN,
          auth_token_expiry: '2030-01-01T00:00:00.000Z',
          user: { id: 1, username: 'student1' },
        },
        { status: exchangeStatus },
      );
    }
    if (method === 'GET' && url.pathname === '/api/projects') {
      server.reads += 1;
      if (verification === 'transport') throw new TypeError('fetch failed');
      return new Response(verification < 300 ? '[]' : '', { status: verification });
    }
    throw new Error(`unexpected request: ${method} ${url.pathname}`);
  }) as typeof fetch;
  return server;
}

async function persistedToken(): Promise<string | null> {
  try {
    const raw = await readFile(join(root, 'ontrack-cli', 'session.json'), 'utf8');
    return (JSON.parse(raw) as { authToken: string }).authToken;
  } catch {
    return null;
  }
}

const token = fc
  .stringMatching(/^[A-Za-z0-9_-]{8,24}$/)
  .filter((value) => value !== EXCHANGED_TOKEN);
const verification = fc.oneof(
  fc.constantFrom<Verification>(200, 204, 401, 419, 403, 404, 429, 500, 502, 503, 'transport'),
  fc.integer({ min: 200, max: 599 }),
);
const exchangeStatus = fc.constantFrom(201, 200, 401, 419, 403, 500);
const expiresAt = fc.option(fc.constant('2030-06-01T00:00:00.000Z'), { nil: undefined });
const definiteRejection = (status: Verification): boolean => status === 401 || status === 419;

test('BUG-042/043 a paired credential reaches POST /auth only when it can still be a pending login token', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        authToken: token,
        contract: fc.constantFrom(undefined, 'access-token' as const, 'legacy-auth' as const),
        verification,
        exchangeStatus,
        expiresAt,
      }),
      async (input) => {
        await rm(join(root, 'ontrack-cli'), { recursive: true, force: true });
        const server = serve(input.verification, input.exchangeStatus);
        const outcome = await finalizeCapturedLogin(
          new OnTrackApiClient(BASE_URL),
          {
            authToken: input.authToken,
            username: 'student1',
            source: 'pair-relay',
            contract: input.contract,
            expiresAt: input.expiresAt,
          },
          () => undefined,
        ).then(
          (session) => ({ session, error: undefined }),
          (error: unknown) => ({ session: undefined, error }),
        );

        const mayExchange =
          input.contract === 'legacy-auth' ||
          (input.contract === undefined && definiteRejection(input.verification));
        // The invariant #65 broke: a live token is never replayed.
        assert.deepEqual(server.exchanged, mayExchange ? [input.authToken] : []);
        assert.equal(server.reads, input.contract === 'legacy-auth' ? 0 : 1);

        if (!mayExchange) {
          if (input.contract === 'access-token' && definiteRejection(input.verification)) {
            // BUG-043: a minted token OnTrack rejects is dead, not pending.
            assert.ok(outcome.error instanceof PairedCredentialRejectedError);
            assert.equal(await persistedToken(), null);
          } else {
            // A 403, a 5xx or a transport failure never discards the credential.
            assert.equal(outcome.session?.authToken, input.authToken);
            assert.equal(outcome.session?.expiresAt, input.expiresAt);
            assert.equal(await persistedToken(), input.authToken);
          }
          return;
        }
        if (input.exchangeStatus < 400) {
          assert.equal(outcome.session?.authToken, EXCHANGED_TOKEN);
          assert.equal(await persistedToken(), EXCHANGED_TOKEN);
        } else if (input.exchangeStatus === 401 || input.exchangeStatus === 419) {
          // BUG-041: a spent landing-URL token reads as "pair again", never a bare 419.
          assert.ok(outcome.error instanceof PairedCredentialRejectedError);
          assert.doesNotMatch((outcome.error as Error).message, /419|401/);
          assert.equal(await persistedToken(), null);
        } else {
          assert.ok(outcome.error instanceof OnTrackHttpError);
          assert.equal(await persistedToken(), null);
        }
      },
    ),
    fcConfig({
      examples: [
        // #65: the bookmarklet's minted token went to POST /auth and got 419.
        [
          {
            authToken: 'paired-token',
            contract: undefined,
            verification: 200,
            exchangeStatus: 419,
            expiresAt: undefined,
          },
        ],
        // #65 self-review: a declared access-token fell back to the exchange.
        [
          {
            authToken: 'paired-token',
            contract: 'access-token',
            verification: 419,
            exchangeStatus: 419,
            expiresAt: undefined,
          },
        ],
        // #65: a 403 for a restricted role must not recreate the bug.
        [
          {
            authToken: 'paired-token',
            contract: undefined,
            verification: 403,
            exchangeStatus: 419,
            expiresAt: undefined,
          },
        ],
        // #69: the paste fallback's spent token surfaced OnTrack's raw 419.
        [
          {
            authToken: 'paired-token',
            contract: 'legacy-auth',
            verification: 200,
            exchangeStatus: 419,
            expiresAt: undefined,
          },
        ],
      ],
    }),
  );
});

test('BUG-018 a stored-browser capture is exchanged only when it is the landing-URL login token', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        authToken: token,
        contract: fc.constantFrom(undefined, 'access-token' as const, 'legacy-auth' as const),
        source: fc.constantFrom(
          'url',
          'storage',
          'cookie',
          'auth_request',
          'auth_response',
        ) as fc.Arbitrary<'url' | 'storage' | 'cookie' | 'auth_request' | 'auth_response'>,
        verification,
        exchangeStatus,
        expiresAt,
      }),
      async (input) => {
        await rm(join(root, 'ontrack-cli'), { recursive: true, force: true });
        const server = serve(input.verification, input.exchangeStatus);
        const outcome = await finalizeStoredBrowserCapture(
          new OnTrackApiClient(BASE_URL),
          {
            authToken: input.authToken,
            username: 'student1',
            source: input.source,
            contract: input.contract,
            expiresAt: input.expiresAt,
          },
          () => undefined,
        ).then(
          (session) => ({ session, error: undefined }),
          (error: unknown) => ({ session: undefined, error }),
        );

        if (input.contract === 'legacy-auth') {
          assert.deepEqual(server.exchanged, [input.authToken]);
          return;
        }
        // The page's live token is kept as it is; POST /auth would answer 419.
        assert.deepEqual(server.exchanged, []);
        if (definiteRejection(input.verification)) {
          assert.ok(outcome.error instanceof StoredBrowserCredentialRejectedError);
          assert.equal(await persistedToken(), null);
        } else {
          assert.equal(outcome.session?.authToken, input.authToken);
          assert.equal(await persistedToken(), input.authToken);
        }
      },
    ),
    fcConfig({
      examples: [
        // #79: a storage token read back from the page was replayed and got 419.
        [
          {
            authToken: 'storage-token',
            contract: 'access-token',
            source: 'storage',
            verification: 200,
            exchangeStatus: 419,
            expiresAt: undefined,
          },
        ],
      ],
    }),
  );
});

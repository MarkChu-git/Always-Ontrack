/**
 * BUG-019..025, BUG-038, BUG-039, BUG-054: what the auth broker reports and
 * persists around the short-lived access token and the week-long refresh
 * cookie. See test/regressions/LEDGER.md.
 */
import { test } from 'bun:test';
import assert from 'node:assert/strict';
import {
  createOnTrackAuthBroker,
  renewSessionOverHttp,
  type OnTrackAuthBrokerDependencies,
} from '../../src/lib/auth-broker.js';
import type { AuthDiagnostic } from '../../src/lib/auth-diagnostic.js';
import { agentRfc3339TimestampSchema } from '../../src/lib/agent-commands.js';
import { AUTH_REFRESH_LOCK_TIMEOUT } from '../../src/lib/session.js';
import type { RefreshCookieMaterial, SessionData } from '../../src/lib/types.js';
import { fc, fcConfig } from '../support/fc.js';

const BASE_URL = 'https://ontrack.example/api';
const NOW = Date.parse('2026-07-31T01:00:00.000Z');
const DAY = 86_400_000;

function session(overrides: Partial<SessionData> = {}): SessionData {
  return {
    baseUrl: BASE_URL,
    username: 'student1',
    authToken: 'stored-secret',
    user: { username: 'student1' },
    savedAt: '2026-07-31T00:00:00.000Z',
    expiresAt: new Date(NOW - 30 * 60_000).toISOString(),
    source: 'access-token',
    ...overrides,
  };
}

interface Calls {
  browser: number;
  exchanges: string[];
  persisted: RefreshCookieMaterial[];
  saved: SessionData[];
  diagnostics: AuthDiagnostic[];
}

function deps(
  calls: Calls,
  overrides: Partial<OnTrackAuthBrokerDependencies> = {},
  stored: SessionData | null = session(),
): OnTrackAuthBrokerDependencies {
  let current = stored;
  return {
    loadSession: async () => current,
    saveSession: async (next) => {
      current = next;
      calls.saved.push(next);
    },
    withRefreshLock: async (operation) => operation(),
    getAuthMethod: async () => ({ method: 'saml', redirect_to: 'https://identity.example/sso' }),
    captureStoredSession: async () => {
      calls.browser += 1;
      return null;
    },
    captureInteractiveSession: async () => {
      calls.browser += 1;
      throw new Error('no human here');
    },
    exchangeLegacyCredential: async (_baseUrl, captured) => {
      calls.exchanges.push(captured.authToken);
      return {
        response: {
          auth_token: 'exchanged-secret',
          auth_token_expiry: new Date(NOW + 3_600_000).toISOString(),
          user: { username: captured.username },
        },
        refreshCookie: null,
      };
    },
    readStoredRefreshCookie: () => null,
    httpRefreshAccessToken: async () => null,
    persistRefreshCookie: (cookie) => {
      calls.persisted.push(cookie);
    },
    reportDiagnostic: (diagnostic) => {
      calls.diagnostics.push(diagnostic);
    },
    now: () => new Date(NOW),
    ...overrides,
  };
}

const newCalls = (): Calls => ({
  browser: 0,
  exchanges: [],
  persisted: [],
  saved: [],
  diagnostics: [],
});

/** A username, with the reserved characters an email-style login carries. */
const username = fc.stringMatching(/^[a-z][a-z0-9._+-]{0,10}(@[a-z]{1,8}\.[a-z]{2,4})?$/);

/**
 * The same value the way OnTrack sets it. Rails URL-encodes cookie values
 * (CGI.escape), so a literal `+` in a stored value is a space and reserved
 * characters only ever arrive percent-encoded.
 */
const cookieSpelling = (name: string) => {
  const encoded = encodeURIComponent(name);
  return fc.constantFrom(
    encoded,
    encoded.toUpperCase(),
    encoded.toLowerCase(),
    ` ${encoded} `,
    ...(encoded === name ? [name] : []),
  );
};

/** How a stored refresh cookie may state its expiry, relative to now. */
const cookieExpiry = fc.oneof(
  fc.constant({ kind: 'none' as const, text: undefined as string | undefined, at: Number.NaN }),
  fc
    .constantFrom('', 'not-a-date', 'Session')
    .map((text) => ({ kind: 'none' as const, text, at: Number.NaN })),
  fc
    .record({
      offsetMs: fc.oneof(
        fc.integer({ min: -8 * DAY, max: 8 * DAY }),
        fc.constantFrom(-1000, 0, 1000),
      ),
      format: fc.constantFrom('iso', 'http', 'offset' as const),
    })
    .map(({ offsetMs, format }) => {
      // Whole seconds: an HTTP date carries no milliseconds.
      const at = NOW + Math.trunc(offsetMs / 1000) * 1000;
      const date = new Date(at);
      const text =
        format === 'iso'
          ? date.toISOString()
          : format === 'http'
            ? date.toUTCString()
            : date.toISOString().replace('Z', '+00:00');
      return { kind: 'dated' as const, text, at };
    }),
);

test('BUG-020..025 auth status and signInDueAt follow the refresh cookie, for every user spelling and expiry format', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc
        .record({
          user: username,
          otherUser: fc.boolean(),
          accessOffsetMs: fc.oneof(fc.integer({ min: -DAY, max: DAY }), fc.constantFrom(-1, 0, 1)),
          expiry: cookieExpiry,
          hasCookie: fc.boolean(),
        })
        .chain((input) =>
          cookieSpelling(input.user).map((cookieUser) => ({ ...input, cookieUser })),
        ),
      async (input) => {
        const stored = session({
          username: input.user,
          user: { username: input.user },
          expiresAt: new Date(NOW + input.accessOffsetMs).toISOString(),
        });
        const cookie: RefreshCookieMaterial | null = input.hasCookie
          ? {
              username: input.otherUser ? 'someone.else' : input.cookieUser,
              refreshToken: 'refresh-secret',
              ...(input.expiry.text !== undefined ? { expiresAt: input.expiry.text } : {}),
            }
          : null;
        const broker = createOnTrackAuthBroker(
          { baseUrl: BASE_URL },
          deps(newCalls(), { readStoredRefreshCookie: () => cookie }, stored),
        );
        const status = await broker.status();
        const dueAt = await broker.signInDueAt();

        const accessLive = input.accessOffsetMs > 0;
        const renews =
          cookie !== null &&
          !input.otherUser &&
          (input.expiry.kind === 'none' || input.expiry.at > NOW);

        assert.equal(status.status, accessLive ? 'usable' : renews ? 'renewable' : 'expired');
        assert.equal(status.expiresAt, stored.expiresAt);
        if (renews && input.expiry.kind === 'dated') {
          // BUG-022: a canonical instant whatever format the cookie used.
          assert.equal(status.renewableUntil, new Date(input.expiry.at).toISOString());
          assert.equal(agentRfc3339TimestampSchema.safeParse(status.renewableUntil).success, true);
          assert.equal(dueAt, status.renewableUntil);
        } else {
          assert.equal(status.renewableUntil, undefined);
          // BUG-025: a cookie that names no expiry leaves the next sign-in unknown.
          assert.equal(dueAt, renews ? null : stored.expiresAt);
        }
        assert.equal(JSON.stringify(status).includes('secret'), false);
      },
    ),
    fcConfig({
      examples: [
        // #77: reported "expired" ten minutes after every login.
        [
          {
            user: 'student1',
            otherUser: false,
            accessOffsetMs: -600_000,
            expiry: {
              kind: 'dated',
              text: new Date(NOW + 6 * DAY).toISOString(),
              at: NOW + 6 * DAY,
            },
            hasCookie: true,
            cookieUser: 'student1',
          },
        ],
        // #77: Rails stores 'a@b' as 'a%40b', which never matched.
        [
          {
            user: 'a@monash.edu',
            otherUser: false,
            accessOffsetMs: -1,
            expiry: { kind: 'dated', text: new Date(NOW + DAY).toISOString(), at: NOW + DAY },
            hasCookie: true,
            cookieUser: 'a%40monash.edu',
          },
        ],
        // #77: a cookie that names no expiry renews all the same.
        [
          {
            user: 'student1',
            otherUser: false,
            accessOffsetMs: -1,
            expiry: { kind: 'none', text: undefined, at: Number.NaN },
            hasCookie: true,
            cookieUser: 'student1',
          },
        ],
        // #77: the stored expiry passed through verbatim instead of RFC 3339.
        [
          {
            user: 'student1',
            otherUser: false,
            accessOffsetMs: -1,
            expiry: { kind: 'dated', text: new Date(NOW + DAY).toUTCString(), at: NOW + DAY },
            hasCookie: true,
            cookieUser: 'student1',
          },
        ],
      ],
    }),
  );
});

const refreshCookie = fc.record({
  username: fc.constant('student1'),
  refreshToken: fc.stringMatching(/^[A-Za-z0-9]{6,20}$/),
  expiresAt: fc.option(fc.constant(new Date(NOW + 7 * DAY).toISOString()), { nil: undefined }),
}) as fc.Arbitrary<RefreshCookieMaterial>;

test('BUG-038 every silent renewal persists exactly the cookie the server rotated to', async () => {
  await fc.assert(
    fc.asyncProperty(
      // Each renewal: the cookie the server hands back, or none.
      fc.array(fc.option(refreshCookie, { nil: null }), { minLength: 1, maxLength: 5 }),
      fc.boolean(),
      async (rotations, persistFails) => {
        const calls = newCalls();
        let stored: RefreshCookieMaterial = { username: 'student1', refreshToken: 'initial' };
        const spent: string[] = [];
        let clock = NOW;
        const dependencies = deps(calls, {
          now: () => new Date(clock),
          readStoredRefreshCookie: () => stored,
          httpRefreshAccessToken: async (_baseUrl, cookie) => {
            spent.push(cookie.refreshToken);
            return {
              response: {
                auth_token: `access-${spent.length}`,
                auth_token_expiry: new Date(clock + 600_000).toISOString(),
                user: { username: 'student1' },
              },
              refreshCookie: rotations[spent.length - 1] ?? null,
            };
          },
          persistRefreshCookie: (cookie) => {
            if (persistFails) throw new Error('EACCES');
            stored = cookie;
            calls.persisted.push(cookie);
          },
        });
        const broker = createOnTrackAuthBroker({ baseUrl: BASE_URL }, dependencies);
        const expected: string[] = [];
        let current = 'initial';
        for (const rotation of rotations) {
          expected.push(current);
          const result = await broker.ensure({ minTtlSeconds: 60 });
          // BUG-039: a cookie that cannot be saved never fails a usable renewal.
          assert.equal(result.status, 'ready');
          if (rotation && !persistFails) current = rotation.refreshToken;
          clock += 3_600_000;
        }
        // The next renewal always spends the newest cookie the server issued.
        assert.deepEqual(spent, expected);
        const rotated = rotations.filter((rotation) => rotation !== null);
        assert.deepEqual(calls.persisted, persistFails ? [] : rotated);
        assert.equal(calls.diagnostics.length, persistFails ? rotated.length : 0);
        assert.equal(calls.browser, 0);
      },
    ),
    fcConfig({
      examples: [
        // #69: the rotated cookie was dropped, so the session died a week after login.
        [[{ username: 'student1', refreshToken: 'rotated', expiresAt: undefined }, null], false],
      ],
    }),
  );
});

test('BUG-054/BUG-018 a browser capture keeps its observed cookie and never replays a live token', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        contract: fc.constantFrom('access-token' as const, 'legacy-auth' as const, undefined),
        hasExpiry: fc.boolean(),
        cookie: fc.option(refreshCookie, { nil: undefined }),
        interactive: fc.boolean(),
        sinkThrows: fc.boolean(),
        persistFails: fc.boolean(),
      }),
      async (input) => {
        const calls = newCalls();
        const captured = {
          username: 'student1',
          authToken: 'captured-secret',
          source: 'auth_response' as const,
          contract: input.contract,
          ...(input.hasExpiry ? { expiresAt: new Date(NOW + 3_600_000).toISOString() } : {}),
          ...(input.cookie ? { refreshCookie: input.cookie } : {}),
        };
        const broker = createOnTrackAuthBroker(
          { baseUrl: BASE_URL },
          deps(calls, {
            captureStoredSession: async () => (input.interactive ? null : captured),
            captureInteractiveSession: async () => captured,
            persistRefreshCookie: (cookie) => {
              if (input.persistFails) throw new Error('EACCES');
              calls.persisted.push(cookie);
            },
            reportDiagnostic: (diagnostic) => {
              calls.diagnostics.push(diagnostic);
              if (input.sinkThrows) throw new Error('toast renderer crashed');
            },
          }),
        );
        const result = await broker.ensure({
          minTtlSeconds: 60,
          interaction: input.interactive ? 'if_required' : 'never',
        });

        if (input.contract === 'access-token') {
          // A live token is never offered to POST /auth, expiry or not.
          assert.deepEqual(calls.exchanges, []);
          assert.equal(result.status, input.hasExpiry ? 'ready' : 'auth_required');
          if (input.hasExpiry) {
            assert.equal(calls.saved.at(-1)?.authToken, 'captured-secret');
            // BUG-054: this path never re-exchanges, so the observed cookie is all there is.
            assert.deepEqual(
              calls.persisted,
              input.cookie && !input.persistFails ? [input.cookie] : [],
            );
            assert.equal(calls.diagnostics.length, input.cookie && input.persistFails ? 1 : 0);
          } else {
            assert.deepEqual(calls.saved, []);
          }
        } else {
          assert.deepEqual(calls.exchanges, ['captured-secret']);
          assert.equal(result.status, 'ready');
          assert.equal(calls.saved.at(-1)?.authToken, 'exchanged-secret');
        }
        assert.equal(JSON.stringify(result).includes('secret'), false);
      },
    ),
    fcConfig({
      examples: [
        // #48: the access-token path saved the session and dropped the cookie.
        [
          {
            contract: 'access-token',
            hasExpiry: true,
            cookie: { username: 'student1', refreshToken: 'observed' },
            interactive: false,
            sinkThrows: false,
            persistFails: false,
          },
        ],
        // #79: the broker's silent fallback replayed the page's live token.
        [
          {
            contract: 'access-token',
            hasExpiry: false,
            cookie: undefined,
            interactive: false,
            sinkThrows: false,
            persistFails: false,
          },
        ],
      ],
    }),
  );
});

test('BUG-019 renewing the saved login over HTTP never starts a browser, whatever the server answers', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        hasCookie: fc.boolean(),
        answer: fc.constantFrom('renewed', 'declined', 'no-expiry', 'throws'),
        lock: fc.constantFrom('free', 'timeout', 'broken'),
      }),
      async (input) => {
        const calls = newCalls();
        let lockEntered = false;
        const run = renewSessionOverHttp(
          BASE_URL,
          deps(calls, {
            readStoredRefreshCookie: () =>
              input.hasCookie ? { username: 'student1', refreshToken: 'refresh-secret' } : null,
            withRefreshLock: async (operation) => {
              if (input.lock === 'timeout') {
                throw Object.assign(new Error('held'), { code: AUTH_REFRESH_LOCK_TIMEOUT });
              }
              if (input.lock === 'broken') throw new Error('EIO');
              lockEntered = true;
              try {
                return await operation();
              } finally {
                lockEntered = false;
              }
            },
            saveSession: async (next) => {
              assert.equal(lockEntered, true, 'the session is saved under the refresh lock');
              calls.saved.push(next);
            },
            httpRefreshAccessToken: async () => {
              assert.equal(lockEntered, true, 'the cookie is spent under the refresh lock');
              if (input.answer === 'throws') throw new Error('ECONNRESET');
              if (input.answer === 'declined') return null;
              return {
                response: {
                  auth_token: 'renewed-secret',
                  ...(input.answer === 'renewed'
                    ? { auth_token_expiry: new Date(NOW + 600_000).toISOString() }
                    : {}),
                  user: { username: 'student1' },
                },
                refreshCookie: null,
              } as never;
            },
          }),
        ).then(
          (value) => ({ value, error: undefined }),
          (error: unknown) => ({ value: undefined, error }),
        );
        const outcome = await run;

        assert.equal(calls.browser, 0);
        assert.deepEqual(calls.exchanges, []);
        const renewed = input.hasCookie && input.lock === 'free' && input.answer === 'renewed';
        if (input.hasCookie && input.lock === 'broken') {
          assert.ok(outcome.error instanceof Error);
        } else {
          assert.equal(outcome.error, undefined);
          assert.equal(outcome.value?.authToken ?? null, renewed ? 'renewed-secret' : null);
        }
        assert.deepEqual(
          calls.saved.map((saved) => saved.authToken),
          renewed ? ['renewed-secret'] : [],
        );
      },
    ),
    fcConfig({ examples: [[{ hasCookie: true, answer: 'renewed', lock: 'free' }]] }),
  );
});

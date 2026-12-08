/**
 * Unit matrix: the retry and renewal policy of the HTTP layer, for every JSON
 * method of the API client and every HTTP error status (400-599), with and
 * without a session-renewal hook.
 *
 * The policy, stated once and checked in every cell:
 * - only 429, 502, 503 and 504 are retried, only for reads, exactly twice;
 * - only 401 and 419 trigger a renewal, only for reads, exactly once, and the
 *   read is then replayed once with the renewed token;
 * - a write is sent exactly once whatever the answer, so it is never repeated;
 * - the failure surfaces as OnTrackHttpError with the server's status, and no
 *   message carries the session token.
 *
 * The cells collapse into a few equivalence classes per method; they are
 * enumerated anyway because the policy is a table and a table is cheap to
 * check completely.
 */
import { afterAll, afterEach, beforeAll, describe, test } from 'bun:test';
import assert from 'node:assert/strict';
import { OnTrackApiClient } from '../../src/lib/api.js';
import { classifyAuthFailure, OnTrackHttpError } from '../../src/lib/auth.js';
import type { SessionData } from '../../src/lib/types.js';

const TOKEN = 'matrix-secret-token-51ab';
const RENEWED = 'matrix-renewed-token-93cd';
const session: SessionData = {
  baseUrl: 'https://ontrack.example.test/api',
  username: 'student1',
  authToken: TOKEN,
  savedAt: '2026-03-11T00:00:00.000Z',
  user: { id: 1, username: 'student1', role: 'student' },
};

type Call = (client: OnTrackApiClient) => Promise<unknown>;
const METHODS: ReadonlyArray<
  readonly [
    name: string,
    verb: 'GET' | 'POST' | 'PUT' | 'DELETE',
    authenticated: boolean,
    call: Call,
  ]
> = [
  ['getAuthMethod', 'GET', false, (c) => c.getAuthMethod()],
  ['listTeachingPeriods', 'GET', false, (c) => c.listTeachingPeriods()],
  ['listProjects', 'GET', true, (c) => c.listProjects(session)],
  ['listProjectsForAgent', 'GET', true, (c) => c.listProjectsForAgent(session)],
  ['getProject', 'GET', true, (c) => c.getProject(session, 101)],
  ['getProjectForAgent', 'GET', true, (c) => c.getProjectForAgent(session, 101)],
  ['listUnits', 'GET', true, (c) => c.listUnits(session)],
  ['getUnit', 'GET', true, (c) => c.getUnit(session, 55)],
  ['getUnitForAgent', 'GET', true, (c) => c.getUnitForAgent(session, 55)],
  ['listInboxTasks', 'GET', true, (c) => c.listInboxTasks(session, 55)],
  ['listUnitTaskPrerequisites', 'GET', true, (c) => c.listUnitTaskPrerequisites(session, 55)],
  ['listTaskPrerequisites', 'GET', true, (c) => c.listTaskPrerequisites(session, 55, 501)],
  ['listTaskComments', 'GET', true, (c) => c.listTaskComments(session, 101, 501)],
  ['listTaskCommentsForAgent', 'GET', true, (c) => c.listTaskCommentsForAgent(session, 101, 501)],
  ['getSubmissionDetails', 'GET', true, (c) => c.getSubmissionDetails(session, 101, 501)],
  [
    'addTaskComment',
    'POST',
    true,
    (c) => c.addTaskComment(session, 101, 501, 'please look at part 2'),
  ],
  [
    'updateTaskTargetDates',
    'PUT',
    true,
    (c) => c.updateTaskTargetDates(session, 101, 501, '2026-08-01', '2026-08-14'),
  ],
  ['resetProjectTargetDates', 'PUT', true, (c) => c.resetProjectTargetDates(session, 101)],
  ['updateTaskStatus', 'PUT', true, (c) => c.updateTaskStatus(session, 101, 501, 'need_help')],
  ['updateTaskPlan', 'PUT', true, (c) => c.updateTaskPlan(session, 101, 501, 1)],
  ['signOut', 'DELETE', true, (c) => c.signOut(session)],
];

const RETRIED = new Set([429, 502, 503, 504]);
const STATUSES = Array.from({ length: 200 }, (_, index) => 400 + index);

const originalFetch = globalThis.fetch;
const originalSetTimeout = globalThis.setTimeout;
beforeAll(() => {
  // Retry backoff sleeps 250 ms and more; the policy under test is how often, not how long.
  globalThis.setTimeout = ((handler: () => void) =>
    originalSetTimeout(handler, 0)) as typeof setTimeout;
});
afterAll(() => {
  globalThis.setTimeout = originalSetTimeout;
});
afterEach(() => {
  globalThis.fetch = originalFetch;
});

interface Seen {
  method: string;
  token: string | null;
}

function serve(status: number): Seen[] {
  const seen: Seen[] = [];
  globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    seen.push({
      method: init?.method ?? 'GET',
      token: headers.get('auth-token') ?? headers.get('auth_token'),
    });
    return new Response(JSON.stringify({ error: `status ${status}` }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return seen;
}

for (const renewal of [false, true]) {
  describe(renewal ? 'with a session-renewal hook' : 'without a session-renewal hook', () => {
    for (const [name, verb, authenticated, call] of METHODS) {
      describe(name, () => {
        for (const status of STATUSES) {
          test(`${verb} answered ${status}`, async () => {
            const seen = serve(status);
            let renewals = 0;
            const client = new OnTrackApiClient(
              session.baseUrl,
              renewal
                ? {
                    refreshSession: async () => {
                      renewals += 1;
                      return { ...session, authToken: RENEWED };
                    },
                  }
                : {},
            );

            const error = await call(client).then(
              () => null,
              (reason: unknown) => reason,
            );

            assert.ok(error instanceof OnTrackHttpError, String(error));
            assert.equal(error.status, status);
            assert.equal(error.authFailure, classifyAuthFailure(status));
            assert.equal(error.message.includes(TOKEN) || error.message.includes(RENEWED), false);
            for (const request of seen) assert.equal(request.method, verb);

            const read = verb === 'GET';
            const renews = renewal && authenticated && read && (status === 401 || status === 419);
            const expected = renews ? 2 : read && RETRIED.has(status) ? 3 : 1;
            assert.equal(seen.length, expected, `${seen.length} requests`);
            assert.equal(renewals, renews ? 1 : 0, `${renewals} renewals`);
            if (renews)
              assert.deepEqual(
                seen.map((request) => request.token),
                [TOKEN, RENEWED],
              );
          });
        }
      });
    }
  });
}

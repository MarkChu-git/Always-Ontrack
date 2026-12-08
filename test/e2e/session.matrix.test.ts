/**
 * E2E matrix: every read command, in every invocation form, started from
 * every unusable saved session.
 *
 * What must hold in each cell: the caller is told to sign in (an auth_required
 * envelope with exit code 3 that names auth.ensure; exit 1 and a message otherwise), nothing is
 * printed as data, and no project data is requested with a credential that
 * cannot be valid.
 */
import { afterAll, beforeAll, describe, test } from 'bun:test';
import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import { runCli } from '../support/cli.js';
import { FORMS, startWorld, type World } from './world.js';

let world: World;
beforeAll(async () => {
  world = await startWorld('ontrack-e2e-session-');
});
afterAll(async () => {
  await world.close();
});

const good = (baseUrl: string) => ({
  baseUrl,
  username: 'fixture-student',
  authToken: 'stale-token-0c1d2e',
  savedAt: '2026-07-31T00:00:00.000Z',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 1, username: 'fixture-student', role: 'student' },
});

/** `null` content means no session file at all. */
const SESSIONS: ReadonlyArray<readonly [string, (baseUrl: string) => string | null]> = [
  ['no session file', () => null],
  ['an empty file', () => ''],
  ['truncated JSON', (baseUrl) => JSON.stringify(good(baseUrl)).slice(0, 40)],
  ['JSON null', () => 'null'],
  ['a JSON array', (baseUrl) => JSON.stringify([good(baseUrl)])],
  ['a JSON string', () => '"session"'],
  ['no auth token', (baseUrl) => JSON.stringify({ ...good(baseUrl), authToken: undefined })],
  ['an empty auth token', (baseUrl) => JSON.stringify({ ...good(baseUrl), authToken: '' })],
  ['a numeric auth token', (baseUrl) => JSON.stringify({ ...good(baseUrl), authToken: 12345 })],
  ['no username', (baseUrl) => JSON.stringify({ ...good(baseUrl), username: undefined })],
  ['no base URL', (baseUrl) => JSON.stringify({ ...good(baseUrl), baseUrl: undefined })],
  [
    'an access token that expired, with no refresh cookie',
    (baseUrl) => JSON.stringify({ ...good(baseUrl), expiresAt: '2020-01-01T00:00:00.000Z' }),
  ],
];

describe('unusable saved session', () => {
  for (const [name, content] of SESSIONS) {
    for (const form of FORMS) {
      test(`${name}: ${form.label}`, async () => {
        const text = content(world.mock.baseUrl);
        if (text === null) await rm(world.home.sessionPath, { force: true });
        else await writeFile(world.home.sessionPath, text, { mode: 0o600 });
        world.fail(null);
        const before = world.mock.requests.length;

        const result = await runCli(form.args, {
          home: world.home.home,
          xdgConfigHome: world.home.xdgConfigHome,
          timeoutMs: 20_000,
        });

        const requests = world.mock.requests.slice(before);
        assert.equal(
          (result.stdout + result.stderr).includes('stale-token-0c1d2e'),
          false,
          'the stored token leaked',
        );
        assert.doesNotMatch(
          result.stderr,
          /^\s+at .*\(.*:\d+:\d+\)$/m,
          'a stack trace reached the user',
        );
        if (form.kind === 'native' || form.kind === 'envelope') {
          const envelope = JSON.parse(result.stdout) as {
            status: string;
            error?: { code: string };
            data?: unknown;
          };
          assert.match(
            envelope.error?.code ?? '',
            /^(AUTH_REQUIRED|HUMAN_VERIFICATION_REQUIRED)$/,
            result.stdout,
          );
          assert.ok(
            (envelope as { next_actions?: { action: string }[] }).next_actions?.some(
              (next) => next.action === 'auth.ensure',
            ),
            'the envelope does not say how to sign in',
          );
          assert.equal(envelope.status, 'auth_required');
          assert.equal(envelope.data, undefined);
          assert.equal(result.exitCode, 3);
        } else {
          assert.equal(result.exitCode, 1);
          assert.equal(result.stdout, '');
          assert.match(result.stderr, /authentication|login|sign in/i);
        }
        for (const request of requests) {
          assert.doesNotMatch(
            request.url,
            /\/(projects|units)\b/,
            `${request.url} was requested without a usable session`,
          );
        }
      });
    }
  }
});

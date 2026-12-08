/**
 * E2E matrix: `task set-status` from every server-side status to every
 * student status, by either selector, in every output form, with and without
 * `--confirm`, and against every server fault.
 *
 * What must hold in each cell:
 * - without `--confirm` nothing but GET ever reaches the server;
 * - with `--confirm` at most one PUT is sent, and its body is exactly the
 *   requested trigger;
 * - a fault never causes a write to be repeated.
 */
import { afterAll, beforeAll, describe, test } from 'bun:test';
import assert from 'node:assert/strict';
import { runCli } from '../support/cli.js';
import { AUTH_TOKEN, FAULTS, startWorld, type World } from './world.js';

let world: World;
beforeAll(async () => {
  world = await startWorld('ontrack-e2e-writes-');
});
afterAll(async () => {
  await world.close();
});

/** Every task status doubtfire-api 11.1.x can hold (test/fixtures/upstream). */
const SERVER_STATUSES = [
  'not_started',
  'working_on_it',
  'need_help',
  'ready_for_feedback',
  'complete',
  'fix_and_resubmit',
  'redo',
  'discuss',
  'demonstrate',
  'feedback_exceeded',
  'time_exceeded',
  'fail',
] as const;
const STUDENT_STATUSES = [
  'working_on_it',
  'need_help',
  'not_started',
  'ready_for_feedback',
  'assess_in_portfolio',
] as const;
const SELECTORS = [
  ['by definition id', ['--task-definition-id', '501']],
  ['by abbreviation', ['--abbr', 'P1']],
] as const;
const OUTPUTS = [
  ['table', []],
  ['--json', ['--json']],
] as const;

async function setStatus(extra: readonly string[]) {
  const before = world.mock.requests.length;
  const result = await runCli(['task', 'set-status', '--project-id', '101', ...extra], {
    home: world.home.home,
    xdgConfigHome: world.home.xdgConfigHome,
    timeoutMs: 20_000,
  });
  const requests = world.mock.requests.slice(before);
  assert.equal(
    (result.stdout + result.stderr).includes(AUTH_TOKEN),
    false,
    'the session token leaked',
  );
  return { ...result, writes: requests.filter((request) => request.method !== 'GET') };
}

describe('without --confirm nothing is written', () => {
  for (const from of SERVER_STATUSES) {
    for (const to of STUDENT_STATUSES) {
      for (const [selectorName, selector] of SELECTORS) {
        for (const [outputName, output] of OUTPUTS) {
          test(`${from} -> ${to}, ${selectorName}, ${outputName}`, async () => {
            world.fail(null);
            world.setTaskStatus(from);
            const result = await setStatus([...selector, '--status', to, ...output]);
            assert.deepEqual(result.writes, []);
            if (result.exitCode === 0 && outputName === '--json') {
              const preview = JSON.parse(result.stdout) as {
                dryRun?: boolean;
                before?: { status?: string };
              };
              assert.equal(preview.dryRun, true);
              assert.equal(preview.before?.status, from);
            }
          });
        }
      }
    }
  }
});

describe('with --confirm at most one exact write is sent', () => {
  for (const from of SERVER_STATUSES) {
    for (const to of STUDENT_STATUSES) {
      test(`${from} -> ${to}`, async () => {
        world.fail(null);
        world.setTaskStatus(from);
        const result = await setStatus([
          '--task-definition-id',
          '501',
          '--status',
          to,
          '--json',
          '--confirm',
        ]);
        assert.ok(result.writes.length <= 1, `${result.writes.length} writes`);
        for (const write of result.writes) {
          assert.equal(write.method, 'PUT');
          assert.equal(write.url, '/api/projects/101/task_def_id/501');
          assert.deepEqual(JSON.parse(write.body), { trigger: to });
        }
        // A refusal is decided before the request; a sent request is reported as done.
        if (result.writes.length === 0)
          assert.notEqual(result.exitCode === 0 && /"dryRun":\s*false/.test(result.stdout), true);
      });
    }
  }
});

describe('a server fault never repeats or invents a write', () => {
  for (const fault of FAULTS) {
    for (const to of STUDENT_STATUSES) {
      for (const confirm of [false, true]) {
        test(`${fault.name}: -> ${to}${confirm ? ' --confirm' : ''}`, async () => {
          world.setTaskStatus('working_on_it');
          world.fail(
            {
              ...fault,
              reply: { ...fault.reply, headers: { 'content-type': 'application/json' } },
            },
            /task_def_id\/501$/,
          );
          const result = await setStatus([
            '--task-definition-id',
            '501',
            '--status',
            to,
            '--json',
            ...(confirm ? ['--confirm'] : []),
          ]);
          assert.ok(result.writes.length <= (confirm ? 1 : 0), `${result.writes.length} writes`);
          if (result.writes.length === 1) {
            assert.notEqual(result.exitCode, 0, 'a refused write was reported as done');
            assert.equal(result.stdout, '');
          }
          assert.doesNotMatch(result.stderr, /^\s+at .*\(.*:\d+:\d+\)$/m);
        });
      }
    }
  }
});

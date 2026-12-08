/**
 * Transport faults: what the CLI does when the connection itself fails, as
 * opposed to the server answering with an error (test/e2e covers that).
 *
 * Every Agent read is driven through every fault. The contract: a fault never
 * hangs or crashes the CLI, never leaks the session token, is reported as a
 * retryable `REMOTE_UNAVAILABLE`, and leaves nothing behind that breaks the
 * next call. A write must reach the server at most once, and a write whose
 * fate cannot be known is reported as unknown, never as done or as failed.
 */
import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, test } from 'bun:test';

import { AUTH_TOKEN, startWorld, type World } from '../e2e/world.js';
import { runCli } from '../support/cli.js';
import { startFaultProxy, type FaultProxy, type TransportFault } from '../support/fault-proxy.js';
import { seedTestSession } from '../support/temp-home.js';

let world: World;
let proxy: FaultProxy;

beforeAll(async () => {
  world = await startWorld('ontrack-chaos-');
  proxy = await startFaultProxy(world.mock.origin);
  // The saved session points at the proxy, so every request crosses it.
  await seedTestSession(world.home, {
    baseUrl: proxy.baseUrl,
    authToken: AUTH_TOKEN,
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
});

afterAll(async () => {
  await proxy.close();
  await world.close();
});

const BREAKING_FAULTS: readonly TransportFault[] = [
  { kind: 'reset_before_request' },
  { kind: 'close_without_response' },
  { kind: 'reset_after_request' },
  // Cut inside the status line, inside the headers, and inside the body.
  { kind: 'truncate_response', bytes: 5 },
  { kind: 'truncate_response', bytes: 60 },
  { kind: 'truncate_body', bytes: 1 },
];

const faultName = (fault: TransportFault): string =>
  fault.kind === 'truncate_response'
    ? `response cut after ${fault.bytes} bytes`
    : fault.kind === 'truncate_body'
      ? `body cut after ${fault.bytes} byte`
      : fault.kind === 'latency'
        ? `${fault.ms} ms latency`
        : fault.kind.replaceAll('_', ' ');

const TASK = { project_id: 101, task_definition_id: 501 };
const READS: readonly (readonly [string, object])[] = [
  ['projects.list', {}],
  ['unit.show', { project_id: 101 }],
  ['tutorials.status', { project_id: 101 }],
  ['tasks.list', { project_id: 101 }],
  ['task.show', TASK],
  ['task.prerequisites', TASK],
  ['feedback.list', TASK],
  ['plan.show', { project_id: 101 }],
  ['submission.status', TASK],
];

interface Envelope {
  status: string;
  error?: { code: string; retryable: boolean };
}

async function call(args: readonly string[]) {
  const before = world.mock.requests.length;
  const started = performance.now();
  const result = await runCli(args, {
    home: world.home.home,
    xdgConfigHome: world.home.xdgConfigHome,
    timeoutMs: 15_000,
  });
  assert.equal(
    (result.stdout + result.stderr).includes(AUTH_TOKEN),
    false,
    'the session token leaked',
  );
  return {
    ...result,
    elapsedMs: performance.now() - started,
    reached: world.mock.requests.slice(before),
  };
}

const read = (command: string, input: object) =>
  call(['agent', 'call', command, '--input-json', JSON.stringify(input)]);

describe('a read survives every transport fault', () => {
  for (const [command, input] of READS) {
    for (const fault of BREAKING_FAULTS) {
      test(`${command}: ${faultName(fault)}`, async () => {
        proxy.setFault(fault);
        const result = await read(command, input);
        const envelope = JSON.parse(result.stdout) as Envelope;
        assert.equal(envelope.status, 'error', result.stdout);
        assert.deepEqual(envelope.error, { code: 'REMOTE_UNAVAILABLE', retryable: true });
        assert.equal(result.exitCode, 7);
        assert.ok(result.elapsedMs < 5_000, `took ${Math.round(result.elapsedMs)} ms`);

        // Nothing from the failed call may poison the next one.
        proxy.setFault({ kind: 'none' });
        const recovered = await read(command, input);
        assert.equal(
          (JSON.parse(recovered.stdout) as Envelope).status,
          'success',
          recovered.stdout,
        );
        assert.equal(recovered.exitCode, 0);
      });
    }

    test(`${command}: a slow connection only makes it slow`, async () => {
      proxy.setFault({ kind: 'latency', ms: 40 });
      const result = await read(command, input);
      assert.equal((JSON.parse(result.stdout) as Envelope).status, 'success', result.stdout);
      assert.equal(result.exitCode, 0);
    });
  }
});

describe('a status write reaches the server at most once', () => {
  const STATUSES = ['working_on_it', 'need_help', 'ready_for_feedback'] as const;
  // Only the write is broken; the reads that plan it pass through.
  const ONLY_THE_WRITE = /^PUT /;

  for (const status of STATUSES) {
    for (const fault of BREAKING_FAULTS) {
      const neverArrives =
        fault.kind === 'reset_before_request' || fault.kind === 'close_without_response';

      for (const output of ['--json', 'agent-json'] as const) {
        test(`${status}, ${faultName(fault)}, ${output}`, async () => {
          world.setTaskStatus('not_started');
          proxy.setFault(fault, ONLY_THE_WRITE);
          const result = await call([
            'task',
            'set-status',
            '--project-id',
            '101',
            '--task-definition-id',
            '501',
            '--status',
            status,
            '--confirm',
            ...(output === '--json'
              ? ['--json']
              : ['--idempotency-key', `chaos-${crypto.randomUUID()}`, '--output', 'agent-json']),
          ]);

          const writes = result.reached.filter((request) => request.method !== 'GET');
          assert.equal(writes.length, neverArrives ? 0 : 1, 'writes that reached the server');

          // The CLI cannot know whether the server applied it, and must say so.
          assert.notEqual(result.exitCode, 0);
          if (output === 'agent-json') {
            const envelope = JSON.parse(result.stdout) as Envelope;
            assert.equal(envelope.status, 'action_required', result.stdout);
            assert.deepEqual(envelope.error, {
              code: 'IDEMPOTENCY_OUTCOME_UNKNOWN',
              retryable: false,
            });
          } else {
            assert.match(result.stderr, /outcome is unknown/);
          }
        });
      }
    }

    test(`${status}: a slow connection still writes exactly once`, async () => {
      world.setTaskStatus('not_started');
      proxy.setFault({ kind: 'latency', ms: 40 }, ONLY_THE_WRITE);
      const result = await call([
        'task',
        'set-status',
        '--project-id',
        '101',
        '--task-definition-id',
        '501',
        '--status',
        status,
        '--confirm',
        '--json',
      ]);
      assert.equal(result.exitCode, 0, result.stderr);
      assert.equal(result.reached.filter((request) => request.method !== 'GET').length, 1);
    });
  }
});

describe('a download cut short is a transport failure', () => {
  test('a body stream that rejects surfaces as the transport error', async () => {
    const { readBoundedResponseBody } = await import('../../src/lib/api.js');
    const { OnTrackTransportError } = await import('../../src/lib/auth.js');
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls === 1) controller.enqueue(new Uint8Array([1, 2, 3]));
        else controller.error(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }));
      },
    });
    await assert.rejects(readBoundedResponseBody(body, 1024), OnTrackTransportError);
  });

  // The proxy cases above race the reset against the headers, so on some runs
  // the fetch itself fails. This one always dies inside the JSON body.
  test('a JSON body that stops arriving is the transport error, not invalid JSON', async () => {
    const { OnTrackApiClient } = await import('../../src/lib/api.js');
    const { OnTrackTransportError } = await import('../../src/lib/auth.js');
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      let pulls = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          pulls += 1;
          if (pulls === 1) controller.enqueue(new TextEncoder().encode('[{"id":'));
          else controller.error(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }));
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    try {
      const api = new OnTrackApiClient('http://127.0.0.1:9/api');
      await assert.rejects(api.getAuthMethod(), OnTrackTransportError);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test('a body that arrives whole is returned byte for byte', async () => {
    const { readBoundedResponseBody } = await import('../../src/lib/api.js');
    const body = new Response(new Uint8Array([9, 8, 7])).body;
    assert.deepEqual([...(await readBoundedResponseBody(body, 1024))], [9, 8, 7]);
  });
});

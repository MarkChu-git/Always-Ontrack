/**
 * E2E matrix: every native Agent command, every input field, every way the
 * value can be wrong, over both input channels.
 *
 * What must hold in each cell: the command answers INVALID_ARGUMENT with exit
 * code 2 and never contacts the server — validation comes before the network.
 */
import { afterAll, beforeAll, describe, test } from 'bun:test';
import assert from 'node:assert/strict';
import { AGENT_COMMAND_SPECS, type CommandInputField } from '../../src/lib/command-spec.js';
import { runCli } from '../support/cli.js';
import { AUTH_TOKEN, startWorld, type World } from './world.js';

let world: World;
beforeAll(async () => {
  world = await startWorld('ontrack-e2e-input-');
});
afterAll(async () => {
  await world.close();
});

const NATIVE = [
  'auth.status',
  'projects.list',
  'unit.show',
  'tutorials.status',
  'tasks.list',
  'task.show',
  'task.prerequisites',
  'feedback.list',
  'feedback.watch',
  'task.resources',
  'pdf.task',
  'pdf.submission',
  'plan.show',
  'submission.status',
] as const;

const specs = NATIVE.map((path) => AGENT_COMMAND_SPECS.find((spec) => spec.path === path)!);

/** A valid value for a field, so one field can be made wrong at a time. */
function valid(name: string, field: CommandInputField): unknown {
  if (name === 'project_id') return 101;
  if (name === 'unit_id') return 55;
  if (name === 'task_definition_id') return 501;
  if (field.type === 'integer') return field.minimum ?? 1;
  if (field.type === 'boolean') return false;
  if (field.type === 'string_array') return ['P1'];
  return field.enum?.[0] ?? 'P1';
}

/** Values of the wrong type or outside the declared bounds. */
function invalid(field: CommandInputField): ReadonlyArray<readonly [string, unknown]> {
  const wrong: Array<readonly [string, unknown]> = [];
  if (field.type === 'integer') {
    wrong.push(
      ['a string', '101'],
      ['a fraction', 1.5],
      ['a boolean', true],
      ['null', null],
      ['an array', [1]],
      ['an object', {}],
    );
    if (field.minimum !== undefined) wrong.push(['below the minimum', field.minimum - 1]);
    if (field.maximum !== undefined) wrong.push(['above the maximum', field.maximum + 2]);
  } else if (field.type === 'boolean') {
    wrong.push(['a string', 'true'], ['a number', 1], ['null', null], ['an array', [true]]);
  } else if (field.type === 'string_array') {
    wrong.push(
      ['a number', 5],
      ['an array of numbers', [5]],
      ['null', null],
      ['an object', {}],
      ['a boolean', true],
    );
  } else {
    wrong.push(
      ['a number', 5],
      ['a boolean', false],
      ['null', null],
      ['an array', ['P1']],
      ['an object', {}],
    );
    if (field.enum) wrong.push(['outside the enum', 'not-a-listed-value']);
  }
  return wrong;
}

type Channel = 'flag' | 'stdin';

async function call(command: string, streaming: boolean, raw: string, channel: Channel) {
  const before = world.mock.requests.length;
  const verb = streaming ? 'stream' : 'call';
  const result = await runCli(
    channel === 'flag'
      ? ['agent', verb, command, '--input-json', raw]
      : ['agent', verb, command, '--input', '-'],
    {
      home: world.home.home,
      xdgConfigHome: world.home.xdgConfigHome,
      timeoutMs: 20_000,
      ...(channel === 'stdin' ? { stdin: raw } : {}),
    },
  );
  return { ...result, requests: world.mock.requests.length - before };
}

function assertRejected(result: Awaited<ReturnType<typeof call>>): void {
  const first = result.stdout.trim().split('\n')[0]!;
  const envelope = JSON.parse(first) as {
    status: string;
    error?: { code: string; retryable: boolean };
  };
  assert.equal(envelope.error?.code, 'INVALID_ARGUMENT', first);
  assert.equal(envelope.error?.retryable, false);
  assert.equal(result.exitCode, 2);
  assert.equal(result.requests, 0, 'the server was contacted before the input was validated');
  assert.equal((result.stdout + result.stderr).includes(AUTH_TOKEN), false);
}

for (const channel of ['flag', 'stdin'] as const) {
  describe(`input over ${channel === 'flag' ? '--input-json' : '--input -'}`, () => {
    for (const spec of specs) {
      const base: Record<string, unknown> = {};
      for (const [name, field] of Object.entries(spec.input_fields)) {
        if (field.required) base[name] = valid(name, field);
      }

      for (const [name, field] of Object.entries(spec.input_fields)) {
        for (const [what, value] of invalid(field)) {
          test(`${spec.path}: ${name} is ${what}`, async () => {
            assertRejected(
              await call(
                spec.path,
                spec.streaming,
                JSON.stringify({ ...base, [name]: value }),
                channel,
              ),
            );
          });
        }
        if (field.required) {
          test(`${spec.path}: ${name} is missing`, async () => {
            const { [name]: _omitted, ...rest } = base;
            assertRejected(await call(spec.path, spec.streaming, JSON.stringify(rest), channel));
          });
        }
      }

      test(`${spec.path}: an unknown field`, async () => {
        assertRejected(
          await call(
            spec.path,
            spec.streaming,
            JSON.stringify({ ...base, not_a_field: 1 }),
            channel,
          ),
        );
      });
      for (const [what, raw] of [
        ['an array', '[]'],
        ['a string', '"project_id=101"'],
        ['a number', '101'],
        ['null', 'null'],
        ['not JSON', '{project_id: 101}'],
        ['truncated JSON', '{"project_id": 101'],
        ['empty', ''],
      ] as const) {
        if (channel === 'flag' && raw === '') continue;
        test(`${spec.path}: the input is ${what}`, async () => {
          assertRejected(await call(spec.path, spec.streaming, raw, channel));
        });
      }
    }
  });
}

describe('the command name', () => {
  for (const name of [
    '',
    'projects',
    'projects.list.extra',
    'PROJECTS.LIST',
    'task.set_status',
    '../schema',
    'projects.list\n',
    '__proto__',
    'constructor',
  ]) {
    for (const verb of ['call', 'stream', 'describe'] as const) {
      test(`agent ${verb} ${JSON.stringify(name)} is refused without a request`, async () => {
        const before = world.mock.requests.length;
        const result = await runCli(['agent', verb, name, '--input-json', '{}'], {
          home: world.home.home,
          xdgConfigHome: world.home.xdgConfigHome,
          timeoutMs: 20_000,
        });
        const envelope = JSON.parse(result.stdout.trim().split('\n')[0]!) as {
          error?: { code: string };
        };
        assert.equal(envelope.error?.code, 'INVALID_ARGUMENT', result.stdout);
        assert.equal(result.exitCode, 2);
        assert.equal(world.mock.requests.length - before, 0);
      });
    }
  }
});

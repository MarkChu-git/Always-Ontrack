import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, test } from 'bun:test';
import { AgentProtocolError } from '../src/lib/agent-protocol.js';
import {
  assertShapeFitsOutput,
  briefCommandIndex,
  describeOutputFields,
  shapeAgentEnvelope,
  takeOutputShapeFlags,
} from '../src/lib/agent-output-shape.js';
import { PROJECT, startWorld, type World } from './e2e/world.js';
import { runCli } from './support/cli.js';

const envelope = (data: unknown, extra: Record<string, unknown> = {}) => ({
  schema_version: 'ontrack.agent/v1',
  request_id: 'req_1',
  command: 'tasks.list',
  status: 'success',
  summary: 'Command completed successfully.',
  data,
  warnings: [],
  next_actions: [],
  artifacts: [],
  ...extra,
});
const tasks = [
  { id: 1, abbreviation: 'P1', status: 'complete', due_date: null },
  { id: 2, abbreviation: 'C1', status: 'working_on_it', due_date: '2026-09-01' },
  { id: 3, abbreviation: 'D1', status: 'not_started', due_date: '2026-10-01' },
];
const listSchema = {
  type: 'object',
  properties: {
    count: { type: 'integer' },
    tasks: {
      type: 'array',
      items: { type: 'object', properties: { id: {}, abbreviation: {}, status: {}, due_date: {} } },
    },
  },
};
const invalidArgument = (pattern: RegExp) => (error: unknown) =>
  error instanceof AgentProtocolError &&
  error.code === 'INVALID_ARGUMENT' &&
  pattern.test(error.summary);

describe('shaping flags', () => {
  test('are split from the command and its input, whatever their order', () => {
    const { rest, shape } = takeOutputShapeFlags([
      'tasks.list',
      '--fields',
      'id, status',
      '--input-json',
      '{"project_id":1}',
      '--limit',
      '5',
      '--offset',
      '10',
      '--compact',
    ]);
    assert.deepEqual(rest, ['tasks.list', '--input-json', '{"project_id":1}']);
    assert.deepEqual(shape, { fields: ['id', 'status'], limit: 5, offset: 10, compact: true });
  });

  test('an input value that looks like a flag stays the input value', () => {
    const { rest, shape } = takeOutputShapeFlags(['x.y', '--input-json', '--compact']);
    assert.deepEqual(rest, ['x.y', '--input-json', '--compact']);
    assert.equal(shape.compact, false);
  });

  for (const [args, pattern] of [
    [['--fields'], /comma-separated/],
    [['--fields', 'id,,status'], /comma-separated/],
    [['--fields', 'ID'], /comma-separated/],
    [['--fields', 'id;rm'], /comma-separated/],
    [['--fields', 'id,id'], /more than once/],
    [['--limit'], /whole number/],
    [['--limit', '0'], /between 1 and 200/],
    [['--limit', '201'], /between 1 and 200/],
    [['--limit', '-1'], /whole number/],
    [['--limit', '1e3'], /whole number/],
    [['--offset', 'x'], /whole number/],
    [['--limit', '1', '--limit', '2'], /more than once/],
    [['--compact', '--compact'], /more than once/],
  ] as const) {
    test(`refuses ${args.join(' ')}`, () => {
      assert.throws(() => takeOutputShapeFlags(['tasks.list', ...args]), invalidArgument(pattern));
    });
  }
});

describe('shaping an envelope', () => {
  test('no shape returns the envelope itself', () => {
    const source = envelope({ count: 3, tasks });
    assert.equal(shapeAgentEnvelope(source, { compact: false }), source);
  });

  test('a failure passes through untouched', () => {
    const failure = { ...envelope(undefined), status: 'error', error: { code: 'NOT_FOUND' } };
    assert.equal(shapeAgentEnvelope(failure, { fields: ['id'], compact: true }), failure);
  });

  test('--fields keeps the named fields of each row, in the order asked', () => {
    const shaped = shapeAgentEnvelope(envelope({ count: 3, tasks }), {
      fields: ['status', 'id'],
      compact: false,
    });
    assert.deepEqual(shaped.data, {
      count: 3,
      tasks: [
        { status: 'complete', id: 1 },
        { status: 'working_on_it', id: 2 },
        { status: 'not_started', id: 3 },
      ],
    });
    assert.deepEqual(Object.keys((shaped.data as { tasks: object[] }).tasks[0]!), ['status', 'id']);
  });

  test('--limit and --offset window the rows and say where the next page starts', () => {
    const page = (limit?: number, offset?: number) =>
      shapeAgentEnvelope(envelope({ count: 3, tasks }), { limit, offset, compact: false }).data as {
        page: object;
        tasks: { id: number }[];
      };
    assert.deepEqual(page(2).page, { offset: 0, returned: 2, total: 3, next_offset: 2 });
    assert.deepEqual(page(2, 2).page, { offset: 2, returned: 1, total: 3 });
    assert.deepEqual(
      page(2, 2).tasks.map((task) => task.id),
      [3],
    );
    assert.deepEqual(page(5, 9).page, { offset: 3, returned: 0, total: 3 });
    assert.deepEqual(
      page(undefined, 1).tasks.map((task) => task.id),
      [2, 3],
    );
  });

  test('--compact states each column once and drops envelope members that say nothing', () => {
    const shaped = shapeAgentEnvelope(envelope({ count: 3, tasks }), {
      fields: ['abbreviation', 'due_date'],
      compact: true,
    });
    assert.deepEqual(shaped, {
      schema_version: 'ontrack.agent/v1',
      request_id: 'req_1',
      command: 'tasks.list',
      status: 'success',
      data: {
        count: 3,
        tasks: {
          columns: ['abbreviation', 'due_date'],
          rows: [
            ['P1', null],
            ['C1', '2026-09-01'],
            ['D1', '2026-10-01'],
          ],
        },
      },
    });
  });

  test('--compact keeps a warning, a next action, an artifact and a summary that says something', () => {
    const shaped = shapeAgentEnvelope(
      envelope(
        { ok: true },
        {
          summary: 'Uploaded.',
          warnings: ['late'],
          next_actions: [{ action: 'submission.status' }],
          artifacts: [{ path: 'a.pdf' }],
        },
      ),
      { compact: true },
    );
    assert.equal(shaped.summary, 'Uploaded.');
    assert.deepEqual(shaped.warnings, ['late']);
    assert.equal((shaped.next_actions as unknown[]).length, 1);
    assert.equal((shaped.artifacts as unknown[]).length, 1);
  });

  test('every value survives the compact form', () => {
    const shaped = shapeAgentEnvelope(envelope({ count: 3, tasks }), { compact: true });
    const { columns, rows } = (shaped.data as { tasks: { columns: string[]; rows: unknown[][] } })
      .tasks;
    const rebuilt = rows.map((row) =>
      Object.fromEntries(columns.map((column, index) => [column, row[index]])),
    );
    assert.deepEqual(rebuilt, tasks);
  });

  test('a record without a list takes --fields and refuses a window', () => {
    const record = envelope({ unit_code: 'FIT1', active: true, name: 'Unit' });
    assert.deepEqual(shapeAgentEnvelope(record, { fields: ['unit_code'], compact: false }).data, {
      unit_code: 'FIT1',
    });
    assert.throws(
      () => shapeAgentEnvelope(record, { limit: 1, compact: false }),
      invalidArgument(/only to commands that return a list/),
    );
    assert.throws(
      () => shapeAgentEnvelope(record, { fields: ['nope'], compact: false }),
      invalidArgument(/does not return: nope/),
    );
  });

  test('data with two lists is not guessed at', () => {
    const two = envelope({ a: [{ x: 1 }], b: [{ y: 2 }] });
    assert.throws(
      () => shapeAgentEnvelope(two, { limit: 1, compact: false }),
      invalidArgument(/return a list/),
    );
    assert.deepEqual(shapeAgentEnvelope(two, { compact: true }).data, {
      a: [{ x: 1 }],
      b: [{ y: 2 }],
    });
  });
});

describe('checking a selection before the command runs', () => {
  test('reads the row fields from the output schema', () => {
    assert.deepEqual(describeOutputFields(listSchema), {
      collection: 'tasks',
      fields: ['id', 'abbreviation', 'status', 'due_date'],
    });
    assert.deepEqual(describeOutputFields({ type: 'object', properties: { a: {}, b: {} } }), {
      fields: ['a', 'b'],
    });
    assert.equal(describeOutputFields({ anyOf: [] }), undefined);
  });

  test('an unknown field is refused with the real fields as the next action', () => {
    assert.throws(
      () =>
        assertShapeFitsOutput({ fields: ['id', 'nope'], compact: false }, 'tasks.list', listSchema),
      (error: unknown) =>
        error instanceof AgentProtocolError &&
        error.code === 'INVALID_ARGUMENT' &&
        /does not return nope/.test(error.summary) &&
        JSON.stringify(error.nextActions).includes('"abbreviation"'),
    );
    assertShapeFitsOutput(
      { fields: ['id', 'status'], limit: 2, compact: true },
      'tasks.list',
      listSchema,
    );
  });

  test('a window on a command without a list is refused', () => {
    assert.throws(
      () =>
        assertShapeFitsOutput({ limit: 1, compact: false }, 'unit.show', {
          type: 'object',
          properties: { a: {} },
        }),
      invalidArgument(/return a list/),
    );
  });

  test('a write takes --compact and refuses a selection', () => {
    assert.throws(
      () =>
        assertShapeFitsOutput(
          { fields: ['id'], compact: false },
          'task.submit',
          listSchema,
          'write',
        ),
      invalidArgument(/apply to read commands/),
    );
    assertShapeFitsOutput({ compact: true }, 'task.submit', listSchema, 'write');
  });
});

test('the command index names inputs, alternatives and row fields without any schema', () => {
  const index = briefCommandIndex([
    {
      path: 'tasks.list',
      description: 'List tasks.',
      policy: { risk: 'read', confirmation: 'none', streaming: false, interaction: 'never' },
      input_schema: {
        type: 'object',
        properties: { project_id: {}, status: {} },
        required: ['project_id'],
      },
      output_schema: listSchema,
    },
    {
      path: 'task.submit',
      description: 'Submit.',
      policy: {
        risk: 'write',
        confirmation: 'required',
        streaming: true,
        interaction: 'if_required',
      },
      input_schema: {
        anyOf: [
          { required: ['project_id', 'task_definition_id'] },
          { required: ['project_id', 'abbreviation'] },
        ],
      },
      output_schema: { type: 'object', properties: { ok: {} } },
    },
  ]) as { commands: Record<string, unknown>[] };
  assert.deepEqual(index.commands[0], {
    path: 'tasks.list',
    description: 'List tasks.',
    risk: 'read',
    required: ['project_id'],
    optional: ['status'],
    rows: 'tasks',
    fields: ['id', 'abbreviation', 'status', 'due_date'],
  });
  assert.deepEqual(index.commands[1], {
    path: 'task.submit',
    description: 'Submit.',
    risk: 'write',
    required_one_of: [
      ['project_id', 'task_definition_id'],
      ['project_id', 'abbreviation'],
    ],
    confirmation: 'required',
    streaming: true,
    interaction: 'if_required',
  });
});

describe('through the CLI', () => {
  let world: World;
  const call = async (...args: string[]) => {
    const result = await runCli(['agent', ...args], {
      home: world.home.home,
      xdgConfigHome: world.home.xdgConfigHome,
    });
    return { ...result, envelope: JSON.parse(result.stdout) as Record<string, any> };
  };
  const input = ['--input-json', JSON.stringify({ project_id: PROJECT.id })];
  beforeAll(async () => {
    world = await startWorld('ontrack-shape-');
  });
  afterAll(async () => {
    await world.close();
  });

  test('agent list is an index; --full has the schemas; describe has one', async () => {
    const index = await call('list');
    const full = await call('list', '--full');
    assert.equal(index.exitCode, 0);
    assert.equal(index.stdout.includes('input_schema'), false);
    assert.equal(full.envelope.data.commands.length, index.envelope.data.commands.length);
    assert.ok(full.envelope.data.commands.every((command: object) => 'input_schema' in command));
    // Every path in the index can be described, and what the index says a
    // command needs is what its schema requires.
    for (const command of index.envelope.data.commands as Record<string, any>[]) {
      const described = (await call('describe', command.path)).envelope.data;
      assert.deepEqual(command.required ?? [], described.input_schema.required ?? [], command.path);
    }
    assert.equal((await call('list', '--verbose')).envelope.error.code, 'INVALID_ARGUMENT');
  });

  test('a shaped call returns only what was asked for', async () => {
    const shaped = await call(
      'call',
      'tasks.list',
      ...input,
      '--fields',
      'abbreviation,status',
      '--limit',
      '1',
      '--compact',
    );
    assert.equal(shaped.exitCode, 0);
    assert.deepEqual(shaped.envelope.data, {
      count: 2,
      page: { offset: 0, returned: 1, total: 2, next_offset: 1 },
      tasks: { columns: ['abbreviation', 'status'], rows: [['P1', 'complete']] },
    });
    assert.equal('warnings' in shaped.envelope, false);
  });

  test('a wrong field is refused before OnTrack is asked anything', async () => {
    const before = world.mock.requests.length;
    const refused = await call('call', 'tasks.list', ...input, '--fields', 'grade_secret');
    assert.equal(refused.exitCode, 2);
    assert.equal(refused.envelope.error.code, 'INVALID_ARGUMENT');
    assert.ok(refused.envelope.next_actions[0].arguments.fields.includes('abbreviation'));
    assert.equal(world.mock.requests.length, before);
  });

  test('an unshaped call is byte-for-byte the v1 envelope', async () => {
    const plain = await call('call', 'tasks.list', ...input);
    assert.deepEqual(Object.keys(plain.envelope), [
      'schema_version',
      'request_id',
      'command',
      'status',
      'summary',
      'data',
      'warnings',
      'next_actions',
      'artifacts',
    ]);
    assert.ok(Array.isArray(plain.envelope.data.tasks));
  });

  test('--output agent-json prints one line, for a result and for a refusal', async () => {
    for (const args of [['projects'], ['tasks']]) {
      const result = await runCli([...args, '--output', 'agent-json'], {
        home: world.home.home,
        xdgConfigHome: world.home.xdgConfigHome,
      });
      assert.equal(result.stdout.trimEnd().includes('\n'), false, args.join(' '));
      assert.equal(JSON.parse(result.stdout).schema_version, 'ontrack.agent/v1');
    }
  });
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'bun:test';

import { compareContracts, type CommandManifest } from '../scripts/ci/check-agent-contract.js';

function command(overrides: Partial<CommandManifest> = {}): CommandManifest {
  return {
    path: 'tasks.list',
    description: 'List tasks.',
    policy: { risk: 'read', confirmation: 'none' },
    input_schema: {
      type: 'object',
      properties: { project_id: { type: 'integer' }, status: { type: 'string', enum: ['a', 'b'] } },
      required: ['project_id'],
      additionalProperties: false,
    },
    output_schema: {
      type: 'object',
      properties: {
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              state: { type: 'string', enum: ['open', 'done'] },
            },
            required: ['id', 'state'],
          },
        },
      },
      required: ['tasks'],
    },
    ...overrides,
  };
}

/** A copy of the base command with one edit applied to its schemas. */
function edited(edit: (draft: any) => void): CommandManifest {
  const draft = structuredClone(command()) as any;
  edit(draft);
  return draft as CommandManifest;
}

const summary = (current: CommandManifest[], recorded: CommandManifest[] = [command()]) =>
  compareContracts(recorded, current).map(
    (change) => `${change.breaking ? 'BREAKING' : 'ok'} ${change.where}: ${change.what}`,
  );

test('an unchanged command surface reports nothing', () => {
  assert.deepEqual(summary([command()]), []);
});

test('removing a command breaks callers; adding one does not', () => {
  assert.deepEqual(summary([]), ['BREAKING tasks.list: command removed']);
  assert.deepEqual(summary([command(), command({ path: 'units.list' })]), [
    'ok units.list: command added',
  ]);
});

test('a description change is compatible and a policy change is breaking', () => {
  assert.deepEqual(summary([command({ description: 'List every task.' })]), [
    'ok tasks.list: description changed',
  ]);
  assert.deepEqual(summary([command({ policy: { risk: 'write', confirmation: 'none' } })]), [
    'BREAKING tasks.list policy.risk: "read" -> "write"',
  ]);
  assert.deepEqual(
    summary([command({ policy: { risk: 'read', confirmation: 'none', streaming: true } })]),
    ['BREAKING tasks.list policy.streaming: undefined -> true'],
  );
});

test('inputs: a new optional field is compatible, a new or newly required one is breaking', () => {
  assert.deepEqual(
    summary([edited((draft) => (draft.input_schema.properties.limit = { type: 'integer' }))]),
    ['ok tasks.list input.limit: field added'],
  );
  assert.deepEqual(
    summary([
      edited((draft) => {
        draft.input_schema.properties.unit_id = { type: 'integer' };
        draft.input_schema.required.push('unit_id');
      }),
    ]),
    ['BREAKING tasks.list input.unit_id: required field added'],
  );
  assert.deepEqual(summary([edited((draft) => draft.input_schema.required.push('status'))]), [
    'BREAKING tasks.list input.status: now required',
  ]);
  assert.deepEqual(summary([edited((draft) => (draft.input_schema.required = []))]), [
    'ok tasks.list input.project_id: no longer required',
  ]);
});

test('inputs: removing a field or an accepted value is breaking, accepting more is compatible', () => {
  assert.deepEqual(summary([edited((draft) => delete draft.input_schema.properties.status)]), [
    'BREAKING tasks.list input.status: field removed',
  ]);
  assert.deepEqual(
    summary([edited((draft) => (draft.input_schema.properties.status.enum = ['a']))]),
    ['BREAKING tasks.list input.status: enum values removed: "b"'],
  );
  assert.deepEqual(
    summary([edited((draft) => draft.input_schema.properties.status.enum.push('c'))]),
    ['ok tasks.list input.status: enum values added: "c"'],
  );
});

test('outputs: removing a row field or adding a value a caller has never seen is breaking', () => {
  const rows = (draft: any) => draft.output_schema.properties.tasks.items;
  assert.deepEqual(summary([edited((draft) => delete rows(draft).properties.state)]), [
    'BREAKING tasks.list output.tasks[].state: field removed',
  ]);
  assert.deepEqual(summary([edited((draft) => rows(draft).properties.state.enum.push('late'))]), [
    'BREAKING tasks.list output.tasks[].state: enum values added: "late"',
  ]);
  assert.deepEqual(
    summary([edited((draft) => (rows(draft).properties.due = { type: 'string' }))]),
    ['ok tasks.list output.tasks[].due: field added'],
  );
  assert.deepEqual(summary([edited((draft) => (rows(draft).required = ['id']))]), [
    'BREAKING tasks.list output.tasks[].state: no longer required',
  ]);
});

test('an enum that appears or disappears, and a non-string member, are compared', () => {
  const rows = (draft: any) => draft.output_schema.properties.tasks.items;
  assert.deepEqual(
    summary([edited((draft) => (draft.input_schema.properties.project_id.enum = [1, 2]))]),
    ['BREAKING tasks.list input.project_id: enum constraint added'],
  );
  assert.deepEqual(summary([edited((draft) => delete draft.input_schema.properties.status.enum)]), [
    'ok tasks.list input.status: enum constraint removed',
  ]);
  assert.deepEqual(summary([edited((draft) => delete rows(draft).properties.state.enum)]), [
    'BREAKING tasks.list output.tasks[].state: enum constraint removed',
  ]);
  const numeric = edited((draft) => (rows(draft).properties.id.enum = [1, 2]));
  const wider = edited((draft) => (rows(draft).properties.id.enum = [1, 2, 3]));
  assert.deepEqual(summary([wider], [numeric]), [
    'BREAKING tasks.list output.tasks[].id: enum values added: 3',
  ]);
});

test('a type change, or a change to any other keyword, is breaking', () => {
  assert.deepEqual(
    summary([edited((draft) => (draft.input_schema.properties.project_id.type = 'string'))]),
    ['BREAKING tasks.list input.project_id: type "integer" -> "string"'],
  );
  assert.deepEqual(
    summary([edited((draft) => (draft.input_schema.properties.project_id.minimum = 1))]),
    ['BREAKING tasks.list input.project_id: minimum changed'],
  );
  assert.deepEqual(summary([edited((draft) => (draft.input_schema.additionalProperties = true))]), [
    'BREAKING tasks.list input: additionalProperties changed',
  ]);
});

test('the record lists every command by a unique path with both schemas', () => {
  const recorded = JSON.parse(
    readFileSync(join(import.meta.dir, '../contracts/agent-commands.json'), 'utf8'),
  ) as CommandManifest[];
  assert.ok(recorded.length >= 10);
  assert.equal(new Set(recorded.map((entry) => entry.path)).size, recorded.length);
  for (const entry of recorded) {
    // A schema may be a union (`anyOf`) with no type of its own.
    assert.equal(typeof entry.input_schema, 'object', entry.path);
    assert.equal(typeof entry.output_schema, 'object', entry.path);
  }
  assert.deepEqual(compareContracts(recorded, recorded), []);
});

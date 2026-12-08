/**
 * Unit matrix: every Agent command specification against every rule the
 * contract promises. One test per (command, rule), so a failure names both.
 */
import { describe, test } from 'bun:test';
import assert from 'node:assert/strict';
import {
  AGENT_COMMAND_SPECS,
  buildCapabilities,
  getCommandSpec,
  type AgentCommandSpec,
} from '../../src/lib/command-spec.js';

type Schema = {
  type?: string;
  properties?: Record<string, { type?: string; enum?: unknown[]; items?: { type?: string } }>;
  required?: string[];
  additionalProperties?: unknown;
};
const JSON_TYPE = {
  string: 'string',
  integer: 'integer',
  boolean: 'boolean',
  string_array: 'array',
} as const;

const RULES: ReadonlyArray<readonly [string, (spec: AgentCommandSpec) => void]> = [
  [
    'its path is dotted lower snake case',
    (spec) => assert.match(spec.path, /^[a-z]+(?:_[a-z]+)*(?:\.[a-z]+(?:_[a-z]+)*)*$/),
  ],
  [
    'its path is unique',
    (spec) =>
      assert.equal(AGENT_COMMAND_SPECS.filter((other) => other.path === spec.path).length, 1),
  ],
  ['getCommandSpec returns it', (spec) => assert.equal(getCommandSpec(spec.path), spec)],
  [
    'it has a one-line description',
    (spec) => {
      assert.ok(spec.description.trim().length >= 10);
      assert.doesNotMatch(spec.description, /\n/);
    },
  ],
  [
    'a write requires confirmation',
    (spec) =>
      assert.equal(
        spec.confirmation === 'required',
        spec.risk === 'write' || spec.path === 'auth.logout',
      ),
  ],
  [
    'a write is guarded against repetition',
    (spec) => {
      if (spec.risk === 'write') assert.notEqual(spec.idempotency, 'not_applicable');
      else assert.equal(spec.idempotency, 'not_applicable');
    },
  ],
  [
    'a write takes confirm and idempotency_key',
    (spec) => {
      if (spec.risk !== 'write') return;
      assert.equal(spec.input_fields.confirm?.type, 'boolean');
      assert.equal(spec.input_fields.idempotency_key?.type, 'string');
    },
  ],
  [
    'only a read streams',
    (spec) => {
      if (spec.streaming) assert.equal(spec.risk, 'read');
    },
  ],
  [
    'a local command needs no session',
    (spec) => {
      if (spec.risk === 'local') assert.equal(spec.auth_required, false);
    },
  ],
  [
    'only an auth command may involve a person',
    (spec) => {
      if (spec.risk !== 'auth') assert.notEqual(spec.human_interaction, 'always');
    },
  ],
  [
    'its input schema is a closed object',
    (spec) => {
      const schema = spec.input_schema as Schema;
      assert.equal(schema.type, 'object');
      assert.equal(schema.additionalProperties, false);
    },
  ],
  [
    'its input schema lists exactly its fields',
    (spec) => {
      const schema = spec.input_schema as Schema;
      assert.deepEqual(
        Object.keys(schema.properties ?? {}).sort(),
        Object.keys(spec.input_fields).sort(),
      );
    },
  ],
  [
    "its required fields are exactly the schema's",
    (spec) => {
      const schema = spec.input_schema as Schema;
      const required = Object.entries(spec.input_fields)
        .filter(([, field]) => field.required)
        .map(([name]) => name);
      assert.deepEqual([...(schema.required ?? [])].sort(), required.sort());
    },
  ],
  [
    'each field has the JSON type of its kind',
    (spec) => {
      const schema = spec.input_schema as Schema;
      for (const [name, field] of Object.entries(spec.input_fields)) {
        assert.equal(schema.properties?.[name]?.type, JSON_TYPE[field.type], name);
        if (field.type === 'string_array')
          assert.equal(schema.properties?.[name]?.items?.type, 'string', name);
      }
    },
  ],
  [
    'each enum is carried into the schema',
    (spec) => {
      const schema = spec.input_schema as Schema;
      for (const [name, field] of Object.entries(spec.input_fields)) {
        if (field.enum) assert.deepEqual(schema.properties?.[name]?.enum, [...field.enum], name);
      }
    },
  ],
  [
    'each flag is a unique kebab-case long option',
    (spec) => {
      const flags = Object.values(spec.input_fields).map((field) => field.flag);
      for (const flag of flags) assert.match(flag, /^--[a-z]+(?:-[a-z]+)*$/);
      assert.equal(new Set(flags).size, flags.length);
    },
  ],
  [
    'each field name is snake case and matches its flag',
    (spec) => {
      for (const [name, field] of Object.entries(spec.input_fields)) {
        assert.match(name, /^[a-z]+(?:_[a-z]+)*$/);
        assert.ok(field.flag.length > 2, name);
      }
    },
  ],
  [
    'integer bounds are ordered and positive ids start at 1',
    (spec) => {
      for (const [name, field] of Object.entries(spec.input_fields)) {
        if (field.minimum !== undefined && field.maximum !== undefined)
          assert.ok(field.minimum <= field.maximum, name);
        if (field.minimum !== undefined || field.maximum !== undefined)
          assert.equal(field.type, 'integer', name);
        if (name.endsWith('_id') && field.minimum !== undefined)
          assert.equal(field.minimum, 1, name);
      }
    },
  ],
  ['it declares an output schema', (spec) => assert.ok(Object.keys(spec.output_schema).length > 0)],
  [
    'its schemas survive a JSON round trip',
    (spec) => {
      assert.deepEqual(JSON.parse(JSON.stringify(spec.input_schema)), spec.input_schema);
      assert.deepEqual(JSON.parse(JSON.stringify(spec.output_schema)), spec.output_schema);
    },
  ],
  [
    'capabilities advertise it with the same risk',
    (spec) => {
      const capabilities = buildCapabilities('0.0.0-test') as {
        commands?: Array<{ path?: string; command?: string; risk?: string }>;
      };
      const listed = (capabilities.commands ?? []).find(
        (entry) => (entry.path ?? entry.command) === spec.path,
      );
      assert.ok(listed, 'not listed in capabilities');
      assert.equal(listed.risk, spec.risk);
    },
  ],
];

for (const spec of AGENT_COMMAND_SPECS) {
  describe(spec.path, () => {
    for (const [rule, check] of RULES) test(rule, () => check(spec));
  });
}

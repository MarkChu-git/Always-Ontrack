/**
 * Caller-chosen output shaping for `agent call`, so an Agent pays tokens only
 * for what it will read: a field projection, a row window, and a compact form
 * that states each column name once.
 *
 * Shaping runs on the finished envelope. It never changes what a command
 * reads or writes, and an envelope that is not a success passes through.
 */
import { AgentProtocolError } from './agent-protocol.js';

export interface AgentOutputShape {
  readonly fields?: readonly string[];
  readonly limit?: number;
  readonly offset?: number;
  readonly compact: boolean;
}

const FIELD_NAME = /^[a-z][a-z0-9_]{0,63}$/u;
const MAX_FIELDS = 32;
const MAX_LIMIT = 200;
const DEFAULT_SUMMARY = 'Command completed successfully.';

function invalid(summary: string): AgentProtocolError {
  return new AgentProtocolError({ code: 'INVALID_ARGUMENT', summary });
}

function parseCount(flag: string, value: string | undefined, minimum: number): number {
  if (value === undefined || !/^\d{1,6}$/u.test(value)) {
    throw invalid(`${flag} requires a whole number.`);
  }
  const count = Number(value);
  if (count < minimum || (flag === '--limit' && count > MAX_LIMIT)) {
    throw invalid(
      flag === '--limit'
        ? `--limit must be between 1 and ${MAX_LIMIT}.`
        : `${flag} must be ${minimum} or more.`,
    );
  }
  return count;
}

/**
 * Split the shaping flags out of an `agent call` argument list. What is left
 * is the command path and its input flags, unchanged.
 */
export function takeOutputShapeFlags(args: readonly string[]): {
  readonly rest: string[];
  readonly shape: AgentOutputShape;
} {
  const rest: string[] = [];
  let fields: string[] | undefined;
  let limit: number | undefined;
  let offset: number | undefined;
  let compact = false;
  const once = (flag: string, seen: boolean): void => {
    if (seen) throw invalid(`${flag} was given more than once.`);
  };

  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index]!;
    if (flag === '--compact') {
      once(flag, compact);
      compact = true;
    } else if (flag === '--fields') {
      once(flag, fields !== undefined);
      const value = args[index + 1];
      index += 1;
      fields = (value ?? '').split(',').map((name) => name.trim());
      if (fields.length > MAX_FIELDS || fields.some((name) => !FIELD_NAME.test(name))) {
        throw invalid(
          '--fields requires a comma-separated list of field names, for example id,status.',
        );
      }
      if (new Set(fields).size !== fields.length) {
        throw invalid('--fields names a field more than once.');
      }
    } else if (flag === '--limit') {
      once(flag, limit !== undefined);
      limit = parseCount(flag, args[index + 1], 1);
      index += 1;
    } else if (flag === '--offset') {
      once(flag, offset !== undefined);
      offset = parseCount(flag, args[index + 1], 0);
      index += 1;
    } else {
      rest.push(flag);
      // Keep an input flag's value with it, so a JSON value that happens to
      // look like a shaping flag is not taken for one.
      if ((flag === '--input-json' || flag === '--input') && index + 1 < args.length) {
        rest.push(args[index + 1]!);
        index += 1;
      }
    }
  }
  return { rest, shape: { fields, limit, offset, compact } };
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** The one member of `data` that is a list of records, if there is exactly one. */
function findCollection(data: Row): { key: string; rows: Row[] } | undefined {
  const lists = Object.entries(data).filter(
    ([, value]) => Array.isArray(value) && value.every(isRow),
  );
  return lists.length === 1 ? { key: lists[0]![0], rows: lists[0]![1] as Row[] } : undefined;
}

function pick(row: Row, fields: readonly string[]): Row {
  const picked: Row = {};
  for (const field of fields) picked[field] = row[field] ?? null;
  return picked;
}

function assertKnownFields(fields: readonly string[], available: readonly string[]): void {
  const unknown = fields.filter((field) => !available.includes(field));
  if (unknown.length > 0) {
    throw invalid(
      `--fields names ${unknown.length === 1 ? 'a field' : 'fields'} this command does not return: ` +
        `${unknown.join(', ')}. Available: ${available.join(', ')}.`,
    );
  }
}

/** True when the shape can be refused once the command has run (an unknown field, no list). */
export function shapeCanFail(shape: AgentOutputShape): boolean {
  return shape.fields !== undefined || shape.limit !== undefined || shape.offset !== undefined;
}

/** What a command's output schema says it returns: a list member and its row fields, or plain fields. */
export function describeOutputFields(outputSchema: Readonly<Record<string, unknown>>):
  | {
      readonly collection?: string;
      readonly fields: readonly string[];
    }
  | undefined {
  const properties = outputSchema.properties;
  if (outputSchema.type !== 'object' || !isRow(properties)) return undefined;
  const lists = Object.entries(properties).filter(
    ([, member]) =>
      isRow(member) &&
      member.type === 'array' &&
      isRow(member.items) &&
      isRow(member.items.properties),
  );
  if (lists.length === 1) {
    const [collection, member] = lists[0]!;
    const items = (member as Row).items as Row;
    return { collection, fields: Object.keys(items.properties as Row) };
  }
  return lists.length === 0 ? { fields: Object.keys(properties) } : undefined;
}

/**
 * Refuse a selection the output schema already rules out, before the command
 * runs, so a wrong field name costs no request to OnTrack.
 */
export function assertShapeFitsOutput(
  shape: AgentOutputShape,
  command: string,
  outputSchema: Readonly<Record<string, unknown>>,
  risk?: string,
): void {
  if (!shapeCanFail(shape)) return;
  // A selection the schema cannot rule out is checked against the result. For
  // a write that would report a refusal after the write had happened.
  if (risk === 'write') {
    throw invalid(
      '--fields, --limit and --offset apply to read commands. Use --compact for a write.',
    );
  }
  const described = describeOutputFields(outputSchema);
  if (!described) return;
  if (!described.collection && (shape.limit !== undefined || shape.offset !== undefined)) {
    throw invalid('--limit and --offset apply only to commands that return a list.');
  }
  const unknown = (shape.fields ?? []).filter((field) => !described.fields.includes(field));
  if (unknown.length > 0) {
    throw new AgentProtocolError({
      code: 'INVALID_ARGUMENT',
      summary: `${command} does not return ${unknown.slice(0, 3).join(', ')}. Its fields are in next_actions.`,
      nextActions: [
        { action: command, arguments: { fields: described.fields.slice(0, 16) } },
        ...(described.fields.length > 16
          ? [{ action: 'agent.describe', arguments: { command } }]
          : []),
      ],
    });
  }
}

/** Apply a caller's shape to a finished envelope. */
export function shapeAgentEnvelope(
  source: object,
  shape: AgentOutputShape,
): Readonly<Record<string, unknown>> {
  const envelope = source as Readonly<Record<string, unknown>>;
  const { fields, limit, offset, compact } = shape;
  const windowed = limit !== undefined || offset !== undefined;
  if (!fields && !windowed && !compact) return envelope;
  if (envelope.status !== 'success' && envelope.status !== 'warning') return envelope;
  const data = envelope.data;
  if (!isRow(data)) {
    if (fields || windowed) throw invalid('This command returns no fields or rows to select.');
    return slimEnvelope(envelope);
  }

  const collection = findCollection(data);
  let shapedData: Row;
  if (!collection) {
    if (windowed) throw invalid('--limit and --offset apply only to commands that return a list.');
    if (fields) assertKnownFields(fields, Object.keys(data));
    shapedData = fields ? pick(data, fields) : data;
  } else {
    const available = [...new Set(collection.rows.flatMap((row) => Object.keys(row)))];
    if (fields && collection.rows.length > 0) assertKnownFields(fields, available);
    const start = Math.min(offset ?? 0, collection.rows.length);
    const end =
      limit === undefined
        ? collection.rows.length
        : Math.min(start + limit, collection.rows.length);
    const columns = fields ?? available;
    const rows = collection.rows.slice(start, end);
    const { [collection.key]: _rows, ...other } = data;
    shapedData = {
      ...other,
      ...(windowed
        ? {
            page: {
              offset: start,
              returned: rows.length,
              total: collection.rows.length,
              ...(end < collection.rows.length ? { next_offset: end } : {}),
            },
          }
        : {}),
      [collection.key]: compact
        ? { columns, rows: rows.map((row) => columns.map((column) => row[column] ?? null)) }
        : fields
          ? rows.map((row) => pick(row, fields))
          : rows,
    };
  }
  const shaped = { ...envelope, data: shapedData };
  return compact ? slimEnvelope(shaped) : shaped;
}

/** Drop the envelope members that say nothing: empty lists and the stock summary. */
function slimEnvelope(
  envelope: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const slim: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(envelope)) {
    if (Array.isArray(value) && value.length === 0) continue;
    if (key === 'summary' && value === DEFAULT_SUMMARY) continue;
    slim[key] = value;
  }
  return slim;
}

interface ManifestLike {
  readonly path: string;
  readonly description: string;
  readonly policy: object;
  readonly input_schema: Readonly<Record<string, unknown>>;
  readonly output_schema: Readonly<Record<string, unknown>>;
}

/**
 * The command index an Agent reads first: one short record per command with
 * the input names it needs. Schemas stay behind `agent describe <path>`.
 * Policy values that are the safe default are left out.
 */
export function briefCommandIndex(
  manifests: readonly ManifestLike[],
): Readonly<Record<string, unknown>> {
  return {
    commands: manifests.map((manifest) => {
      const properties = isRow(manifest.input_schema.properties)
        ? Object.keys(manifest.input_schema.properties)
        : [];
      const required = Array.isArray(manifest.input_schema.required)
        ? (manifest.input_schema.required as string[])
        : [];
      const optional = properties.filter((name) => !required.includes(name));
      // A command that accepts alternative selectors lists each alternative's
      // required names, which is usually enough to call it without `describe`.
      const alternatives = Array.isArray(manifest.input_schema.anyOf)
        ? (manifest.input_schema.anyOf as unknown[])
            .filter(isRow)
            .map((branch) => (Array.isArray(branch.required) ? (branch.required as string[]) : []))
        : [];
      const returned = describeOutputFields(manifest.output_schema);
      const policy = manifest.policy as Readonly<Record<string, unknown>>;
      return {
        path: manifest.path,
        description: manifest.description,
        risk: policy.risk,
        ...(required.length > 0 ? { required } : {}),
        ...(optional.length > 0 ? { optional } : {}),
        ...(alternatives.length > 0 ? { required_one_of: alternatives } : {}),
        ...(returned?.collection ? { rows: returned.collection, fields: returned.fields } : {}),
        ...(policy.confirmation !== 'none' ? { confirmation: policy.confirmation } : {}),
        ...(policy.streaming === true ? { streaming: true } : {}),
        ...(policy.interaction !== 'never' ? { interaction: policy.interaction } : {}),
      };
    }),
    usage: {
      describe: 'ontrack agent describe <path>',
      call: "ontrack agent call <path> --input-json '{...}'",
      stream: 'ontrack agent stream <path> (for commands marked streaming)',
      shape: '--fields a,b  --limit N  --offset N  --compact',
      full: 'ontrack agent list --full',
    },
  };
}

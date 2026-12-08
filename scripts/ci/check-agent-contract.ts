/**
 * The Agent command surface is an API other programs are written against.
 * `contracts/agent-commands.json` records it, and this check compares the
 * commands the CLI offers now with that record:
 *
 *   bun scripts/ci/check-agent-contract.ts                      fail on any difference
 *   bun scripts/ci/check-agent-contract.ts --accept             record a compatible change
 *   bun scripts/ci/check-agent-contract.ts --accept --breaking  record a breaking change
 *
 * A change is breaking when a caller written against the record can stop
 * working: a command or field it used is gone, an input it never sent is now
 * required, a type changed, or a command's policy changed. Recording one
 * takes an explicit flag, so it shows up in review as a decision.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface ContractChange {
  readonly breaking: boolean;
  readonly where: string;
  readonly what: string;
}

type Json = Readonly<Record<string, unknown>>;

export interface CommandManifest {
  readonly path: string;
  readonly description: string;
  readonly policy: Json;
  readonly input_schema: Json;
  readonly output_schema: Json;
}

const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function list(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** Enum members as JSON text, so numbers, booleans and null are compared too. */
function members(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => JSON.stringify(item)) : [];
}

/** Keywords that say which values are valid, apart from the ones compared structurally. */
const STRUCTURAL = new Set([
  'properties',
  'required',
  'items',
  'enum',
  'type',
  '$schema',
  'description',
]);

function compareSchema(
  where: string,
  before: unknown,
  after: unknown,
  direction: 'input' | 'output',
  changes: ContractChange[],
): void {
  if (!isObject(before) || !isObject(after)) {
    if (!same(before, after)) changes.push({ breaking: true, where, what: 'schema replaced' });
    return;
  }
  if (!same(before.type, after.type)) {
    changes.push({
      breaking: true,
      where,
      what: `type ${JSON.stringify(before.type)} -> ${JSON.stringify(after.type)}`,
    });
  }

  // A caller may send any recorded input value and must handle any output value.
  // No enum at all means every value: gaining one narrows, losing one widens.
  const hadEnum = Array.isArray(before.enum);
  const hasEnum = Array.isArray(after.enum);
  if (hadEnum !== hasEnum) {
    changes.push({
      breaking: direction === (hasEnum ? 'input' : 'output'),
      where,
      what: hasEnum ? 'enum constraint added' : 'enum constraint removed',
    });
  } else if (hadEnum) {
    const beforeEnum = members(before.enum);
    const afterEnum = members(after.enum);
    const removed = beforeEnum.filter((value) => !afterEnum.includes(value));
    const added = afterEnum.filter((value) => !beforeEnum.includes(value));
    if (removed.length > 0) {
      changes.push({
        breaking: direction === 'input',
        where,
        what: `enum values removed: ${removed.join(', ')}`,
      });
    }
    if (added.length > 0) {
      changes.push({
        breaking: direction === 'output',
        where,
        what: `enum values added: ${added.join(', ')}`,
      });
    }
  }

  const beforeProperties = isObject(before.properties) ? before.properties : {};
  const afterProperties = isObject(after.properties) ? after.properties : {};
  const beforeRequired = list(before.required);
  const afterRequired = list(after.required);
  for (const name of Object.keys(beforeProperties)) {
    if (!(name in afterProperties)) {
      changes.push({ breaking: true, where: `${where}.${name}`, what: 'field removed' });
      continue;
    }
    compareSchema(
      `${where}.${name}`,
      beforeProperties[name],
      afterProperties[name],
      direction,
      changes,
    );
  }
  for (const name of Object.keys(afterProperties)) {
    if (name in beforeProperties) continue;
    const required = afterRequired.includes(name);
    changes.push({
      breaking: direction === 'input' && required,
      where: `${where}.${name}`,
      what: direction === 'input' && required ? 'required field added' : 'field added',
    });
  }
  for (const name of afterRequired) {
    if (!beforeRequired.includes(name) && name in beforeProperties) {
      // An input that becomes required breaks callers; an output that becomes guaranteed does not.
      changes.push({
        breaking: direction === 'input',
        where: `${where}.${name}`,
        what: 'now required',
      });
    }
  }
  for (const name of beforeRequired) {
    if (!afterRequired.includes(name) && name in afterProperties) {
      changes.push({
        breaking: direction === 'output',
        where: `${where}.${name}`,
        what: 'no longer required',
      });
    }
  }

  if ('items' in before || 'items' in after) {
    compareSchema(`${where}[]`, before.items, after.items, direction, changes);
  }

  // Everything else (bounds, patterns, anyOf, additionalProperties) is compared
  // whole. Telling a loosening from a tightening needs a person.
  for (const keyword of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (STRUCTURAL.has(keyword)) continue;
    if (!same(before[keyword], after[keyword])) {
      changes.push({ breaking: true, where, what: `${keyword} changed` });
    }
  }
}

/** Every difference between the recorded commands and the current ones. */
export function compareContracts(
  recorded: readonly CommandManifest[],
  current: readonly CommandManifest[],
): ContractChange[] {
  const changes: ContractChange[] = [];
  const now = new Map(current.map((command) => [command.path, command]));
  const then = new Map(recorded.map((command) => [command.path, command]));
  for (const before of recorded) {
    const after = now.get(before.path);
    if (!after) {
      changes.push({ breaking: true, where: before.path, what: 'command removed' });
      continue;
    }
    if (before.description !== after.description) {
      changes.push({ breaking: false, where: before.path, what: 'description changed' });
    }
    for (const key of new Set([...Object.keys(before.policy), ...Object.keys(after.policy)])) {
      if (!same(before.policy[key], after.policy[key])) {
        changes.push({
          breaking: true,
          where: `${before.path} policy.${key}`,
          what: `${JSON.stringify(before.policy[key])} -> ${JSON.stringify(after.policy[key])}`,
        });
      }
    }
    compareSchema(
      `${before.path} input`,
      before.input_schema,
      after.input_schema,
      'input',
      changes,
    );
    compareSchema(
      `${before.path} output`,
      before.output_schema,
      after.output_schema,
      'output',
      changes,
    );
  }
  for (const after of current) {
    if (!then.has(after.path))
      changes.push({ breaking: false, where: after.path, what: 'command added' });
  }
  return changes;
}

async function currentCommands(root: string): Promise<CommandManifest[]> {
  const child = Bun.spawn(['bun', 'src/cli.ts', 'agent', 'list', '--full'], {
    cwd: root,
    stdout: 'pipe',
    stderr: 'inherit',
  });
  const [exitCode, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()]);
  if (exitCode !== 0) throw new Error(`agent list --full exited with ${exitCode}.`);
  const envelope = JSON.parse(stdout) as { data: { commands: CommandManifest[] } };
  return envelope.data.commands;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, '../..');
  const recordPath = join(root, 'contracts/agent-commands.json');
  const accept = process.argv.includes('--accept');
  const allowBreaking = process.argv.includes('--breaking');
  const current = await currentCommands(root);
  let recorded: CommandManifest[] = [];
  try {
    recorded = JSON.parse(readFileSync(recordPath, 'utf8')) as CommandManifest[];
  } catch (error) {
    if (!accept) throw error;
  }

  const changes = compareContracts(recorded, current);
  for (const change of changes) {
    console.log(
      `${change.breaking ? 'BREAKING  ' : 'compatible'}  ${change.where}: ${change.what}`,
    );
  }
  const breaking = changes.filter((change) => change.breaking);

  if (accept) {
    if (breaking.length > 0 && !allowBreaking) {
      console.error(`${breaking.length} breaking change(s). Record them with --accept --breaking.`);
      process.exit(1);
    }
    writeFileSync(recordPath, `${JSON.stringify(current, null, 2)}\n`);
    console.log(`Recorded ${current.length} commands in contracts/agent-commands.json.`);
  } else if (changes.length > 0) {
    console.error(
      breaking.length > 0
        ? `The Agent command surface has ${breaking.length} breaking change(s) against its record.`
        : 'The Agent command surface changed. Record it: bun run contract:accept',
    );
    process.exit(1);
  } else {
    console.log(`${current.length} Agent commands match their record.`);
  }
}

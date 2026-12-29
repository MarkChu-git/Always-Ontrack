/** What the site knows about the product, read from the repository when it is built. Not for browsers. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = findRoot();
function findRoot(): string {
  // Bundlers move this file, so look from the folder the build runs in: site/web or site/docs.
  for (const up of ['../../', '../', './']) {
    const folder = fileURLToPath(new URL(up, `file://${process.cwd()}/`));
    try {
      if (JSON.parse(readFileSync(`${folder}package.json`, 'utf8')).name === 'ontrack-cli') return folder;
    } catch {}
  }
  throw new Error('Run this from site/web or site/docs in the repository');
}

export const read = (path: string): string => readFileSync(ROOT + path, 'utf8');

export interface Feature {
  title: string;
  text: string;
}

/** Rows of the README's "What it does" table: one added there is on the site at the next build. */
export function parseFeatures(readme: string): Feature[] {
  const section = /^## What it does\n([\s\S]*?)(?=^## )/mu.exec(readme)?.[1] ?? '';
  const rows = [...section.matchAll(/^\|\s*\*\*(.+?)\*\*\s*\|\s*(.+?)\s*\|$/gmu)];
  if (rows.length === 0) throw new Error('README.md: the "What it does" table is missing or empty');
  // A link in the table leads around the README; here only its words stay.
  return rows.map((row) => ({ title: row[1]!, text: row[2]!.replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1') }));
}

/** What the README has people paste into a coding agent. */
export function parseAgentMessage(readme: string): string {
  const message = /^## Use it with your coding agent\n[\s\S]*?^```text\n([\s\S]*?)^```$/mu.exec(readme)?.[1];
  if (!message) throw new Error('README.md: no message to paste under "Use it with your coding agent"');
  return message.trim();
}

export interface JsonSchema {
  type?: string | string[];
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  enum?: unknown[];
  default?: unknown;
}
export interface AgentCommand {
  path: string;
  description: string;
  policy: { risk: string; streaming: boolean };
  input_schema: JsonSchema;
  output_schema: JsonSchema;
}
export const agentCommands = (): AgentCommand[] =>
  JSON.parse(read('contracts/agent-commands.json')) as AgentCommand[];

/** A schema in a few words, for a table cell. */
export function typeOf(schema: JsonSchema): string {
  if (schema.enum) return schema.enum.map(String).join(' | ');
  const some = schema.anyOf ?? schema.oneOf;
  if (some) return [...new Set(some.map(typeOf))].join(' | ');
  if (schema.type === 'array') return `${schema.items ? typeOf(schema.items) : 'any'}[]`;
  return Array.isArray(schema.type) ? schema.type.join(' | ') : (schema.type ?? 'any');
}

export interface Field {
  name: string;
  type: string;
  need: 'Required' | 'Optional' | 'One of these';
}
/** The input of a command. Where it takes one of several shapes, their fields together. */
export function fields(schema: JsonSchema): Field[] {
  const shapes = schema.oneOf ?? schema.anyOf ?? [schema];
  const names = [...new Set(shapes.flatMap((shape) => Object.keys(shape.properties ?? {})))];
  return names.map((name) => {
    const first = shapes.find((shape) => shape.properties?.[name])!.properties![name]!;
    const requiring = shapes.filter((shape) => shape.required?.includes(name)).length;
    return {
      name,
      type: typeOf(first),
      need:
        requiring === 0 || first.default !== undefined
          ? 'Optional'
          : requiring === shapes.length
            ? 'Required'
            : 'One of these',
    };
  });
}

/** The names a command returns: of its rows where it returns a list, and else its own. */
export function returned(schema: JsonSchema): string[] {
  const names = (one: JsonSchema): string[] => {
    const own = one.properties ?? {};
    const rows = Object.values(own).flatMap((property) => (property.type === 'array' && property.items?.properties) || []);
    return (rows.length > 0 ? rows : [own]).flatMap((row) => Object.keys(row));
  };
  return [...new Set((schema.oneOf ?? schema.anyOf ?? [schema]).flatMap(names))];
}

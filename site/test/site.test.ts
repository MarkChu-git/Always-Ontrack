/** The parts of the site that turn the repository's own text into pages. */
import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

import { AGENT_COMMANDS } from '../docs/src/agent-commands.ts';
import { COMMANDS } from '../docs/src/commands.ts';
import { inShort, parseRelease } from '../ui/src/lib/releases.ts';
import { agentCommands, fields, parseAgentMessage, parseFeatures } from '../ui/src/lib/repo.ts';
import { DOCS } from '../ui/src/lib/site.ts';
import { rank } from '../ui/src/search.ts';
import { rows } from '../web/src/recorded.ts';
import { TASKS } from '../web/src/home/tui-tasks.ts';

const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');

test("the README's table and message are found, without their links", () => {
  const features = parseFeatures(readme);
  expect(features.length).toBeGreaterThan(3);
  expect(features.map(({ text }) => text).join()).not.toContain('](');
  expect(parseAgentMessage(readme)).toStartWith('Install ontrack-cli');
  expect(() => parseFeatures('# Nothing')).toThrow('What it does');
  expect(() => parseAgentMessage('# Nothing')).toThrow('coding agent');
});

test('a release keeps what people notice and drops the rest', () => {
  const release = parseRelease({
    tag_name: 'v9.1.0',
    published_at: '2026-12-01T00:00:00Z',
    html_url: 'https://example.com',
    draft: false,
    prerelease: false,
    body: [
      "## What's Changed",
      '* fix: stop the list from jumping by @someone in https://github.com/MarkChu-git/Always-Ontrack/pull/2',
      '* feat: watch every unit at once by @someone in https://github.com/MarkChu-git/Always-Ontrack/pull/1',
      '* ci: cache the build by @someone in https://github.com/MarkChu-git/Always-Ontrack/pull/3',
    ].join('\n'),
  });
  expect(release).toMatchObject({
    version: '9.1.0',
    changes: [
      { kind: 'new', text: 'Watch every unit at once', pull: expect.stringContaining('/pull/1') },
      { kind: 'fixed', text: 'Stop the list from jumping', pull: expect.stringContaining('/pull/2') },
    ],
  });
});

test('a release is never told of as empty when somebody wrote about it', () => {
  const release = (body: string) =>
    parseRelease({ tag_name: 'v3.0.0', published_at: null, html_url: '', body, draft: false, prerelease: false });
  expect(inShort(release('## Highlights\n\nEverything is quicker.'))).toEqual(['Everything is quicker.']);
  expect(inShort(release('## Highlights\n\nQuicker.\n\n* fix: a crash'))).toEqual(['A crash']);
  expect(inShort(release('* chore: tidy'))).toEqual([]);
});

test('a command with several shapes says which input picks the shape', () => {
  const id = { type: 'integer' };
  expect(
    fields({
      anyOf: [
        { properties: { project: id, task: id, limit: { type: 'integer', default: 5 } }, required: ['project', 'task', 'limit'] },
        { properties: { project: id, name: { type: 'string' } }, required: ['project', 'name'] },
      ],
    }).map(({ name, need }) => [name, need]),
  ).toEqual([
    ['project', 'Required'],
    ['task', 'One of these'],
    ['limit', 'Optional'],
    ['name', 'One of these'],
  ]);
  expect(agentCommands().find(({ path }) => path === 'feedback.list')?.input_schema).toSatisfy(
    (schema) => fields(schema).some(({ name }) => name === 'project_id'),
  );
});

test('the agent gets the tasks that the terminal on the page shows', () => {
  const day = (date: string) =>
    new Date(date).toLocaleDateString('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' });
  expect(rows.map(([abbr, status, due]) => [abbr, status, day(due)])).toEqual(
    TASKS.filter(({ unit }) => unit === 'FIT1045').map(({ id, statusRaw, due }) => [id, statusRaw!, due]),
  );
});

test('the status icons are drawn as in the terminal app', () => {
  const shapes = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8').match(/(?<=_\w+: ')M[^']+/gu) ?? [];
  const here = shapes('../web/src/home/icons.tsx');
  expect(here.length).toBeGreaterThan(2);
  expect(here).toEqual(shapes('../../src/tui/icons.tsx'));
});

test('search wants every word, and puts a title before a mention', () => {
  const entry = (label: string, text = '') => ({ id: label, label, group: '', text });
  const entries = [entry('Sign in', 'then upload a file'), entry('Upload a file'), entry('Watch')];
  expect(rank(entries, 'upload file').map(({ label }) => label)).toEqual(['Upload a file', 'Sign in']);
  expect(rank(entries, 'upload nothing')).toEqual([]);
});

const content = new URL('../docs/src/content/', import.meta.url);
const guides = readdirSync(content).map((file) => ({ file, text: readFileSync(new URL(file, content), 'utf8') }));

test('every command line in the docs is one the CLI takes', () => {
  const known = COMMANDS.flatMap(({ commands }) => commands).sort((one, other) => other.name.length - one.name.length);
  const lines = guides.flatMap(({ file, text }) =>
    [...text.replace(/ \\\n\s*/gu, ' ').matchAll(/^\s*(?:\w+=\S+ )?(ontrack(?: .*)?)$/gmu)].map(([, line]) => ({ file, line: line! })),
  );
  expect(lines.length).toBeGreaterThan(40);
  for (const { file, line } of lines) {
    const bare = line.replace(/'[^']*'/gu, 'X').replace(/ (?:#|\|) .*/u, '');
    const command = known.find(({ name }) => bare === name || bare.startsWith(`${name} `))!;
    const rest = bare.slice(command.name.length).trim();
    // What is left after the name is options, and what an agent calls.
    if (command.name !== 'ontrack agent describe' && !/^ontrack agent (?:call|stream)$/u.test(command.name)) {
      expect({ file, line, rest }).toMatchObject({ rest: expect.stringMatching(/^(?:--.*)?$/u) });
    }
    // The help names --output only where nothing else is to be said.
    for (const flag of rest.replace('--output agent-json', '').match(/--[a-z][a-z-]*/gu) ?? []) {
      expect({ file, line, has: command.usage.some((usage) => usage.includes(flag)) }).toEqual({ file, line, has: true });
    }
  }
});

test('the input shown for an agent command is one it takes', () => {
  for (const { path, input_schema } of agentCommands()) {
    const known = fields(input_schema);
    const given = Object.keys(AGENT_COMMANDS[path]!.input);
    expect(known.map(({ name }) => name)).toEqual(expect.arrayContaining(given));
    expect(given).toEqual(expect.arrayContaining(known.filter(({ need }) => need === 'Required').map(({ name }) => name)));
  }
});

test('no link in the docs leads nowhere', () => {
  const slugs = DOCS.flatMap(({ pages }) => pages).map(({ slug }) => slug);
  const built = new URL('../docs/dist/', import.meta.url);
  const page = (slug: string) => readFileSync(new URL(`${slug}/index.html`, built), 'utf8');
  for (const slug of slugs) {
    expect(existsSync(new URL(`${slug}.md`, built))).toBe(true);
    for (const [, href] of page(slug).matchAll(/href="(\/docs\/[^"]*|#[^"]*)"/gu)) {
      const [path, id] = href!.split('#');
      if (path && !path.endsWith('/')) continue;
      const to = path ? path.split('/')[2]! : slug;
      expect({ slug, href, isPage: slugs.includes(to) }).toEqual({ slug, href, isPage: true });
      if (id) expect({ slug, href, has: page(to).includes(`id="${id}"`) }).toEqual({ slug, href, has: true });
    }
  }
});

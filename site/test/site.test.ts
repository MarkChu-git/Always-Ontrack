/** The parts of the site that turn the repository's own text into pages. */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

import { parseRelease } from '../ui/src/lib/releases.ts';
import { agentCommands, fields, parseAgentMessage, parseFeatures } from '../ui/src/lib/repo.ts';
import { rank } from '../ui/src/search.ts';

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

test('search wants every word, and puts a title before a mention', () => {
  const entry = (label: string, text = '') => ({ id: label, label, group: '', text });
  const entries = [entry('Sign in', 'then upload a file'), entry('Upload a file'), entry('Watch')];
  expect(rank(entries, 'upload file').map(({ label }) => label)).toEqual(['Upload a file', 'Sign in']);
  expect(rank(entries, 'upload nothing')).toEqual([]);
});

import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { AGENT_COMMANDS } from '../site/docs/src/agent-commands.js';
import { createNativeAgentCommands } from '../src/lib/agent-commands.js';
import type { NativeAgentCommandHandlers } from '../src/lib/agent-commands.js';

async function listNativeAgentCommands(): Promise<string[]> {
  const result = await new Promise<{
    readonly stdout: string;
    readonly stderr: string;
    readonly exitCode: number;
  }>((resolveResult, reject) => {
    const child = spawn(process.execPath, [resolve(process.cwd(), 'src/cli.ts'), 'agent', 'list'], {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.once('error', reject);
    child.once('close', (code) => {
      resolveResult({ stdout, stderr, exitCode: code ?? 1 });
    });
  });

  assert.equal(result.exitCode, 0, result.stderr);
  const envelope = JSON.parse(result.stdout) as {
    readonly data: { readonly commands: ReadonlyArray<{ readonly path: string }> };
  };
  return envelope.data.commands.map((command) => command.path);
}

function commandPathsFromExamples(document: string): string[] {
  return [...document.matchAll(/^\s*ontrack agent (?:call|stream) ([a-z][a-z0-9.]*)\b/gmu)].map(
    (match) => match[1],
  );
}

test('the docs explain every native command, and call no other', async () => {
  const commands = (await listNativeAgentCommands()).sort();
  assert.deepEqual(Object.keys(AGENT_COMMANDS).sort(), commands);

  const pages = resolve(process.cwd(), 'site/docs/src/content');
  const texts = await Promise.all(
    (await readdir(pages)).map((page) => readFile(resolve(pages, page), 'utf8')),
  );
  const examples = texts.flatMap(commandPathsFromExamples);
  assert.ok(examples.length > 0);
  for (const path of examples) assert.ok(commands.includes(path), path);
});

test('every input the docs show is one its command accepts', async () => {
  const pages = resolve(process.cwd(), 'site/docs/src/content');
  const shown = Object.entries(AGENT_COMMANDS).map(([path, { input }]) => ({ path, input }));
  for (const page of await readdir(pages)) {
    const text = await readFile(resolve(pages, page), 'utf8');
    for (const [, path, input] of text.matchAll(
      /ontrack agent (?:call|stream) (\S+) --input-json '([^']+)'/gu,
    )) {
      shown.push({ path: path!, input: JSON.parse(input!) as Record<string, unknown> });
    }
  }
  assert.ok(shown.length > Object.keys(AGENT_COMMANDS).length);

  // Only the inputs are looked at, so nothing is called.
  const commands = createNativeAgentCommands({} as NativeAgentCommandHandlers);
  for (const { path, input } of shown) {
    const command = commands.find((one) => one.path === path);
    assert.ok(command?.input.safeParse(input).success, `${path} ${JSON.stringify(input)}`);
  }
});

test('both READMEs give a coding agent the install message and real commands', async () => {
  const [english, chinese, packageJson, commands] = await Promise.all([
    readFile(resolve(process.cwd(), 'README.md'), 'utf8'),
    readFile(resolve(process.cwd(), 'README.zh-CN.md'), 'utf8'),
    readFile(resolve(process.cwd(), 'package.json'), 'utf8'),
    listNativeAgentCommands(),
  ]);
  const minimumBun = (JSON.parse(packageJson) as { engines: { bun: string } }).engines.bun.slice(2);
  for (const document of [english, chinese]) {
    const message = /```text\n([\s\S]*?)```/u.exec(document)?.[1] ?? '';
    for (const step of [
      minimumBun,
      'bun add --global ontrack-cli',
      'ontrack login',
      'ontrack agent list',
      'https://ontrack.hanyang.app/docs/agent-calls.md',
    ]) {
      assert.ok(message.includes(step), `the install message lacks ${step}`);
    }
    assert.match(document, /^ontrack agent describe task\.show/mu);
    const examples = commandPathsFromExamples(document);
    assert.ok(examples.length > 0);
    for (const path of examples) assert.ok(commands.includes(path), path);
  }
});

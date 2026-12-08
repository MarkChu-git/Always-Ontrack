/**
 * The Lean and F* models are written by hand, so a proof about them says
 * nothing unless the model is the code. These tests read the model definitions
 * out of the proof files and compare them with the TypeScript they describe,
 * exhaustively. Change either side alone and one of them fails.
 */
import { afterEach, test } from 'bun:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OnTrackApiClient } from '../src/lib/api.js';
import { classifyAuthFailure } from '../src/lib/auth.js';
import {
  transitionSubmissionAttempt,
  type SubmissionAttempt,
  type SubmissionAttemptState,
} from '../src/lib/submission-lifecycle.js';
import type { SessionData } from '../src/lib/types.js';

const formal = (path: string): string =>
  readFileSync(join(import.meta.dir, '..', 'formal', path), 'utf8');
const snake = (name: string): string =>
  name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('the Lean `step` table is transitionSubmissionAttempt, for every state and event', () => {
  const lean = formal('lean/SubmissionLifecycle.lean');
  const states = /inductive State where\n\s*\|(.*)\n/
    .exec(lean)![1]!
    .split('|')
    .map((name) => name.trim());
  const events = [...lean.matchAll(/^  \| (upload\w+|submission\w+|cancel)(?: \| .*)?$/gm)].flatMap(
    (match) =>
      match[0]
        .split('|')
        .map((name) => name.trim())
        .filter(Boolean),
  );
  assert.equal(states.length, 7);
  assert.equal(events.length, 6);
  const table = new Map(
    [...lean.matchAll(/^  \| (\w+), (\w+) => some (\w+)$/gm)].map((row) => [
      `${row[1]} ${row[2]}`,
      row[3]!,
    ]),
  );
  assert.equal(table.size, 6);

  for (const state of states) {
    for (const event of events) {
      const attempt = {
        operationId: 'op-1',
        prepared: { reference: {}, files: [] },
        state: state as SubmissionAttemptState,
        journal: [],
      } as unknown as SubmissionAttempt;
      let next: string | undefined;
      try {
        next = transitionSubmissionAttempt(attempt, {
          type: snake(event),
          at: '2026-01-01T00:00:00.000Z',
        } as never).state;
      } catch {
        next = undefined;
      }
      assert.equal(next, table.get(`${state} ${event}`), `${state} --${event}-->`);
    }
  }
});

test('the F* `definite_rejection` is classifyAuthFailure, for every status', () => {
  const fstar = formal('fstar/CredentialExchange.fst');
  const definition = /let definite_rejection \(status: nat\) : bool = (.*)\n/.exec(fstar)![1]!;
  const rejected = new Set(
    [...definition.matchAll(/status = (\d+)/g)].map((match) => Number(match[1])),
  );
  assert.equal(definition, [...rejected].map((status) => `status = ${status}`).join(' || '));
  for (let status = 0; status < 1000; status += 1) {
    assert.equal(classifyAuthFailure(status) !== 'other', rejected.has(status), String(status));
  }
});

test('the F* cookie header is the header sign-out sends, for every character it could strip', async () => {
  const fstar = formal('fstar/CookieHeader.fst');
  const codes = (name: string): number[] =>
    new RegExp(`let ${name} : list nat = \\[([^\\]]*)\\]`)
      .exec(fstar)![1]!
      .split(';')
      .map((code) => Number(code));
  const text = (name: string): string => String.fromCharCode(...codes(name));
  const stripped = new Set(
    ['semicolon', 'cr', 'lf'].map((name) =>
      Number(new RegExp(`let ${name} : nat = (\\d+)`).exec(fstar)![1]),
    ),
  );
  const session: SessionData = {
    baseUrl: 'https://ontrack.example.test/api',
    username: 'student1',
    authToken: 'token-123',
    savedAt: '2026-03-11T00:00:00.000Z',
    user: { id: 1, username: 'student1', role: 'student' },
  };

  // Every header-legal character once, in both values.
  for (let code = 0x20; code < 0x7f; code += 1) {
    const value = `a${String.fromCharCode(code)}b`;
    let sent: string | null = null;
    globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
      sent = new Headers(init?.headers).get('cookie');
      return Response.json(null);
    }) as typeof fetch;
    await new OnTrackApiClient(session.baseUrl).signOut(session, {
      username: value,
      refreshToken: value,
    });
    const model = stripped.has(code) ? 'ab' : value;
    assert.equal(
      sent,
      `${text('prefix')}${model}${text('separator')}${model}`,
      `code point ${code}`,
    );
  }
  // CR and LF cannot be observed through fetch headers; the source strips the same class.
  const source = readFileSync(join(import.meta.dir, '..', 'src', 'lib', 'api.ts'), 'utf8');
  const classes = [...source.matchAll(/replace\(\/\[([^\]]+)\]\/g, ''\)/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(classes, [';\\r\\n', ';\\r\\n']);
  assert.deepEqual(
    [...stripped].sort((a, b) => a - b),
    [10, 13, 59],
  );
});

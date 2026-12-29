import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  parseLoginMethodChoice,
  resolveLoginMethod,
  shouldPromptLoginMethod,
} from '../src/lib/login-method.js';

test('parseLoginMethodChoice accepts numbers, letters, and names', () => {
  assert.equal(parseLoginMethodChoice('1'), 'browser');
  assert.equal(parseLoginMethodChoice(' B '), 'browser');
  assert.equal(parseLoginMethodChoice('auto'), 'browser');
  assert.equal(parseLoginMethodChoice('this'), 'browser');
  assert.equal(parseLoginMethodChoice('2'), 'terminal');
  assert.equal(parseLoginMethodChoice('sso'), 'terminal');
  assert.equal(parseLoginMethodChoice('terminal'), 'terminal');
  assert.equal(parseLoginMethodChoice(''), null);
  assert.equal(parseLoginMethodChoice('3'), null);
});

test('resolveLoginMethod honours flags, then an interactive choice', () => {
  assert.equal(resolveLoginMethod({ auto: true, sso: false }), 'browser');
  assert.equal(resolveLoginMethod({ auto: false, sso: true }), 'terminal');
  assert.equal(resolveLoginMethod({ auto: false, sso: false }), 'choose');
});

test('shouldPromptLoginMethod stays off in CI/headless even on a TTY', () => {
  const ttys = { stdin: { isTTY: true }, stdout: { isTTY: true } };
  assert.equal(shouldPromptLoginMethod({ ONTRACK_HEADLESS: '1' }, ttys), false);
  assert.equal(shouldPromptLoginMethod({ CI: 'true' }, ttys), false);
  assert.equal(shouldPromptLoginMethod({}, ttys), true);
  assert.equal(
    shouldPromptLoginMethod({}, { stdin: { isTTY: false }, stdout: { isTTY: true } }),
    false,
  );
});

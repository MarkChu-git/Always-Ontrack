import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { measureAgentSession } from '../scripts/bench/agent-tokens.js';

// Bytes of stdout an Agent reads for one ordinary session against a 40-task
// unit (see scripts/bench/agent-tokens.ts). The budgets sit about a quarter
// above today's sizes: a change that makes the cheap path expensive again
// fails here and has to be argued for. Measured when written: index 3,982,
// lean session 7,876, full session 77,131.
const BUDGET = {
  index: 5_000,
  leanSession: 10_000,
};

test('the command index and a lean session stay within their byte budgets', async () => {
  const { before, after } = await measureAgentSession();
  const total = (steps: readonly { bytes: number }[]) =>
    steps.reduce((sum, step) => sum + step.bytes, 0);
  const index = after.find((step) => step.label === 'discover commands');

  assert.ok(
    index && index.bytes <= BUDGET.index,
    `agent list is ${index?.bytes} bytes, budget ${BUDGET.index}`,
  );
  assert.ok(
    total(after) <= BUDGET.leanSession,
    `lean session is ${total(after)} bytes, budget ${BUDGET.leanSession}`,
  );
  // The lean session must stay a real saving over reading everything.
  assert.ok(total(after) * 5 <= total(before), `lean ${total(after)} vs full ${total(before)}`);
  for (const [position, step] of after.entries()) {
    assert.ok(step.bytes < before[position]!.bytes, step.label);
  }
});

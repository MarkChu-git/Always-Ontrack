import { beforeEach, expect, test } from 'bun:test';
import { finishWrites, startWithoutWrites, track } from '../src/tui/writes';

beforeEach(startWithoutWrites);

const problemOf = (end: { value: string } | { error: unknown }) =>
  'error' in end ? String(end.error) : end.value === 'ok' ? null : end.value;

async function finish() {
  const lines: string[] = [];
  await finishWrites((line) => lines.push(line));
  return lines;
}

test('nothing on its way is nothing to say', async () => {
  void track(Promise.resolve('ok'), problemOf);
  expect(await finish()).toEqual([]);
});

test('waits for every write, says what went wrong and what came after it', async () => {
  const first = track(
    Bun.sleep(350).then(() => 'T1 was refused'),
    problemOf,
  );
  void first.then(() => track(Promise.reject(new Error('T1 again')), problemOf).catch(() => {}));
  const lines = await finish();
  expect(lines[0]).toStartWith('Waiting for OnTrack');
  expect(lines.slice(1)).toEqual(['T1 was refused', 'Error: T1 again']);
  expect(await finish()).toEqual([]);
});

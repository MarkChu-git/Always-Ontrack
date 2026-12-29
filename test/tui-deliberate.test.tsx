import { afterEach, expect, test } from 'bun:test';
import { SETTLE_MS, useDeliberate } from '../src/tui/deliberate';
import { useInput } from '../src/tui/keys';
import { drive, type Driver } from './support/tui-driver';

let open: Driver | undefined;
afterEach(() => open?.stop());

async function show() {
  let sent = 0;
  function Question() {
    const { confirm } = useDeliberate(null);
    useInput('page', { onKey: () => confirm(() => (sent += 1)) });
    return null;
  }
  const page = drive(<Question />);
  open = page;
  await page.settle();
  return { page, sent: () => sent };
}

test('someone who presses again because nothing happened gets through', async () => {
  const { page, sent } = await show();
  await page.press('enter');
  await Bun.sleep(400);
  await page.press('enter');
  expect(sent()).toBe(0);
  await Bun.sleep(400);
  await page.press('enter');
  expect(sent()).toBe(1);
});

test('a key held down never does', async () => {
  const { page, sent } = await show();
  const end = performance.now() + SETTLE_MS * 2;
  while (performance.now() < end) {
    await page.press('enter');
    await Bun.sleep(30);
  }
  expect(sent()).toBe(0);
});

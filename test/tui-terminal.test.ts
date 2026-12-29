import { afterEach, expect, test } from 'bun:test';
import { TestTerminal } from '../scripts/tui-terminal.ts';

const open: TestTerminal[] = [];
afterEach(() => {
  for (const terminal of open.splice(0)) terminal.close();
});

/** Have a program write to the terminal, which is how its text reaches the screen. */
async function show(output: string, options = {}): Promise<TestTerminal> {
  const terminal = new TestTerminal({ columns: 20, rows: 4, ...options });
  open.push(terminal);
  const source = 'await Bun.write(Bun.stdout, process.env.OUTPUT)';
  const child = Bun.spawn([process.execPath, '-e', source], {
    terminal: terminal.pty,
    env: { ...process.env, OUTPUT: output },
  });
  await child.exited;
  await terminal.quiet();
  return terminal;
}

test('words split by colours and cursor movements read as they look', async () => {
  const terminal = await show('\u001B[2;3H\u001B[1mSign\u001B[0m\u001B[1Cin');
  expect(terminal.text()).toBe('\n  Sign in\n\n');
});

test('text wraps, scrolls and is erased', async () => {
  expect((await show('one\r\ntwo\r\nthree\r\nfour\r\nfive')).text()).toBe('two\nthree\nfour\nfive');
  expect((await show(`${'x'.repeat(22)}\u001B[1;4H\u001B[K`)).text()).toBe('xxx\nxx\n\n');
  expect((await show('gone\u001B[2J\u001B[Hnew')).text()).toBe('new\n\n\n');
});

test('titles, pictures and questions leave no text on screen', async () => {
  const terminal = await show(
    '\u001B]0;title\u0007\u001B_Ga=T,f=32;AAAA\u001B\\\u001B\\\u001B7\u001B[?u\u001B[cdone',
    { graphics: true, answers: false },
  );
  expect(terminal.find('done')).toEqual({ x: 0, y: 0 });
  expect(terminal.pictures).toBe(1);
});

test('settings that were not changed back are named', async () => {
  const changed = '\u001B[?1049h\u001B[?25l\u001B[?1003;1006h\u001B[>1u\u001B[>4;2m';
  expect((await show(changed)).leftovers()).toEqual([
    'alternate screen',
    'hidden cursor',
    'mouse movement',
    'mouse reports in cells',
    'kitty keyboard',
    'modified keys',
  ]);
  const undone = '\u001B[>4;0m\u001B[<u\u001B[?1003;1006l\u001B[?25h\u001B[?1049l';
  expect((await show(changed + undone)).leftovers()).toEqual([]);
});

test('text printed after a shrink lands inside the smaller screen', async () => {
  const source = `
    process.stdout.write('\\x1B[4;18Hab');
    process.on('SIGWINCH', () => { process.stdout.write('cd'); process.exit(); });
    setInterval(() => {}, 1000);`;
  const terminal = new TestTerminal({ columns: 20, rows: 4 });
  open.push(terminal);
  const child = Bun.spawn([process.execPath, '-e', source], { terminal: terminal.pty });
  await terminal.see('ab');
  terminal.resize(6, 2);
  child.kill('SIGWINCH');
  await child.exited;
  await terminal.see('d');
  expect(terminal.text()).toBe('     c\nd');
});

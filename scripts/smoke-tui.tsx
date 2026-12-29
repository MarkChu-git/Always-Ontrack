/**
 * Start the TUI as a process in a terminal, with the real drawing engine and
 * sample data, and use it the way a student does: once in a terminal that
 * draws pixels and once in one that draws only text. Then leave it in every
 * way it can end, and require the terminal back as it was.
 *
 *   bun scripts/smoke-tui.tsx [part of a check's name]
 */
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { useEffect, useState } from 'react';
import { App } from '../src/tui/app.tsx';
import { SETTLE_MS } from '../src/tui/deliberate.ts';
import { loadBinding } from '../src/tui/engine.ts';
import { runTui } from '../src/tui/index.tsx';
import { sampleServices } from '../test/support/tui-fixtures.ts';
import { TestTerminal, type TestTerminalOptions } from './tui-terminal.ts';
import { tuiSmokeEnvironment } from './verify-package.ts';

type AppName = 'tasks' | 'broken' | 'rejecting';

function Broken() {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setBroken(true), 50);
    return () => clearTimeout(timer);
  }, []);
  if (broken) throw new Error('broken on purpose');
  return null;
}

function Rejecting() {
  useEffect(() => {
    void Promise.reject(new Error('rejected on purpose'));
  }, []);
  return null;
}

/** In the directory the process starts in. */
const LOG = 'asked.log';

/** The process in the terminal. It writes what the services are asked to do to `LOG`. */
async function inside(name: AppName): Promise<void> {
  const note = (line: string) => appendFile(LOG, `${line}\n`);
  const sample = sampleServices();
  const apps = {
    broken: <Broken />,
    rejecting: <Rejecting />,
    tasks: (
      <App
        {...sample}
        setStatus={async (change) => {
          await note(`status ${change.task.title}: ${change.trigger}`);
          return sample.setStatus!(change);
        }}
        extras={{
          ...sample.extras!,
          submissionStatus: async (task) => {
            await note(`read ${task.title}`);
            return sample.extras!.submissionStatus(task);
          },
          downloadTaskPdf: async (task) => {
            await note(`sheet ${task.title}`);
            return sample.extras!.downloadTaskPdf(task);
          },
        }}
      />
    ),
  };
  try {
    if (!(await runTui(apps[name]))) console.log('The TUI cannot be shown.');
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
  process.exit();
}

interface Run {
  readonly terminal: TestTerminal;
  readonly kill: (signal: NodeJS.Signals) => void;
  /** Wait until the services have been asked for this many things in all; returns them. */
  readonly asked: (count: number) => Promise<string[]>;
  /** Wait for the first complete screen. */
  readonly started: () => Promise<void>;
  /** Wait for the end, and require this exit code and an unchanged terminal. */
  readonly ended: (code?: number) => Promise<void>;
}

function fail(message: string): never {
  throw new Error(message);
}

async function withTui(
  options: TestTerminalOptions & { app?: AppName; env?: Record<string, string> },
  use: (run: Run) => Promise<void>,
): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), 'ontrack-tui-smoke-'));
  const log = join(home, LOG);
  await writeFile(log, '');
  const terminal = new TestTerminal(options);
  const command = [process.execPath, import.meta.path, '--inside', options.app ?? 'tasks'];
  const { NO_COLOR: _, ...env } = tuiSmokeEnvironment(home);
  const child = Bun.spawn(command, {
    cwd: home,
    terminal: terminal.pty,
    env: { ...env, ...options.env },
  });
  const read = async () => (await readFile(log, 'utf8')).split('\n').slice(0, -1);
  try {
    await use({
      terminal,
      kill: (signal) => child.kill(signal),
      async asked(count) {
        let lines = await read();
        for (let turn = 0; lines.length < count && turn < 400; turn += 1) {
          await Bun.sleep(20);
          lines = await read();
        }
        if (lines.length !== count) {
          fail(`Expected ${count} requests, saw ${JSON.stringify(lines)}:\n${terminal.text()}`);
        }
        return lines;
      },
      async started() {
        if (options.graphics) await terminal.until(() => terminal.pictures > 0, 'a picture');
        else await terminal.see('Dynamic programming');
        await terminal.quiet();
      },
      async ended(code = 0) {
        const exitCode = await Promise.race([child.exited, Bun.sleep(5_000)]);
        if (exitCode !== code) fail(`Expected exit code ${code}, got ${String(exitCode)}.`);
        await terminal.quiet();
        const left = terminal.leftovers();
        if (left.length > 0) fail(`Left the terminal changed: ${left.join(', ')}.`);
      },
    });
  } finally {
    child.kill('SIGKILL');
    await child.exited;
    terminal.close();
    await rm(home, { recursive: true, force: true });
  }
}

/** Press one key at a time. Each has to change the screen before the next. */
async function press({ terminal }: Run, ...keys: string[]): Promise<void> {
  for (const key of keys) {
    await terminal.quiet();
    const before = terminal.output.length;
    terminal.write(key);
    await terminal.until(
      () => terminal.output.length > before,
      `a change after ${JSON.stringify(key)}`,
    );
  }
  await terminal.quiet();
}

const ENTER = '\r';
const CTRL_C = '\u0003';
const escapeKey = (graphics: boolean) => (graphics ? '\u001B[27u' : '\u001B');

/** Change a status, find a task, download its sheet, resize, and quit. */
function work(graphics: boolean): Promise<void> {
  return withTui({ graphics }, async (run) => {
    const { terminal } = run;
    const escape = escapeKey(graphics);
    await run.started();
    await press(run, ENTER);
    await run.asked(1);
    await press(run, 's', 'ready', ENTER);
    const [opened, changed] = await run.asked(2);
    if (opened !== 'read T3: Dynamic programming report') fail(`Opened: ${opened}`);
    if (changed !== 'status T3: Dynamic programming report: ready_for_feedback') {
      fail(`Changed: ${changed}`);
    }

    await press(run, escape, '/', '\u001B[200~shortest\u001B[201~', ENTER);
    const [found] = (await run.asked(3)).slice(-1);
    if (found !== 'read T4: Shortest paths') fail(`Found: ${found}`);
    if (graphics) terminal.write('d');
    else {
      // A click right after the page opened counts as the second half of a double click.
      await Bun.sleep(SETTLE_MS);
      terminal.click('Task sheet');
    }
    await run.asked(4);

    const drawn = terminal.pictures;
    for (const [columns, rows] of [
      [1, 1],
      [12, 4],
      [60, 20],
      [100, 32],
    ] as const) {
      terminal.resize(columns, rows);
      // A terminal window sends this itself; a bare one only changes the size.
      run.kill('SIGWINCH');
      await terminal.quiet();
    }
    if (graphics) await terminal.until(() => terminal.pictures > drawn, 'a new picture');
    else await terminal.see('Shortest paths');
    terminal.write('d');
    const sheets = (await run.asked(5)).slice(-2);
    if (sheets.some((line) => line !== 'sheet T4: Shortest paths')) fail(sheets.join('\n'));

    await press(run, escape, escape);
    terminal.write('q');
    await run.ended();
    // The engine places every row itself, so a line feed is something printed over the screen.
    if (terminal.output.includes('\n')) fail('Something was printed while the TUI was open.');
  });
}

function leave(graphics: boolean, way: 'Ctrl+C' | NodeJS.Signals): Promise<void> {
  return withTui({ graphics }, async (run) => {
    await run.started();
    if (way !== 'Ctrl+C') run.kill(way);
    else run.terminal.write(graphics ? '\u001B[99;5u' : CTRL_C);
    await run.ended();
  });
}

function crash(graphics: boolean, app: AppName, message: string): Promise<void> {
  return withTui({ graphics, app }, async (run) => {
    await run.ended(1);
    if (!run.terminal.find(`Error: ${message}`)) fail(`No error shown:\n${run.terminal.text()}`);
  });
}

/** Open the TUI in a terminal with less to offer, move the selection, and leave. */
function open(options: TestTerminalOptions & { env?: Record<string, string> }): Promise<void> {
  return withTui(options, async (run) => {
    await run.started();
    await press(run, 'j');
    run.terminal.write(CTRL_C);
    await run.ended();
  });
}

/** Leave while the picture of the first full screen is on its way, over a connection that stalls. */
function leaveMidPicture(): Promise<void> {
  let leave: (() => void) | undefined;
  const onOutput = (terminal: TestTerminal) => {
    if (terminal.output.split('a=T,').length <= 2) return;
    leave?.();
    leave = undefined;
  };
  // Large enough that most of the picture has to wait for the terminal to read again.
  const large = { graphics: true, columns: 150, rows: 46, cell: 40, onOutput };
  return withTui(large, async (run) => {
    leave = () => {
      run.kill('SIGTERM');
      Bun.sleepSync(1_500);
    };
    await run.ended();
  });
}

function leaveUnanswered(): Promise<void> {
  return withTui({ answers: false }, async (run) => {
    await run.terminal.until(() => run.terminal.output.includes('a=q'), 'a question');
    run.terminal.write(CTRL_C);
    await run.ended();
    if (run.terminal.output.includes('\u001B[?1049h')) fail('The TUI opened all the same.');
  });
}

/** A slow connection cuts a paste in two, and delivers two Escapes at once. */
function arriveInPieces(): Promise<void> {
  return withTui({}, async (run) => {
    const { terminal } = run;
    await run.started();
    await press(run, '/');
    terminal.write('\u001B[200~short');
    await Bun.sleep(300);
    await press(run, 'est\u001B[201~', ENTER);
    if ((await run.asked(1))[0] !== 'read T4: Shortest paths') fail(terminal.text());
    // Alt with an arrow does nothing: the task stays open.
    terminal.write('\u001B\u001B[D');
    await Bun.sleep(200);
    await terminal.see('Task sheet');
    // Two at once are one: back to the list, then out of its search.
    await press(run, '\u001B\u001B');
    await terminal.see('shortest');
    await Bun.sleep(100);
    await press(run, '\u001B');
    await terminal.see('Dynamic programming');
    terminal.write('q');
    await run.ended();
  });
}

function openTiny(columns: number, rows: number): Promise<void> {
  return withTui({ columns, rows }, async (run) => {
    await run.asked(0);
    await run.terminal.until(() => run.terminal.output.includes('\u001B[?1049h'), 'a screen');
    await Bun.sleep(1_000);
    run.terminal.write(CTRL_C);
    await run.ended();
  });
}

function refuseDumb(): Promise<void> {
  return withTui({ env: { TERM: 'dumb' } }, async (run) => {
    await run.ended();
    if (run.terminal.text().trim() !== 'The TUI cannot be shown.') fail(run.terminal.text());
  });
}

const CHECKS: Readonly<Record<string, () => Promise<void>>> = {
  ...Object.fromEntries(
    ([true, false] as const).flatMap((graphics) => {
      const where = graphics ? 'pixels' : 'text';
      const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
      return [
        [`${where}: change, find, download, resize, quit`, () => work(graphics)],
        ...(['Ctrl+C', ...signals] as const).map((way) => [
          `${where}: ends on ${way}`,
          () => leave(graphics, way),
        ]),
        [`${where}: a crash while drawing`, () => crash(graphics, 'broken', 'broken on purpose')],
        [`${where}: a lost promise`, () => crash(graphics, 'rejecting', 'rejected on purpose')],
      ];
    }),
  ),
  'text: NO_COLOR': () => open({ env: { NO_COLOR: '1' } }),
  'text: few colours': () => open({ env: { TERM: 'xterm', COLORTERM: '' } }),
  'text: a terminal that answers nothing': () => open({ answers: false }),
  'text: Ctrl+C before the terminal answers': leaveUnanswered,
  'text: a paste in two pieces, Alt with an arrow, two Escapes at once': arriveInPieces,
  'pixels: ends while a picture is on its way': leaveMidPicture,
  'text: one cell': () => openTiny(1, 1),
  'text: twelve by four': () => openTiny(12, 4),
  'TERM=dumb': refuseDumb,
};

if (process.argv[2] === '--inside') {
  await inside(process.argv[3] as AppName);
}
if (!loadBinding()) {
  // CI has an engine, so there a missing one is a failure and not a reason to skip.
  const message = `The drawing engine does not load on ${process.platform}-${process.arch}.`;
  console.error(process.env.CI ? message : `${message} Skipped the TUI smoke test.`);
  process.exit(process.env.CI ? 1 : 0);
}
let failures = 0;
for (const [name, check] of Object.entries(CHECKS)) {
  if (!name.includes(process.argv[2] ?? '')) continue;
  try {
    await check();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n${error instanceof Error ? error.message : String(error)}`);
  }
}
process.exit(failures === 0 ? 0 : 1);

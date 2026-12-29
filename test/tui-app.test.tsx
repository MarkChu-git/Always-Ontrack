import { afterEach, describe, expect, test } from 'bun:test';
import { homedir } from 'node:os';
import { AgentProtocolError } from '../src/lib/agent-protocol';
import { OnTrackHttpError } from '../src/lib/auth';
import { App } from '../src/tui/app';
import type { LoadState, TaskLoader } from '../src/tui/data';
import { SETTLE_MS } from '../src/tui/deliberate';
import { finishWrites } from '../src/tui/writes';
import type { SetStatusOutcome } from '../src/tui/status';
import type { Services } from '../src/tui/store';
import type { TuiTask } from '../src/tui/tasks';
import { drive, type Driver } from './support/tui-driver';
import {
  SAMPLE_TASKS,
  loads,
  sampleAuth,
  sampleExtras,
  sampleServices,
  sampleTask,
} from './support/tui-fixtures';

let open: Driver | undefined;
afterEach(() => open?.stop());

type Options = Parameters<typeof drive>[1];

function mount(change: Partial<Services> = {}, options?: Options): Driver {
  open = drive(<App {...sampleServices(change)} />, options);
  return open;
}

async function start(change: Partial<Services> = {}, options?: Options): Promise<Driver> {
  const tui = mount(change, options);
  await tui.see('Active');
  return tui;
}

/** Answers with each state in turn, and keeps giving the last one. */
function answers(...states: LoadState[]): TaskLoader & { readonly calls: () => number } {
  let calls = 0;
  const load = async () => states[Math.min(calls++, states.length - 1)]!;
  return Object.assign(load, { calls: () => calls });
}

const ready = (tasks: readonly TuiTask[]): LoadState => ({
  kind: 'ready',
  identity: { username: 'alice.zhang' } as never,
  signInDueAt: null,
  tasks: [...tasks],
});

/** Give the student time to see what has just appeared. */
const look = () => Bun.sleep(SETTLE_MS + 50);

/** The order of the titles on screen. */
const titles = (tui: Driver, tasks: readonly TuiTask[]) => {
  const lines = tui.text().split('\n');
  const names = tasks.map((task) => task.title.split(': ').at(-1)!);
  return names
    .filter((name) => lines.includes(name))
    .toSorted((a, b) => lines.indexOf(a) - lines.indexOf(b));
};

describe('starting', () => {
  test('says it is loading until the tasks are there', async () => {
    let answer: (state: LoadState) => void = () => {};
    const tui = mount({ load: () => new Promise((resolve) => (answer = resolve)) });
    await tui.see('Loading tasks');
    await tui.press('down', 'enter', 'j', 'ctrl+k');
    answer(ready(SAMPLE_TASKS));
    await tui.see('Dynamic programming report');
    expect(tui.text()).not.toContain('Loading tasks');
    expect(tui.text()).toContain('alice.zhang');
  });

  test('shows a failed load and tries again', async () => {
    const load = answers({ kind: 'error', message: 'fetch failed' }, ready(SAMPLE_TASKS));
    const tui = mount({ load });
    await tui.see('fetch failed');
    await tui.press('r');
    await tui.see('Dynamic programming report');
    expect(load.calls()).toBe(2);
  });

  test('a loader that throws is a failed load too', async () => {
    const tui = mount({ load: () => Promise.reject(new Error('no such host')) });
    await tui.see('no such host');
  });

  test('a load that keeps failing still lets the student sign in', async () => {
    const tui = mount({ load: answers({ kind: 'error', message: 'Credential refresh failed' }) });
    await tui.see('Credential refresh failed');
    await tui.press('s');
    await tui.see('Credential refresh failed', { gone: true });
    expect(tui.text()).toContain('Sign in');
    expect(tui.text()).not.toContain('Try again');
  });

  test('Q quits before anything has loaded', async () => {
    const tui = mount({ load: () => new Promise(() => {}) });
    await tui.see('Loading tasks');
    await tui.press('q');
    await tui.done;
    expect(tui.engine.stopped).toBe(true);
  });

  test('Sign in after a network error is not a dead end', async () => {
    const tui = mount({
      load: answers({ kind: 'error', message: 'Offline' }, ready(SAMPLE_TASKS)),
    });
    await tui.see('Offline');
    await tui.press('s', 'escape');
    await tui.see('Dynamic programming report');
  });

  test('without a session it asks the student to sign in', async () => {
    const tui = mount({ load: answers({ kind: 'auth_required' }) });
    await tui.see(/sign in/iu);
    expect(tui.text()).not.toContain('Active');
    expect(tui.text()).not.toContain('Your session expired');
  });

  test('signing in loads the tasks', async () => {
    const tui = mount({
      load: answers({ kind: 'auth_required' }, ready(SAMPLE_TASKS)),
      auth: { ...sampleAuth, login: async () => 'alice.zhang' },
    });
    await tui.see(/sign in/iu);
    await look();
    await tui.press('enter');
    await tui.see('Dynamic programming report');
  });

  test('a sign-in OnTrack does not accept ends with an answer', async () => {
    const tui = mount({
      load: answers({ kind: 'auth_required' }),
      auth: { ...sampleAuth, login: async () => 'alice.zhang' },
    });
    await tui.see(/sign in/iu);
    await tui.press('1');
    await tui.see('OnTrack did not accept the new session');
    expect(tui.text()).not.toContain('Loading tasks');
  });

  test('an account without tasks says so, and every key still works', async () => {
    const tui = await start({ load: loads([]) });
    expect(tui.text()).toContain('No tasks');
    await tui.press('down', 'up', 'enter', 's', 'u', 'd', 'tab', '4', 'escape');
    expect(tui.text()).toContain('No tasks');
    await tui.press('ctrl+k');
    expect(tui.text()).toContain('Sign out');
    expect(tui.text()).not.toContain('Change status');
  });
});

describe('the list', () => {
  test('opens on the tasks that need work, under their status, most urgent first', async () => {
    const tui = await start();
    expect(tui.text()).toContain('Fix and resubmit');
    expect(tui.text()).not.toContain('Lab test');
    expect(titles(tui, SAMPLE_TASKS)).toEqual([
      'Dynamic programming report',
      'Pair programming milestone',
      'Design rationale for the inventory system',
      'Code reading homework',
      'Shortest paths',
      'Portfolio draft',
      'Refactoring log',
    ]);
  });

  test('numbers and Tab change the view', async () => {
    const tui = await start();
    await tui.press('2');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Algorithm design workbook', 'Class diagram']);
    await tui.press('tab');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Divide and conquer', 'Lab test']);
    await tui.press('tab');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(SAMPLE_TASKS.length);
    await tui.press('tab', 'shift+tab', 'shift+tab');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Divide and conquer', 'Lab test']);
    await tui.click('Active');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(7);
  });

  test('a unit keeps the view, and Escape brings the other units back', async () => {
    const tui = await start();
    await tui.click('FIT2099');
    expect(titles(tui, SAMPLE_TASKS)).toEqual([
      'Design rationale for the inventory system',
      'Refactoring log',
    ]);
    await tui.press('2');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Class diagram']);
    await tui.press('1', 'escape');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(7);
  });

  test('one unit is not worth a filter', async () => {
    const tui = await start({
      load: loads(SAMPLE_TASKS.filter((task) => task.unit === 'FIT2004')),
    });
    expect(tui.text()).not.toContain('Units');
    expect(tui.text()).not.toContain('FIT2004');
  });

  test('moves, stops at both ends and opens what is selected', async () => {
    const tui = await start();
    await tui.press('up', 'down', 'j', 'k', 'enter');
    await tui.see('P2');
    expect(tui.text()).toContain('2 / 7');
    await tui.press('escape');
    await tui.press(...Array.from({ length: 20 }, () => 'down'), 'enter');
    expect(tui.text()).toContain('7 / 7');
    await tui.press('j', 'up');
    expect(tui.text()).toContain('6 / 7');
  });

  test('capital letters do the same as small ones', async () => {
    const tui = await start();
    await tui.press('J', 'S');
    expect(tui.text()).toContain('Assess in portfolio');
  });

  test('a click opens a task', async () => {
    const tui = await start();
    await tui.click('Portfolio draft');
    expect(tui.text()).toContain('6 / 7');
    await tui.click('Active');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(7);
  });
});

describe('searching', () => {
  test('narrows the list as the student types, and opens the first match', async () => {
    const tui = await start();
    await tui.press('down', 'down', 'down', '/');
    await tui.type('fit1045 p');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Pair programming milestone', 'Portfolio draft']);
    await tui.press('enter');
    expect(tui.text()).toContain('1 / 2');
    await tui.press('escape');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(2);
    await tui.press('escape');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(7);
  });

  test('letters go into the search, not to the page', async () => {
    const tui = await start();
    await tui.press('/');
    await tui.type('qsu2');
    expect(tui.text()).toContain('qsu2');
    expect(tui.text()).toContain('No tasks match');
    expect(tui.engine.stopped).toBe(false);
  });

  test('takes a paste, and the arrows still move', async () => {
    const tui = await start();
    await tui.press('/');
    await tui.paste('fit2004\r\n');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Dynamic programming report', 'Shortest paths']);
    await tui.press('down', 'enter');
    expect(tui.text()).toContain('2 / 2');
  });

  test('a paste leaves its colours behind', async () => {
    const tui = await start();
    await tui.press('/');
    await tui.paste('\u001B[31mfit2004\u001B[0m\u0007');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Dynamic programming report', 'Shortest paths']);
  });

  test('a click on what was searched for goes on searching', async () => {
    const tui = await start();
    await tui.press('/');
    await tui.type('path');
    await tui.press('enter', 'escape');
    await tui.click('path');
    await tui.type('x');
    expect(tui.text()).toContain('No tasks match');
  });

  test('works from an open task', async () => {
    const tui = await start();
    await tui.press('enter', '/');
    await tui.type('log');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Refactoring log']);
  });
});

describe('refreshing', () => {
  test('keeps the selection when the order changes', async () => {
    const tui = await start({
      load: answers(ready(SAMPLE_TASKS), ready(SAMPLE_TASKS.toReversed().slice(3))),
    });
    await tui.press('down', 'down', 'ctrl+r');
    await tui.settle();
    await tui.press('enter');
    await tui.see('A2');
  });

  test('a failed refresh keeps the tasks and says why', async () => {
    const tui = await start({
      load: answers(ready(SAMPLE_TASKS), { kind: 'error', message: 'fetch failed' }),
    });
    await tui.press('ctrl+r');
    await tui.see('fetch failed');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(7);
  });

  test('a session that is over sends the student to sign in, and says so', async () => {
    const tui = await start({ load: answers(ready(SAMPLE_TASKS), { kind: 'auth_required' }) });
    await tui.press('ctrl+r');
    await tui.see('Your session expired');
    expect(tui.text()).not.toContain('Dynamic programming report');
  });

  test('a task that is gone closes its page', async () => {
    const tui = await start({ load: answers(ready(SAMPLE_TASKS), ready(SAMPLE_TASKS.slice(1))) });
    await tui.press('enter', 'ctrl+r');
    await tui.see('Pair programming milestone');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(6);
  });
});

describe('changing the status', () => {
  const change = async (tui: Driver, to: string) => {
    // The arrow shows that the menu was seen.
    await tui.press('enter', 's', 'down');
    await tui.click(to);
  };
  const answering = (outcome: SetStatusOutcome) => ({ setStatus: async () => outcome });
  const rejection = (status: number) =>
    answering({ kind: 'rejected', error: new OnTrackHttpError(status, 'no') });

  test('sends the task and the status that were chosen', async () => {
    const asked: string[] = [];
    const tui = await start({
      setStatus: async ({ task, trigger }) => {
        asked.push(`${task.title} ${trigger}`);
        return { kind: 'applied', before: null, after: trigger };
      },
    });
    await tui.press('down', 's', 'down', 'enter');
    await tui.settle();
    expect(asked).toEqual(['P2: Pair programming milestone ready_for_feedback']);
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(6);
  });

  test('choosing the status it already has sends nothing', async () => {
    let asked = 0;
    const tui = await start({
      setStatus: async () => {
        asked += 1;
        return { kind: 'unknown', summary: '' };
      },
    });
    await tui.press('down', 's', 'down', 'up', 'enter');
    await tui.settle();
    expect(asked).toBe(0);
  });

  test('shows the status the server gave, not the one asked for', async () => {
    const tui = await start(
      answering({
        kind: 'remapped',
        before: 'fix_and_resubmit',
        requested: 'ready_for_feedback',
        after: 'complete',
      }),
    );
    await change(tui, 'Ready for feedback');
    await tui.see('OnTrack set Complete instead of Ready for feedback');
    expect(tui.text().split('\n')).toContain('Complete');
  });

  test('says when the server kept the old status', async () => {
    const tui = await start(answering({ kind: 'refused', before: 'fix_and_resubmit' }));
    await change(tui, 'Assess in portfolio');
    await tui.see('OnTrack kept Fix and resubmit');
  });

  test('says that files have to come first', async () => {
    const tui = await start(rejection(403));
    await change(tui, 'Ready for feedback');
    await tui.see('This task needs its files uploaded first');
    expect(tui.text().split('\n')).toContain('Fix and resubmit');
  });

  test('shows a rejection with its number', async () => {
    const tui = await start(rejection(422));
    await change(tui, 'Need help');
    await tui.see('OnTrack rejected the change (422)');
  });

  test('a rejected session sends the student to sign in', async () => {
    const tui = await start(rejection(419));
    await change(tui, 'Need help');
    await tui.see('Your session expired');
    expect(tui.text()).not.toContain('Fix and resubmit');
  });

  test('no answer is reported once and never sent again', async () => {
    let asked = 0;
    const tui = await start({
      setStatus: async () => {
        asked += 1;
        return { kind: 'unknown', summary: 'timed out' };
      },
    });
    await change(tui, 'Need help');
    await tui.see('No answer from OnTrack');
    await tui.settle();
    expect(asked).toBe(1);
    expect(tui.text().split('\n')).toContain('Fix and resubmit');
  });

  test('a crash on the way changes nothing', async () => {
    const tui = await start({ setStatus: () => Promise.reject(new Error('boom')) });
    await change(tui, 'Need help');
    await tui.see('The status could not be changed');
    expect(tui.text().split('\n')).toContain('Fix and resubmit');
  });

  test('a second choice waits for the answer to the first, and is not lost', async () => {
    const asked: string[] = [];
    const answers: ((outcome: SetStatusOutcome) => void)[] = [];
    const tui = await start({
      setStatus: ({ trigger }) => {
        asked.push(trigger);
        return new Promise((resolve) => answers.push(resolve));
      },
    });
    await change(tui, 'Need help');
    await change(tui, 'Ready for feedback');
    await change(tui, 'Working on it');
    expect(asked).toEqual(['need_help']);
    answers[0]!({ kind: 'applied', before: null, after: 'need_help' });
    await tui.settle();
    expect(asked).toEqual(['need_help', 'working_on_it']);
    answers[1]!({ kind: 'applied', before: null, after: 'working_on_it' });
    await tui.see('Setting', { gone: true });
    expect(asked).toHaveLength(2);
  });

  test('quitting sends the last choice and says what did not go through', async () => {
    const asked: string[] = [];
    const answers: ((outcome: SetStatusOutcome) => void)[] = [];
    const tui = await start({
      setStatus: ({ trigger }) => {
        asked.push(trigger);
        return new Promise((resolve) => answers.push(resolve));
      },
    });
    await change(tui, 'Need help');
    await change(tui, 'Ready for feedback');
    await tui.press('escape', 'q');
    await tui.done;
    const lines: string[] = [];
    const finished = finishWrites((line) => lines.push(line));
    answers[0]!({ kind: 'applied', before: null, after: 'need_help' });
    await Bun.sleep(20);
    expect(asked).toEqual(['need_help', 'ready_for_feedback']);
    answers[1]!({ kind: 'refused', before: 'need_help' });
    await finished;
    expect(lines).toEqual(['FIT2004 T3: Dynamic programming report: OnTrack kept Need help']);
  });

  test('the selection stays with the task when its status moves it', async () => {
    const asked: string[] = [];
    const tui = await start({
      setStatus: async ({ task, trigger }) => {
        asked.push(task.title.slice(0, 2));
        return { kind: 'applied', before: null, after: trigger };
      },
    });
    // The first task, which nobody selected, goes behind the second.
    await tui.press('s', 'down', 'enter');
    await tui.settle();
    expect(titles(tui, SAMPLE_TASKS)[0]).toBe('Pair programming milestone');
    await tui.press('s', 'up', 'enter');
    await tui.settle();
    expect(asked).toEqual(['T3', 'T3']);
  });

  test('a change that worked needs no message', async () => {
    let answer: (outcome: SetStatusOutcome) => void = () => {};
    const tui = await start({ setStatus: () => new Promise((resolve) => (answer = resolve)) });
    await tui.press('down', 'down', 's', 'down', 'enter');
    expect(tui.text()).toContain('Setting Need help');
    const before = tui
      .text()
      .split('\n')
      .filter((line) => line === 'Need help').length;
    answer({ kind: 'applied', before: null, after: 'need_help' });
    await tui.see('Setting', { gone: true });
    expect(
      tui
        .text()
        .split('\n')
        .filter((line) => line === 'Need help'),
    ).toHaveLength(before);
  });

  test('a task that leaves the list leaves the next one selected', async () => {
    const tui = await start();
    await tui.press('down', 's', 'down', 'enter');
    await tui.settle();
    await tui.press('enter');
    expect(tui.text()).toContain('A2');
    expect(tui.text()).toContain('2 / 6');
  });

  test('from the page of a task that left the list, J goes on where it was', async () => {
    const tui = await start();
    await tui.press('down', 'enter', 's', 'down', 'enter');
    await tui.settle();
    expect(tui.text()).toContain('P2');
    expect(tui.text()).not.toContain('/ 6');
    await tui.press('j');
    expect(tui.text()).toContain('2 / 6');
    expect(tui.text()).toContain('A2');
  });
});

describe('a task', () => {
  test('shows what the student needs to know', async () => {
    const tui = await start();
    await tui.press('enter');
    await tui.see('Uploaded Aug 10');
    for (const text of ['Tomorrow', 'FIT2004', 'Explain the recurrence', 'Report', 'Source code'])
      expect(tui.text()).toContain(text);
  });

  test('opens a prerequisite', async () => {
    const tui = await start();
    await tui.press('enter');
    await tui.see('Do first');
    // It is done, and the tick says so.
    expect(tui.text()).not.toContain('Must be');
    await look();
    await tui.click('Divide and conquer');
    expect(tui.text()).toContain('T2');
    expect(tui.text()).not.toContain('Do first');
  });

  test('says how far a prerequisite has to be while it is not there yet', async () => {
    const homework = SAMPLE_TASKS.find((task) => task.title.startsWith('H1'))!;
    const tui = await start({
      load: loads(SAMPLE_TASKS.map((task) => ({ ...task, projectId: 1 }))),
      extras: {
        ...sampleExtras,
        prerequisites: async () => ({
          kind: 'ok',
          value: [
            { taskDefinitionId: homework.taskDefinitionId, requiredStatus: 'ready_for_feedback' },
          ],
        }),
      },
    });
    await tui.press('enter');
    await tui.see('Must be ready for feedback');
    expect(tui.text()).toContain('Code reading homework');
  });

  test('the second click of a double click presses nothing on the page', async () => {
    let read = 0;
    const tui = await start({
      extras: {
        ...sampleExtras,
        downloadTaskPdf: async (task) => {
          read += 1;
          return sampleExtras.downloadTaskPdf(task);
        },
      },
    });
    await tui.click('Dynamic programming report');
    for (const label of ['Task sheet', 'Upload files', 'Status', 'Divide and conquer']) {
      await tui.click(label);
    }
    expect(read).toBe(0);
    expect(tui.text()).toContain('1 / 7');
    await look();
    await tui.click('Task sheet');
    expect(read).toBe(1);
  });

  test('what can be done stays in sight while the text scrolls', async () => {
    const tui = await start();
    await tui.press('enter');
    const scrolls = (text: string) => tui.styles(text).some((style) => style.overflow === 'scroll');
    expect(scrolls('Dynamic programming report')).toBe(true);
    expect(scrolls('Upload files')).toBe(false);
  });

  test('names a prerequisite that is not among the tasks by its number', async () => {
    const tui = await start({
      extras: {
        ...sampleExtras,
        prerequisites: async () => ({
          kind: 'ok',
          value: [{ taskDefinitionId: 77, requiredStatus: 'unknown' }],
        }),
      },
    });
    await tui.press('enter');
    await tui.see('Task 77');
    expect(tui.text()).not.toContain('Must be');
  });

  test('downloads say where the file went', async () => {
    const tui = await start();
    await tui.press('enter', 'd');
    await tui.see('Saved /tmp/T3.pdf');
    await tui.press('r');
    await tui.see('This task has no resources');
    await tui.press('p');
    await tui.see('Saved /tmp/mine.pdf');
  });

  test('a file in the home folder is shown from there, and its name is never cut', async () => {
    const tui = await start({
      extras: {
        ...sampleExtras,
        downloadTaskPdf: async () => ({
          kind: 'ok',
          value: { path: `${homedir()}/é/T3.pdf`, bytes: 1 },
        }),
      },
    });
    await tui.press('d');
    await tui.see('Saved ~/é/T3.pdf');
    const [text] = tui.styles('Saved ~/é/T3.pdf');
    expect(text!.ellipsis).toMatchObject({ range: [6, 11], at: 'start' });
  });

  test('a failed download says why', async () => {
    const tui = await start({
      extras: {
        ...sampleExtras,
        downloadTaskPdf: async () => ({ kind: 'error', message: 'There is no task sheet' }),
        downloadResources: () => Promise.reject(new Error('disk full')),
      },
    });
    await tui.press('d');
    await tui.see('There is no task sheet');
    await tui.press('r');
    await tui.see('disk full');
  });

  test('a download without a session sends the student to sign in', async () => {
    const tui = await start({
      extras: { ...sampleExtras, downloadTaskPdf: async () => ({ kind: 'auth_required' }) },
    });
    await tui.press('enter', 'd');
    await tui.see('Your session expired');
  });

  test('the submission can only be downloaded once its PDF is ready', async () => {
    const tui = await start({
      extras: {
        ...sampleExtras,
        submissionStatus: async () => ({
          kind: 'ok',
          value: {
            pdfState: 'unavailable',
            submissionObserved: false,
            submissionDate: null,
            taskStatus: null,
          },
        }),
      },
    });
    await tui.press('enter');
    await tui.see('None yet');
    expect(tui.text()).not.toContain('My submission');
    await tui.press('p');
    expect(tui.text()).not.toContain('Downloading');
  });

  test('details that cannot be read are asked for again the next time', async () => {
    let asked = 0;
    const tui = await start({
      extras: {
        ...sampleExtras,
        submissionStatus: async (task) => {
          asked += 1;
          return asked === 1
            ? { kind: 'error', message: 'timed out' }
            : sampleExtras.submissionStatus(task);
        },
      },
    });
    await tui.press('enter');
    await tui.see('Unknown');
    await tui.press('escape', 'enter');
    await tui.see('Uploaded Aug 10');
    await tui.press('escape', 'enter');
    expect(asked).toBe(2);
  });
});

describe('menus and dialogs', () => {
  test('the command menu takes the keyboard and finds a task', async () => {
    const tui = await start();
    await tui.press('ctrl+k');
    await tui.type('shortest');
    await tui.press('enter');
    await tui.see('T4');
    expect(tui.text()).toContain('Upload files');
  });

  test('the page gets no keys while a menu is open', async () => {
    const tui = await start();
    await tui.press('ctrl+k', 'q', 'escape', 'enter');
    expect(tui.engine.stopped).toBe(false);
    expect(tui.text()).toContain('1 / 7');
    await tui.press('s', 'j', 'escape', 'escape');
    await tui.press('enter');
    expect(tui.text()).toContain('1 / 7');
  });

  test('a second Enter or click does not choose from a menu that has just opened', async () => {
    const asked: string[] = [];
    const tui = await start({
      setStatus: async ({ trigger }) => {
        asked.push(trigger);
        return { kind: 'applied', before: null, after: trigger };
      },
    });
    await tui.press('ctrl+k');
    await tui.type('change');
    await tui.press('enter', 'enter', 'enter');
    await tui.click('Assess in portfolio');
    expect(asked).toEqual([]);
    expect(tui.text()).toContain('Assess in portfolio');
    await look();
    await tui.press('enter');
    expect(asked).toEqual(['working_on_it']);
  });

  test('moving the pointer to another row is looking at the menu', async () => {
    let asked = 0;
    const tui = await start({
      setStatus: async ({ trigger }) => {
        asked += 1;
        return { kind: 'applied', before: null, after: trigger };
      },
    });
    await tui.press('s');
    await tui.hover('Need help');
    await tui.click('Need help');
    expect(asked).toBe(0);
    await tui.hover('Ready for feedback');
    await tui.click('Ready for feedback');
    expect(asked).toBe(1);
  });

  test('Enter runs what is highlighted when a command appears above it', async () => {
    let answer: (
      value: Awaited<ReturnType<typeof sampleExtras.submissionStatus>>,
    ) => void = () => {};
    const tui = await start({
      extras: {
        ...sampleExtras,
        submissionStatus: () => new Promise((resolve) => (answer = resolve)),
      },
    });
    await tui.press('enter', 'ctrl+k', 'down', 'down', 'down');
    expect(tui.text()).not.toContain('My submission');
    answer(await sampleExtras.submissionStatus(SAMPLE_TASKS[0]!));
    await tui.see('My submission');
    await tui.press('enter');
    expect(tui.text()).toContain('Assess in portfolio');
    expect(tui.text()).not.toContain('Search or run a command');
  });

  test('the menu wraps around both ends', async () => {
    const tui = await start();
    await tui.press('ctrl+k', 'up', 'down', 'enter');
    // The first command is the upload of the selected task.
    await tui.see(/upload/iu);
    expect(tui.text()).not.toContain('Search or run a command');
  });

  test('says when nothing is found, and Enter then does nothing', async () => {
    const tui = await start();
    await tui.press('ctrl+k');
    await tui.type('zzz');
    expect(tui.text()).toContain('Nothing found');
    await tui.press('enter', 'down', 'up');
    expect(tui.text()).toContain('Nothing found');
    await tui.press('ctrl+k');
    expect(tui.text()).toContain('Dynamic programming report');
  });

  test('changes the view and the unit where there is no sidebar', async () => {
    const tui = await start({}, { width: 540 });
    expect(tui.text()).not.toContain('Submitted');
    await tui.press('ctrl+k', 'down');
    await tui.click('Submitted');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Algorithm design workbook', 'Class diagram']);
    await tui.press('ctrl+k', 'down');
    await tui.click('FIT1045');
    expect(titles(tui, SAMPLE_TASKS)).toEqual(['Algorithm design workbook']);
    await tui.press('ctrl+k', 'down');
    await tui.click('All units');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(2);
  });

  test('the theme switches both ways', async () => {
    const tui = await start();
    for (const name of ['Light theme', 'Dark theme', 'Light theme']) {
      await tui.press('ctrl+k', 'down');
      await tui.click(name);
    }
    await tui.press('ctrl+k');
    expect(tui.text()).toContain('Dark theme');
  });

  test('Enter in the status menu never puts a returned task back to not started', async () => {
    const tui = await start();
    await tui.press('s', 'down', 'up', 'enter');
    await tui.see('Working on it');
    expect(tui.text()).not.toContain('Setting Not started');
  });

  test('the upload keeps its task while the list changes under it', async () => {
    let answer: (state: LoadState) => void = () => {};
    let calls = 0;
    const tui = await start({
      load: () =>
        calls++ === 0
          ? Promise.resolve(ready(SAMPLE_TASKS))
          : new Promise((resolve) => (answer = resolve)),
    });
    await tui.press('ctrl+r', 'u');
    answer(ready(SAMPLE_TASKS.slice(1)));
    await tui.settle();
    expect(tui.text()).toContain('FIT2004 T3');
    await tui.press('escape');
    expect(titles(tui, SAMPLE_TASKS)).toHaveLength(6);
  });
});

describe('an upload on its way', () => {
  const lost = new AgentProtocolError({ code: 'IDEMPOTENCY_OUTCOME_UNKNOWN', summary: 'unknown' });
  /** Sends the files of the selected task, and gives back how the test answers. */
  const send = async (change: Partial<Services>, before: (tui: Driver) => Promise<void>) => {
    let refuse: (error: Error) => void = () => {};
    const tui = await start({
      submit: {
        inspect: async () => ({ size: 1 }),
        run: () => new Promise((_, reject) => (refuse = reject)),
      },
      ...change,
    });
    await before(tui);
    await tui.press('u');
    await tui.type('a');
    await tui.press('tab');
    await tui.type('b');
    await tui.press('enter');
    await tui.see('Back');
    await look();
    await tui.press('enter');
    await tui.see('Uploading');
    return { tui, refuse: () => refuse(lost) };
  };
  const endsWell = async ({ tui, refuse }: Awaited<ReturnType<typeof send>>) => {
    expect(tui.text()).toContain('Uploading');
    refuse();
    await tui.see('Upload not confirmed');
    await look();
    await tui.press('enter');
    await tui.see('Sign in to Ontrack');
    expect(tui.text()).not.toContain('Upload not confirmed');
  };

  test('shows its outcome after a refresh has found the session to be over', async () => {
    let answer: (state: LoadState) => void = () => {};
    let calls = 0;
    const upload = await send(
      {
        load: () =>
          calls++ === 0
            ? Promise.resolve(ready(SAMPLE_TASKS))
            : new Promise((resolve) => (answer = resolve)),
      },
      (tui) => tui.press('ctrl+r'),
    );
    answer({ kind: 'auth_required' });
    await upload.tui.see('Your session expired', { gone: true });
    await upload.tui.settle();
    await endsWell(upload);
    // The list of a session that is over is not asked for.
    expect(calls).toBe(2);
  });

  test('shows its outcome after another request has found the session to be over', async () => {
    let answer: (value: { kind: 'auth_required' }) => void = () => {};
    const upload = await send(
      {
        extras: {
          ...sampleExtras,
          downloadTaskPdf: () => new Promise((resolve) => (answer = resolve)),
        },
      },
      (tui) => tui.press('d'),
    );
    answer({ kind: 'auth_required' });
    await upload.tui.settle();
    await endsWell(upload);
  });
});

describe('signing out', () => {
  const signOut = async (tui: Driver) => {
    await tui.press('ctrl+k', 'down');
    await tui.click('Sign out');
    expect(tui.text()).toContain('Sign out of Ontrack?');
    // The same press again is not an answer.
    await tui.press('enter');
    await tui.click('Sign out');
    expect(tui.text()).toContain('Sign out of Ontrack?');
    await look();
  };

  test('asks first, and Escape stays', async () => {
    let calls = 0;
    const tui = await start({
      auth: {
        ...sampleAuth,
        logout: async () => {
          calls += 1;
          return { remoteSignOutFailed: false };
        },
      },
    });
    await signOut(tui);
    await tui.press('escape');
    expect(tui.text()).toContain('Dynamic programming report');
    expect(calls).toBe(0);
    await signOut(tui);
    await tui.press('enter');
    await tui.see('Sign in to Ontrack');
    expect(tui.text()).not.toContain('Signing out');
    expect(calls).toBe(1);
    expect(tui.text()).not.toContain('Dynamic programming report');
  });

  test('says when only this computer was signed out', async () => {
    const tui = await start({
      auth: { ...sampleAuth, logout: async () => ({ remoteSignOutFailed: true }) },
    });
    await signOut(tui);
    await tui.press('enter');
    await tui.see('Signed out here, but OnTrack did not confirm it');
  });

  test('a failure is never shown as signed out, and its details stay private', async () => {
    const tui = await start({
      auth: { ...sampleAuth, logout: () => Promise.reject(new Error('private detail')) },
    });
    await signOut(tui);
    await tui.press('enter');
    await tui.see('Signing out did not finish');
    expect(tui.text()).not.toContain('private detail');
    expect(tui.text()).toContain('Dynamic programming report');
  });
});

describe('leaving', () => {
  test('Q quits from the list but not from a task', async () => {
    const tui = await start();
    await tui.press('enter', 'q');
    expect(tui.engine.stopped).toBe(false);
    await tui.press('escape', 'q');
    await tui.done;
    expect(tui.engine.stopped).toBe(true);
  });

  for (const [where, ...keys] of [
    ['the list'],
    ['the search', '/', 'a'],
    ['a menu', 'ctrl+k'],
    ['a dialog', 'u'],
  ] as const) {
    test(`Ctrl+C quits from ${where}`, async () => {
      const tui = await start();
      await tui.press(...keys, 'ctrl+c');
      await tui.done;
      expect(tui.engine.stopped).toBe(true);
    });
  }
});

describe('what a terminal can hold', () => {
  test('a character marks what is selected where only text is drawn', async () => {
    const tui = await start({}, { renderer: 'cells' });
    const marked = () => {
      const lines = tui.text().split('\n');
      return lines.flatMap((line, at) => (line === '▌' ? [lines[at + 1]] : []));
    };
    expect(marked()).toEqual(['Active', 'T3']);
    await tui.press('down');
    expect(marked()).toEqual(['Active', 'P2']);
    await tui.press('s');
    expect(marked()).toEqual(['Need help']);
    await tui.press('down');
    expect(marked()).toEqual(['Ready for feedback']);
  });

  test('a code has room for as many characters as the longest one', async () => {
    const width = async (...codes: string[]) => {
      open?.stop();
      const tui = await start({
        load: loads(
          codes.map((code) =>
            sampleTask({ unit: 'FIT1045', title: `${code}: Name`, status: 'not_started' }),
          ),
        ),
      });
      return tui.styles(codes[0]!)[1]!.width;
    };
    expect(await width('T1')).toBe(18);
    expect(await width('T1', 'PORTFOLIO-12')).toBe(108);
  });

  for (const renderer of ['kitty', 'cells'] as const) {
    test(`everything opens at 30 by 10 in ${renderer}`, async () => {
      const tui = await start({}, { width: 270, height: 180, renderer });
      expect(tui.text()).toContain('Dynamic programming report');
      await tui.press('enter');
      await tui.see('Uploaded Aug 10');
      await tui.press(' ', 'pagedown', 'pageup', 's', 'escape', 'ctrl+k', 'escape', 'u', 'escape');
      await tui.press('escape', '/');
      await tui.type('log');
      expect(titles(tui, SAMPLE_TASKS)).toEqual(['Refactoring log']);
    });
  }

  test('a resize keeps the open task and brings the sidebar and back', async () => {
    const tui = await start({}, { width: 540 });
    await tui.press('down', 'enter');
    await tui.resize(1350, 828);
    expect(tui.text()).toContain('alice.zhang');
    expect(tui.text()).toContain('2 / 7');
    await tui.resize(270, 180);
    expect(tui.text()).not.toContain('alice.zhang');
    expect(tui.text()).toContain('Pair programming milestone');
  });

  test('says when the next sign-in is due, with and without the sidebar', async () => {
    const soon = new Date(Date.now() + 5.5 * 3_600_000).toISOString();
    const tui = await start({ load: loads(SAMPLE_TASKS, soon) });
    expect(tui.text()).toContain('Sign in again in 5 h');
    await tui.resize(720, 500);
    expect(tui.text()).toContain('Sign in again in 5 h');
  });

  test('300 tasks', async () => {
    const tasks = Array.from({ length: 300 }, (_, at) =>
      sampleTask({
        unit: 'FIT1045',
        title: `P${at}: Task ${at}`,
        status: 'not_started',
        dueInDays: at,
      }),
    );
    const tui = await start({ load: loads(tasks) });
    await tui.press('up', 'enter');
    expect(tui.text()).toContain('1 / 300');
    await tui.press('escape', '/');
    await tui.type('task 299');
    await tui.press('enter');
    expect(tui.text()).toContain('P299');
  });

  test('titles in any script, and long ones, are shown whole', async () => {
    const names = [
      '动态规划报告：最长公共子序列',
      '🎉 Party 👩‍👩‍👧‍👦 planner',
      'Long '.repeat(80).trim(),
    ];
    const tui = await start({
      load: loads(
        names.map((name, at) =>
          sampleTask({ unit: 'FIT1045', title: `T${at}: ${name}`, status: 'not_started' }),
        ),
      ),
    });
    for (const name of names) expect(tui.text()).toContain(name);
    await tui.press('/');
    await tui.type('动态');
    await tui.press('enter');
    expect(tui.text()).toContain('1 / 1');
  });

  test('nothing the server sends can reach the terminal as a command', async () => {
    const evil = '\u001B]0;gotcha\u0007\u001B[2JRed\u001B[31m\u0000\u0008\u202E';
    const tui = await start({
      load: async () => ({
        kind: 'ready',
        identity: { username: `alice${evil}` } as never,
        signInDueAt: null,
        tasks: [
          sampleTask({
            unit: `FIT${evil}`,
            title: `T1: Two\r\nlines${evil}`,
            status: 'not_started',
            description: `First\n\nSecond${evil}`,
            uploadRequirements: [{ key: 'a', name: `Report${evil}` }],
          }),
        ],
      }),
      extras: {
        ...sampleExtras,
        downloadTaskPdf: async () => ({ kind: 'error', message: `No${evil}` }),
      },
    });
    const clean = () => {
      expect(tui.text()).not.toMatch(/[^\P{Cc}\n]|\u202E/u);
      expect(tui.text()).not.toContain('gotcha');
    };
    clean();
    expect(tui.text()).toContain('Two linesRed');
    await tui.press('enter', 'd');
    await tui.see('NoRed');
    expect(tui.text()).toContain('First\n\nSecondRed');
    clean();
    await tui.press('ctrl+k');
    clean();
  });
});

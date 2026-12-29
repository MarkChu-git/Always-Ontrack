/** Answers that arrive late, in the wrong order, or after the student has gone. */
import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import { REFRESH_COOKIE_PERSISTENCE_DIAGNOSTIC } from '../src/lib/auth-diagnostic';
import { App } from '../src/tui/app';
import type { LoadState } from '../src/tui/data';
import type { SetStatusOutcome } from '../src/tui/status';
import { useStore, type Services, type Store } from '../src/tui/store';
import type { ExtrasResult, SubmissionStatusInfo } from '../src/tui/task-extras';
import type { TuiTask } from '../src/tui/tasks';
import { finishWrites } from '../src/tui/writes';
import { drive, type Driver } from './support/tui-driver';
import {
  SAMPLE_TASKS,
  loads,
  sampleAuth,
  sampleExtras,
  sampleServices,
} from './support/tui-fixtures';

/** Real turns of the event loop, also while the timers are fake. */
const immediate = setImmediate;
async function turns(count = 20): Promise<void> {
  for (let turn = 0; turn < count; turn += 1) {
    await new Promise<void>((resolve) => void immediate(resolve));
  }
}

let open: Driver | undefined;
beforeEach(() => void jest.useFakeTimers());
afterEach(() => {
  open?.stop();
  jest.useRealTimers();
});

const [first, second] = SAMPLE_TASKS as readonly [TuiTask, TuiTask];

const ready = (tasks: readonly TuiTask[] = SAMPLE_TASKS): LoadState => ({
  kind: 'ready',
  identity: { username: 'alice.zhang' } as never,
  signInDueAt: null,
  tasks: [...tasks],
});

/** A service whose every answer the test gives by hand. */
function held<T>() {
  const calls: { answer: (value: T) => void; fail: (error: Error) => void }[] = [];
  const call = () =>
    new Promise<T>((answer, fail) => {
      calls.push({ answer, fail });
    });
  return { call, calls };
}

function Probe({ services, seen }: { services: Services; seen: (store: Store) => void }) {
  seen(useStore(services));
  return null;
}

async function store(change: Partial<Services> = {}): Promise<() => Store> {
  let now: Store | undefined;
  const services = sampleServices(change);
  open = drive(<Probe services={services} seen={(store) => (now = store)} />);
  await turns();
  return () => now!;
}

const tasksOf = ({ state }: Store) => (state.kind === 'ready' ? state.tasks : []);
const submission = (change: Partial<SubmissionStatusInfo> = {}) =>
  ({
    kind: 'ok',
    value: {
      pdfState: 'ready',
      submissionObserved: true,
      submissionDate: null,
      taskStatus: null,
      ...change,
    },
  }) satisfies ExtrasResult<SubmissionStatusInfo>;

describe('loading', () => {
  test('only the newest load counts', async () => {
    const load = held<LoadState>();
    const now = await store({ load: load.call });
    void now().refresh();
    load.calls[1]!.answer(ready([first]));
    await turns();
    load.calls[0]!.answer(ready([second]));
    await turns();
    expect(tasksOf(now())).toEqual([first]);
    expect(now().refreshing).toBe(false);
  });

  test('a load that ends after signing out changes nothing', async () => {
    const load = held<LoadState>();
    const now = await store({ load: load.call });
    load.calls[0]!.answer(ready());
    await turns();
    void now().refresh();
    await now().signOut();
    await turns();
    load.calls[1]!.answer(ready());
    await turns();
    expect(now().state.kind).toBe('auth_required');
    expect(now().refreshing).toBe(false);
  });

  test('refreshes by itself after five minutes', async () => {
    let loaded = 0;
    open = drive(
      <App
        {...sampleServices({
          load: async () => {
            loaded += 1;
            return ready();
          },
        })}
      />,
    );
    await turns();
    jest.advanceTimersByTime(4 * 60_000);
    await turns();
    expect(loaded).toBe(1);
    jest.advanceTimersByTime(60_000);
    await turns();
    expect(loaded).toBe(2);
  });

  test('does not refresh by itself while something is open above the page', async () => {
    let loaded = 0;
    open = drive(
      <App
        {...sampleServices({
          load: async () => {
            loaded += 1;
            return loaded === 1 ? ready() : { kind: 'auth_required' };
          },
        })}
      />,
    );
    await turns();
    const key = (name: string) => ({
      type: 'key',
      key: name,
      kind: 'press',
      text: name.length === 1 ? name : undefined,
      mods: { shift: false, alt: false, ctrl: false, super: false },
    });
    open.engine.emit(key('u'));
    await turns();
    jest.advanceTimersByTime(20 * 60_000);
    await turns();
    expect(loaded).toBe(1);
    expect(open.text()).toContain('Upload files');
    open.engine.emit(key('escape'));
    await turns();
    expect(loaded).toBe(2);
    expect(open.text()).toContain('Your session expired');
  });

  test('does not load by itself while the student is signing in', async () => {
    let loaded = 0;
    open = drive(
      <App
        {...sampleServices({
          load: async () => {
            loaded += 1;
            return { kind: 'auth_required' };
          },
        })}
      />,
    );
    await turns();
    jest.advanceTimersByTime(20 * 60_000);
    await turns();
    expect(loaded).toBe(1);
  });
});

describe('writing', () => {
  test('a load that began before a change is done again', async () => {
    const load = held<LoadState>();
    const write = held<SetStatusOutcome>();
    const now = await store({ load: load.call, setStatus: write.call });
    load.calls[0]!.answer(ready());
    await turns();
    void now().changeStatus(first, 'need_help');
    void now().refresh();
    write.calls[0]!.answer({ kind: 'applied', before: null, after: 'need_help' });
    await turns();
    load.calls[1]!.answer(ready());
    await turns();
    expect(tasksOf(now())[0]!.statusRaw).toBe('need_help');
    expect(now().refreshing).toBe(true);
    load.calls[2]!.answer(ready([{ ...first, statusRaw: 'complete' }]));
    await turns();
    expect(tasksOf(now())[0]!.statusRaw).toBe('complete');
  });

  test('an answer from an earlier session cannot end the new one', async () => {
    const write = held<SetStatusOutcome>();
    const file = held<ExtrasResult<never>>();
    const now = await store({
      setStatus: write.call,
      extras: { ...sampleExtras, downloadTaskPdf: file.call },
    });
    void now().changeStatus(first, 'need_help');
    void now().download('taskPdf', first);
    await now().signOut();
    await now().refresh();
    await turns();
    write.calls[0]!.answer({ kind: 'auth_required' });
    file.calls[0]!.answer({ kind: 'auth_required' });
    await turns();
    expect(now().state.kind).toBe('ready');
    expect(now().notice).toBeNull();
    void now().changeStatus(first, 'need_help');
    expect(write.calls).toHaveLength(2);
  });

  const writes = async () => {
    const write = held<SetStatusOutcome>();
    const sent: string[] = [];
    const now = await store({
      setStatus: (input) => {
        sent.push(`${input.task.statusRaw} -> ${input.trigger}`);
        return write.call();
      },
    });
    const from = tasksOf(now())[0]!;
    return { now, write, sent, from, was: from.statusRaw as 'not_started' };
  };

  test('going back to the old status before the answer is sent as well', async () => {
    const { now, write, sent, from, was } = await writes();
    void now().changeStatus(from, 'working_on_it');
    void now().changeStatus(from, was);
    write.calls[0]!.answer({ kind: 'applied', before: was, after: 'working_on_it' });
    await turns();
    expect(sent).toEqual([`${was} -> working_on_it`, `working_on_it -> ${was}`]);
  });

  test('a menu opened before the answer still changes what the task has now', async () => {
    const { now, write, sent, from, was } = await writes();
    void now().changeStatus(from, 'working_on_it');
    write.calls[0]!.answer({ kind: 'applied', before: was, after: 'working_on_it' });
    await turns();
    void now().changeStatus(from, was);
    expect(sent).toEqual([`${was} -> working_on_it`, `working_on_it -> ${was}`]);
  });

  test('the last choice is sent after the first was refused', async () => {
    const { now, write, sent, from, was } = await writes();
    void now().changeStatus(from, 'ready_for_feedback');
    void now().changeStatus(from, 'need_help');
    write.calls[0]!.answer({ kind: 'refused', before: was });
    await turns();
    expect(sent).toEqual([`${was} -> ready_for_feedback`, `${was} -> need_help`]);
  });

  test('without an answer the last choice waits, and the student is told', async () => {
    const { now, write, sent, from, was } = await writes();
    void now().changeStatus(from, 'working_on_it');
    void now().changeStatus(from, 'need_help');
    write.calls[0]!.fail(new Error('gone'));
    await turns();
    expect(sent).toEqual([`${was} -> working_on_it`]);
    expect(now().notice?.text).toContain('Need help was not sent');
  });

  test('quitting waits for a sign-out', async () => {
    const out = held<{ remoteSignOutFailed: boolean }>();
    const now = await store({ auth: { ...sampleAuth, logout: out.call } });
    void now().signOut();
    let isOver = false;
    const end = finishWrites(() => {}).then(() => {
      isOver = true;
    });
    await turns();
    expect(isOver).toBe(false);
    out.calls[0]!.answer({ remoteSignOutFailed: false });
    await end;
  });
});

describe('details', () => {
  test('are read once per task until the next load', async () => {
    let asked = 0;
    const now = await store({
      extras: {
        ...sampleExtras,
        submissionStatus: async () => {
          asked += 1;
          return submission();
        },
      },
    });
    now().readDetails(first);
    now().readDetails(first);
    await turns();
    expect(asked).toBe(1);
    await now().refresh();
    now().readDetails(first);
    await turns();
    expect(asked).toBe(2);
  });

  test('a failed read does not hide what was known', async () => {
    let fails = false;
    const now = await store({
      extras: {
        ...sampleExtras,
        submissionStatus: async () => (fails ? { kind: 'error', message: 'no' } : submission()),
      },
    });
    now().readDetails(first);
    await turns();
    fails = true;
    await now().refresh();
    now().readDetails(first);
    await turns();
    expect(now().submissions[first.id]).toEqual(submission().value);
  });

  test('a PDF on its way is asked about every five seconds, one question at a time', async () => {
    const status = held<ExtrasResult<SubmissionStatusInfo>>();
    open = drive(
      <App {...sampleServices({ extras: { ...sampleExtras, submissionStatus: status.call } })} />,
    );
    await turns();
    await turns();
    open.engine.emit({
      type: 'key',
      key: 'enter',
      kind: 'press',
      mods: { shift: false, alt: false, ctrl: false, super: false },
    });
    await turns();
    status.calls[0]!.answer(submission({ pdfState: 'processing' }));
    await turns();
    expect(open.text()).toContain('PDF on its way');
    jest.advanceTimersByTime(20_000);
    await turns();
    expect(status.calls).toHaveLength(2);
    // A failure in between does not end the wait.
    status.calls[1]!.answer({ kind: 'error', message: 'timed out' });
    await turns();
    jest.advanceTimersByTime(5000);
    await turns();
    status.calls[2]!.answer(submission());
    await turns();
    expect(open.text()).toContain('My submission');
    jest.advanceTimersByTime(60_000);
    await turns();
    expect(status.calls).toHaveLength(3);
  });

  test('a PDF asked about while files are on their way cannot take the upload away', async () => {
    let refuse: (error: Error) => void = () => {};
    let asked = 0;
    open = drive(
      <App
        {...sampleServices({
          extras: {
            ...sampleExtras,
            submissionStatus: async () => {
              asked += 1;
              return asked < 3 ? submission({ pdfState: 'processing' }) : { kind: 'auth_required' };
            },
          },
          submit: {
            inspect: async () => ({ size: 1 }),
            run: () => new Promise((_, reject) => (refuse = reject)),
          },
        })}
      />,
    );
    const press = async (key: string) => {
      open!.engine.emit({
        type: 'key',
        key,
        kind: 'press',
        text: key.length === 1 ? key : undefined,
        mods: { shift: false, alt: false, ctrl: false, super: false },
      });
      await turns();
      jest.advanceTimersByTime(800);
      await turns();
    };
    await turns();
    // One status read as the page opens, one as the dialog does, and then the poll.
    for (const key of ['down', 'down', 'enter', 'u', 'a', 'enter', 'enter']) await press(key);
    expect(open.text()).toContain('Uploading');
    jest.advanceTimersByTime(5000);
    await turns();
    expect(asked).toBeGreaterThan(2);
    expect(open.text()).toContain('Uploading');
    refuse(new Error('disk full'));
    await turns();
    expect(open.text()).toContain('disk full');
  });

  test('after an upload the task and the list are read again', async () => {
    let asked = 0;
    let loaded = 0;
    const now = await store({
      load: async () => {
        loaded += 1;
        return loaded === 1 ? ready() : { kind: 'error', message: 'fetch failed' };
      },
      extras: {
        ...sampleExtras,
        submissionStatus: async () => {
          asked += 1;
          return submission({ submissionObserved: asked > 1 });
        },
      },
    });
    now().readDetails(first);
    await turns();
    now().submitted(first);
    await turns();
    expect(loaded).toBe(2);
    expect(now().submissions[first.id]).toMatchObject({ submissionObserved: true });
  });
});

describe('notices', () => {
  test('go away in time, a problem later than the rest', async () => {
    const now = await store();
    now().say('Saved');
    await turns();
    jest.advanceTimersByTime(5000);
    await turns();
    expect(now().notice).toBeNull();
    now().say('Lost', 'problem');
    await turns();
    jest.advanceTimersByTime(5000);
    await turns();
    expect(now().notice?.text).toBe('Lost');
    jest.advanceTimersByTime(3000);
    await turns();
    expect(now().notice).toBeNull();
  });

  test('a warning about the session stays beside the next notice', async () => {
    const services = sampleServices({
      auth: {
        ...sampleAuth,
        logout: async (report) => {
          report?.(REFRESH_COOKIE_PERSISTENCE_DIAGNOSTIC);
          return { remoteSignOutFailed: false };
        },
      },
    });
    let now: Store | undefined;
    open = drive(<Probe services={services} seen={(store) => (now = store)} />);
    await turns();
    await now!.signOut();
    now!.say('Saved');
    await turns();
    expect(now!.notice?.text).toBe('Saved');
    expect(now!.warning).toBe(REFRESH_COOKIE_PERSISTENCE_DIAGNOSTIC.message);
    jest.advanceTimersByTime(8000);
    await turns();
    expect(now!.warning).toBeNull();
  });
});

test('nothing happens after the TUI is gone', async () => {
  const load = held<LoadState>();
  const write = held<SetStatusOutcome>();
  const status = held<ExtrasResult<SubmissionStatusInfo>>();
  let renders = 0;
  let now: Store | undefined;
  let loaded = false;
  open = drive(
    <Probe
      services={sampleServices({
        load: () => (loaded ? load.call() : ((loaded = true), loads(SAMPLE_TASKS)())),
        setStatus: write.call,
        extras: { ...sampleExtras, submissionStatus: status.call },
        auth: { ...sampleAuth, logout: () => Promise.reject(new Error('no')) },
      })}
      seen={(store) => {
        renders += 1;
        now = store;
      }}
    />,
  );
  await turns();
  const last = now!;
  void last.refresh();
  void last.changeStatus(first, 'need_help');
  last.readDetails(first);
  const stopWatching = last.watchPdf(first);
  await turns();
  open.stop();
  await open.done;
  await turns();
  stopWatching();
  const before = renders;
  load.calls[0]!.fail(new Error('aborted'));
  write.calls[0]!.answer({ kind: 'auth_required' });
  status.calls[0]!.answer({ kind: 'auth_required' });
  await last.signOut();
  jest.advanceTimersByTime(20 * 60_000);
  await turns();
  expect(renders).toBe(before);
  expect(load.calls).toHaveLength(1);
});

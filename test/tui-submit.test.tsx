import { afterEach, describe, expect, test } from 'bun:test';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { AgentProtocolError } from '../src/lib/agent-protocol';
import { resolveArtifactPath } from '../src/lib/artifact-safety';
import { OnTrackHttpError } from '../src/lib/auth';
import type { SubmissionUploadCompleted } from '../src/lib/submission-upload';
import { App } from '../src/tui/app';
import { SETTLE_MS } from '../src/tui/deliberate';
import { SubmitWizard } from '../src/tui/submit-wizard';
import type { SubmitActions, SubmitOutcome, SubmitRequest } from '../src/tui/submit';
import type { ExtrasResult, SubmissionStatusInfo } from '../src/tui/task-extras';
import type { TuiTask } from '../src/tui/tasks';
import { drive, type Driver } from './support/tui-driver';
import { SAMPLE_TASKS, sampleServices, sampleTask } from './support/tui-fixtures';

const FOLDER = '/home/alice/uni';
/** Long enough for the student to have seen what appeared. */
const READING_MS = SETTLE_MS + 50;

let open: Driver | undefined;
afterEach(() => open?.stop());

const status = (submissionObserved: boolean): ExtrasResult<SubmissionStatusInfo> => ({
  kind: 'ok',
  value: {
    pdfState: submissionObserved ? 'ready' : 'missing',
    submissionObserved,
    submissionDate: null,
    taskStatus: null,
  } as SubmissionStatusInfo,
});

const completed = (change: Partial<SubmissionUploadCompleted> = {}): SubmitOutcome => ({
  kind: 'completed',
  output: {
    command: 'submission upload',
    projectId: 1,
    unitCode: 'FIT2004',
    task: 'T3',
    taskDefinitionId: 1,
    operationId: 'op_1',
    state: 'succeeded',
    dryRun: false,
    confirmed: true,
    verification: 'observed',
    trigger: null,
    files: [],
    upload: { status: 'response_accepted' },
    comment: { status: 'not_requested' },
    ...change,
  },
});

function later<T>() {
  let settle!: { resolve: (value: T) => void; reject: (error: unknown) => void };
  const promise = new Promise<T>((resolve, reject) => {
    settle = { resolve, reject };
  });
  return { promise, ...settle };
}

/** The dialog alone, with a record of everything it asks for. */
async function start({
  task = {},
  loadStatus = async () => status(false),
  inspect,
  run = async () => completed(),
  size,
}: {
  task?: Partial<TuiTask>;
  loadStatus?: () => Promise<ExtrasResult<SubmissionStatusInfo>>;
  inspect?: SubmitActions['inspect'];
  run?: SubmitActions['run'];
  size?: Parameters<typeof drive>[1];
} = {}) {
  const inspected: string[] = [];
  const sent: SubmitRequest[] = [];
  const closed: boolean[] = [];
  const expired: true[] = [];
  open = drive(
    <SubmitWizard
      task={sampleTask({
        unit: 'FIT2004',
        title: 'T3: Dynamic programming report',
        status: 'not_started',
        ...task,
      })}
      loadStatus={loadStatus}
      submit={{
        inspect: async (path, allowExternal) => {
          inspected.push(path);
          if (inspect) return inspect(path, allowExternal);
          resolveArtifactPath(path, { root: FOLDER, allowExternal });
          return { size: 2048 };
        },
        run: async (request) => {
          sent.push(request);
          return run(request);
        },
      }}
      onClose={(uploaded) => closed.push(uploaded)}
      onAuthRequired={() => expired.push(true)}
    />,
    size,
  );
  await open.settle();
  return { tui: open, inspected, sent, closed, expired };
}

/** Confirm, once the student has read what is about to be sent. */
async function upload(tui: Driver) {
  await tui.press('up');
  await tui.click('Upload');
}

/** Fill in the only file and go on to the confirmation. */
async function confirmation(options: Parameters<typeof start>[0] = {}) {
  const shown = await start(options);
  await shown.tui.paste('report.pdf');
  await shown.tui.press('enter');
  await shown.tui.see('Back');
  return shown;
}

const TWO_SLOTS = [
  { key: 'file0', name: 'Report' },
  { key: 'file1', name: 'Source code' },
];

describe('choosing files', () => {
  test('a task without listed files takes one evidence file', async () => {
    const { tui, sent } = await confirmation();
    expect(tui.text()).toContain('Evidence file');
    expect(tui.text()).toContain('2.0 KB');
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      mode: 'upload',
      files: [{ key: 'file0', path: 'report.pdf' }],
      allowExternalFile: false,
      trigger: 'ready_for_feedback',
      comment: undefined,
    });
  });

  test('Enter leads through the empty files before it goes on', async () => {
    const { tui, sent } = await start({ task: { uploadRequirements: TWO_SLOTS } });
    await tui.paste('report.pdf');
    await tui.press('enter');
    expect(tui.text()).not.toContain('This file is required');
    await tui.see('2.0 KB');
    await tui.type('main.py');
    await tui.press('enter');
    await tui.see('Back');
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent[0]?.files).toEqual([
      { key: 'file0', path: 'report.pdf' },
      { key: 'file1', path: 'main.py' },
    ]);
  });

  test('every file is needed', async () => {
    const { tui, inspected } = await start();
    await tui.type('  ');
    await tui.press('enter');
    await tui.see('This file is required');
    expect(inspected).toEqual([]);
    await tui.press('escape');
    expect(tui.text()).not.toContain('Back');
  });

  test('nine files with long names all arrive under their own key', async () => {
    const uploadRequirements = Array.from({ length: 9 }, (_, at) => ({
      key: `file${at}`,
      name: `Reflection ${at} with screenshots of the program and the output of the workshop tests`,
    }));
    const folder = 'reports/semester two/'.repeat(12);
    const { tui, sent } = await start({
      task: { uploadRequirements },
      size: { width: 540, height: 432, renderer: 'cells' },
    });
    for (let at = 0; at < 9; at += 1) {
      await tui.paste(`${folder}${at}.pdf`);
      await tui.press('enter');
    }
    await tui.see('Back');
    await tui.press('down', 'up');
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent[0]?.files).toEqual(
      uploadRequirements.map(({ key }, at) => ({ key, path: `${folder}${at}.pdf` })),
    );
  });

  test('arrows, Tab and clicks move between the fields', async () => {
    const { tui, sent } = await start({ task: { uploadRequirements: TWO_SLOTS } });
    await tui.press('down', 'down', 'down');
    await tui.type('one');
    await tui.press('tab');
    await tui.type('a');
    await tui.press('shift+tab');
    await tui.type(' two');
    await tui.click('Source code');
    await tui.type('b');
    await tui.press('up', 'up');
    await tui.type('c');
    await tui.click('Continue');
    await tui.see('Back');
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent[0]?.files.map((file) => file.path)).toEqual(['ac', 'b']);
    expect(sent[0]?.comment).toBe('one two');
  });

  test.each([
    ['File not found', Object.assign(new Error('ENOENT: /home/alice'), { code: 'ENOENT' })],
    [
      'You do not have permission to read this file',
      Object.assign(new Error('EACCES: /home/alice'), { code: 'EACCES' }),
    ],
  ])('says "%s" beside the file', async (message, error) => {
    const { tui, sent } = await start({ inspect: () => Promise.reject(error) });
    await tui.paste('report.pdf');
    await tui.press('enter');
    await tui.see(message);
    expect(tui.text()).not.toContain('/home/alice');
    expect(tui.text()).not.toContain('Allow files');
    expect(sent).toEqual([]);
  });

  test('a problem with a file is shown without what must stay private', async () => {
    const { tui } = await start({
      inspect: () => Promise.reject(new Error('Cannot read, auth_token=abc123secret')),
    });
    await tui.paste('report.pdf');
    await tui.press('enter');
    await tui.see('Cannot read');
    expect(tui.text()).not.toContain('abc123secret');
  });

  test('a change to a file removes what was said about it', async () => {
    const { tui } = await start({
      inspect: (path) =>
        path === 'right.pdf'
          ? Promise.resolve({ size: 10 })
          : Promise.reject(Object.assign(new Error(), { code: 'ENOENT' })),
    });
    await tui.type('x');
    await tui.press('enter');
    await tui.see('File not found');
    await tui.press('backspace');
    expect(tui.text()).not.toContain('File not found');
    await tui.type('right.pdf');
    await tui.press('enter');
    await tui.see('10 B');
  });

  test('an edit while files are checked calls the check off', async () => {
    const answer = later<{ size: number }>();
    const { tui } = await start({ inspect: () => answer.promise });
    await tui.type('a');
    await tui.press('enter');
    await tui.type('b');
    answer.resolve({ size: 1 });
    await tui.settle();
    expect(tui.text()).not.toContain('Back');
    await tui.press('enter');
    await tui.see('Back');
    expect(tui.text()).toContain('ab');
  });
});

describe('a click beside the dialog', () => {
  const beside = async (tui: Driver) => {
    await Bun.sleep(READING_MS);
    const shade = tui.engine.visible().find((node) => node.modal)!;
    tui.engine.emit({ type: 'click', x: 0, y: 0, targets: [shade.id] });
    await tui.settle();
  };

  test('closes it while nothing was entered', async () => {
    const { tui, closed } = await start();
    await beside(tui);
    expect(closed).toEqual([false]);
  });

  test.each(['a path', 'a comment'])('keeps %s', async (what) => {
    const { tui, closed } = await start();
    if (what === 'a comment') await tui.press('tab');
    await tui.type('x');
    await beside(tui);
    expect(closed).toEqual([]);
    await tui.press('escape');
    expect(closed).toEqual([false]);
  });

  test('keeps an outcome that is not known, or a refusal, on screen', async () => {
    for (const error of [
      new AgentProtocolError({ code: 'IDEMPOTENCY_OUTCOME_UNKNOWN', summary: 'unknown' }),
      new OnTrackHttpError(403, 'refused'),
    ]) {
      const { tui, closed } = await confirmation({ run: () => Promise.reject(error) });
      await upload(tui);
      await tui.see(/Upload (?:failed|not confirmed)/u);
      await beside(tui);
      expect(closed).toEqual([]);
      tui.stop();
    }
  });
});

describe('files outside the folder', () => {
  test('are refused until the student allows them, and only then is that offered', async () => {
    const { tui, sent } = await start();
    const offer = 'Allow files from other folders';
    await tui.press('ctrl+x');
    expect(tui.text()).not.toContain(offer);
    await tui.paste('/home/alice/Downloads/report.pdf');
    await tui.press('enter');
    await tui.see('outside the folder');
    expect(tui.text()).toContain(offer);
    await tui.press('ctrl+x');
    await tui.see('outside the folder', { gone: true });
    expect(tui.text()).toContain(offer);
    await tui.click(offer);
    await tui.see('outside the folder');
    await tui.click(offer);
    await tui.press('enter');
    await tui.see('Back');
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent[0]?.allowExternalFile).toBe(true);
  });
});

describe('pasted and dropped paths', () => {
  test.each([
    ["'/home/alice/uni/my report.pdf'", '/home/alice/uni/my report.pdf'],
    ["'/home/alice/uni/it'\\''s.pdf' ", "/home/alice/uni/it's.pdf"],
    ['"/home/alice/uni/my \\"best\\" report.pdf"', '/home/alice/uni/my "best" report.pdf'],
    ['/home/alice/uni/my\\ report\\ \\(1\\).pdf', '/home/alice/uni/my report (1).pdf'],
    ['file:///home/alice/uni/my%20report.pdf', '/home/alice/uni/my report.pdf'],
    ['~/report.pdf', join(homedir(), 'report.pdf')],
    // More than one reading, so nothing is changed.
    ["/home/alice/uni/it's.pdf", "/home/alice/uni/it's.pdf"],
    [
      "'/home/alice/uni/a.pdf' '/home/alice/uni/b.pdf'",
      "'/home/alice/uni/a.pdf' '/home/alice/uni/b.pdf'",
    ],
    ['/home/alice/uni/my\\ report v2.pdf', '/home/alice/uni/my\\ report v2.pdf'],
    ['file://server/share/report.pdf', 'file://server/share/report.pdf'],
    ["'half", "'half"],
  ])('%s is read as %s', async (pasted, path) => {
    const { tui, inspected } = await start({ inspect: async () => ({ size: 1 }) });
    await tui.paste(pasted);
    await tui.press('enter');
    await tui.see('Back');
    expect(inspected).toEqual([path]);
    expect(tui.text()).toContain(path);
  });
});

describe('what OnTrack already has', () => {
  test('files from before are replaced, and the student is told', async () => {
    const { tui, sent } = await confirmation({ loadStatus: async () => status(true) });
    expect(tui.text()).toContain('Replaces the files you uploaded before');
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent[0]?.mode).toBe('upload-new-files');
  });

  test.each([
    ['an error', async () => ({ kind: 'error', message: 'offline' }) as const],
    ['a failure', () => Promise.reject(new Error('offline'))],
  ])('%s means a first upload that may replace files', async (_, loadStatus) => {
    const { tui, sent } = await confirmation({ loadStatus });
    expect(tui.text()).toContain('Replaces any files you uploaded before');
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent[0]?.mode).toBe('upload');
  });

  test('a first upload says nothing about earlier files', async () => {
    const { tui } = await confirmation();
    expect(tui.text()).not.toContain('Replaces');
  });

  test('the confirmation waits for the answer', async () => {
    const answer = later<ExtrasResult<SubmissionStatusInfo>>();
    const { tui } = await start({ loadStatus: () => answer.promise });
    await tui.paste('report.pdf');
    await tui.press('enter', 'enter');
    expect(tui.text()).not.toContain('Back');
    answer.resolve(status(true));
    await tui.see('Replaces the files you uploaded before');
  });

  test('Escape gives up while OnTrack has not answered', async () => {
    const answer = later<ExtrasResult<SubmissionStatusInfo>>();
    const { tui, closed, expired } = await start({ loadStatus: () => answer.promise });
    await tui.press('escape');
    expect(closed).toEqual([false]);
    tui.stop();
    answer.resolve({ kind: 'auth_required' });
    await tui.settle();
    expect(expired).toEqual([]);
  });

  test('an ended session asks for a new sign-in', async () => {
    const { tui, expired } = await start({ loadStatus: async () => ({ kind: 'auth_required' }) });
    await tui.settle();
    expect(expired).toEqual([true]);
  });
});

describe('the status it will set', () => {
  test('follows the task, as OnTrack does for a first upload', async () => {
    const { tui, sent } = await confirmation({ task: { statusRaw: 'working_on_it' } });
    expect(tui.text()).toContain('Need help');
    await upload(tui);
    await tui.see('Uploaded');
    // Sent as it was shown: the task may have changed at OnTrack since.
    expect(sent[0]?.trigger).toBe('need_help');
  });

  test('is ready for feedback when files are replaced', async () => {
    const { tui, sent } = await confirmation({
      task: { statusRaw: 'working_on_it' },
      loadStatus: async () => status(true),
    });
    expect(tui.text()).toContain('Ready for feedback');
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent[0]?.trigger).toBe('ready_for_feedback');
  });

  test('goes between two statuses, and the one shown is sent', async () => {
    const { tui, sent } = await confirmation();
    expect(tui.text()).toContain('Ready for feedback');
    const first = tui.text();
    await tui.press('t');
    expect(tui.text()).toContain('Need help');
    await tui.click('Status');
    expect(tui.text()).toBe(first);
    await tui.type('T');
    await tui.click('Upload');
    await tui.see('Uploaded');
    expect(sent[0]?.trigger).toBe('need_help');
  });
});

describe('a task that is only assessed in the portfolio', () => {
  test('asks for the comment OnTrack needs before anything is sent', async () => {
    const { tui, sent } = await start({ task: { portfolioOnly: true } });
    expect(tui.text()).toContain('What do you want feedback on?');
    await tui.paste('report.pdf');
    await tui.press('enter');
    await tui.settle();
    expect(tui.text()).not.toContain('This task needs a comment');
    await tui.type(' ');
    await tui.press('enter');
    await tui.see('This task needs a comment');
    await tui.type('Part 2');
    expect(tui.text()).not.toContain('This task needs a comment');
    await tui.press('enter');
    await tui.see('Back');
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent[0]?.comment).toBe('Part 2');
  });

  test('needs none to ask for help, until the status is changed', async () => {
    const { tui, sent } = await confirmation({
      task: { portfolioOnly: true, statusRaw: 'working_on_it' },
    });
    expect(tui.text()).toContain('Need help');
    await tui.press('t');
    await upload(tui);
    await tui.see('This task needs a comment');
    // The way back to the status that needs none stays open.
    await tui.press('enter');
    await tui.see('Back');
    await tui.press('t');
    expect(tui.text()).toContain('Need help');
    expect(sent).toHaveLength(0);
    await upload(tui);
    await tui.see('Uploaded');
    expect(sent[0]).toMatchObject({ trigger: 'need_help', comment: undefined });
  });

  test('needs one when files are replaced, whatever the task says', async () => {
    const { tui } = await start({
      task: { portfolioOnly: true, statusRaw: 'working_on_it' },
      loadStatus: async () => status(true),
    });
    await tui.paste('report.pdf');
    await tui.press('enter', 'enter');
    await tui.see('This task needs a comment');
  });
});

describe('sending', () => {
  test('Escape goes back to the files, and each confirmation has its own key', async () => {
    const { tui, sent } = await confirmation({
      run: () => Promise.reject(new OnTrackHttpError(403, 'secret body')),
    });
    await tui.press('escape');
    await tui.see('Cancel');
    expect(tui.text()).toContain('report.pdf');
    await tui.click('Continue');
    await tui.see('Back');
    await upload(tui);
    await tui.see('OnTrack rejected the upload (403)');
    expect(tui.text()).not.toContain('secret body');
    await tui.press('r');
    await tui.click('Continue');
    await tui.see('Back');
    await upload(tui);
    await tui.see('Upload failed');
    const keys = sent.map((request) => request.idempotencyKey);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
    for (const key of keys) expect(key).toMatch(/^tui:[0-9a-f-]{36}$/u);
  });

  test('Enter pressed twice, or held, does not confirm what was not read', async () => {
    const { tui, sent } = await start();
    await tui.paste('report.pdf');
    await tui.press('enter', 'enter', 'enter', 'enter');
    await tui.see('Back');
    await tui.press('enter');
    expect(sent).toEqual([]);
    await Bun.sleep(READING_MS);
    await tui.press('enter', 'enter');
    await tui.see('Uploaded');
    // Nor does the second press close the answer unread.
    expect(tui.text()).toContain('report.pdf');
    expect(sent).toHaveLength(1);
  });

  test('a double click on Continue does not upload, nor one on Upload close the answer', async () => {
    const { tui, sent, closed } = await start();
    await tui.paste('report.pdf');
    await tui.click('Continue');
    await tui.see('Back');
    await tui.click('Upload');
    expect(sent).toEqual([]);
    await upload(tui);
    await tui.see('Uploaded');
    await tui.click('Close');
    expect(closed).toEqual([]);
    expect(sent).toHaveLength(1);
  });

  test('a double click on Back does not close the dialog', async () => {
    const { tui, closed } = await confirmation();
    await tui.click('Back');
    await tui.click('Cancel');
    expect(closed).toEqual([]);
    expect(tui.text()).toContain('report.pdf');
    await tui.type('x');
    await tui.click('Cancel');
    expect(closed).toEqual([false]);
  });

  test('is done once, whatever is pressed meanwhile', async () => {
    const answer = later<SubmitOutcome>();
    const { tui, sent, closed } = await confirmation({ run: () => answer.promise });
    await upload(tui);
    await tui.see('Uploading');
    await Bun.sleep(READING_MS);
    await tui.press('enter', 'escape', 't', 'r', 'escape');
    expect(tui.text()).toContain('Uploading');
    expect(closed).toEqual([]);
    expect(sent).toHaveLength(1);
    answer.resolve(completed());
    await tui.see('Uploaded');
    expect(sent).toHaveLength(1);
  });

  test('an answer after the dialog has gone changes nothing', async () => {
    const answer = later<SubmitOutcome>();
    const { tui, closed, expired } = await confirmation({ run: () => answer.promise });
    await upload(tui);
    await tui.see('Uploading');
    tui.stop();
    answer.resolve({ kind: 'auth_required' });
    await tui.settle();
    expect(expired).toEqual([]);
    expect(closed).toEqual([]);
  });

  test('an ended session asks for a new sign-in', async () => {
    for (const run of [
      async (): Promise<SubmitOutcome> => ({ kind: 'auth_required' }),
      () => Promise.reject(new OnTrackHttpError(419, 'expired')),
    ]) {
      const { tui, expired } = await confirmation({ run });
      await upload(tui);
      await tui.settle();
      expect(expired).toEqual([true]);
      tui.stop();
    }
  });
});

describe('what came of it', () => {
  test('uploaded: Enter closes it and the task is read again', async () => {
    const { tui, closed } = await confirmation();
    await upload(tui);
    await tui.see('Uploaded');
    expect(tui.text()).not.toContain('does not show');
    await Bun.sleep(READING_MS);
    await tui.press('enter');
    expect(closed).toEqual([true]);
  });

  test('uploaded, but not seen yet and without its comment', async () => {
    const { tui, sent } = await start({
      run: async () =>
        completed({
          verification: 'not_observed',
          comment: { status: 'skipped_until_submission_observed' },
        }),
    });
    await tui.paste('report.pdf');
    await tui.press('tab');
    await tui.type(' Look at part 2 ');
    await tui.press('enter');
    await tui.see('Back');
    expect(tui.text()).toContain('Look at part 2');
    await upload(tui);
    await tui.see('OnTrack accepted the files but does not show them yet');
    expect(tui.text()).toContain('The comment was not posted');
    expect(sent[0]?.comment).toBe('Look at part 2');
  });

  test('uploaded, but the comment failed', async () => {
    const { tui } = await confirmation({
      run: async () => completed({ comment: { status: 'failed' } }),
    });
    await upload(tui);
    await tui.see('The comment could not be posted');
    expect(tui.text()).not.toContain('does not show');
  });

  test('replayed: nothing was sent a second time', async () => {
    const { tui } = await confirmation({
      run: async () => ({ kind: 'replayed', operationId: 'op_1' }),
    });
    await upload(tui);
    await tui.see('already uploaded, so nothing was sent');
  });

  test('unknown: says so, shows the key and offers no second try', async () => {
    const { tui, sent, closed } = await confirmation({
      run: () =>
        Promise.reject(
          new AgentProtocolError({ code: 'IDEMPOTENCY_OUTCOME_UNKNOWN', summary: 'unknown' }),
        ),
    });
    await upload(tui);
    await tui.see('Upload not confirmed');
    expect(tui.text()).toContain('Check the task in OnTrack before you upload again');
    expect(tui.text()).toContain(sent[0]!.idempotencyKey);
    await tui.press('r', 't');
    expect(tui.text()).toContain('Upload not confirmed');
    expect(tui.text()).not.toContain('Back to files');
    await tui.press('escape');
    expect(sent).toHaveLength(1);
    // The files may have arrived, so the task is read again.
    expect(closed).toEqual([true]);
  });

  test('failed: says why without secrets or command-line advice', async () => {
    const { tui, closed } = await confirmation({
      run: () =>
        Promise.reject(new Error('A comment is needed, auth_token=abc123secret. Pass --comment.')),
    });
    await upload(tui);
    await tui.see('A comment is needed');
    expect(tui.text()).not.toContain('abc123secret');
    expect(tui.text()).not.toContain('--comment');
    await tui.press('escape');
    expect(closed).toEqual([false]);
  });
});

test('from the task list, an upload is followed by a fresh read of the tasks', async () => {
  let loads = 0;
  const sent: SubmitRequest[] = [];
  const services = sampleServices();
  open = drive(
    <App
      {...services}
      load={async () => {
        loads += 1;
        return {
          kind: 'ready',
          identity: { username: 'alice.zhang' } as never,
          signInDueAt: null,
          tasks: [...SAMPLE_TASKS],
        };
      }}
      submit={{
        inspect: async () => ({ size: 1 }),
        run: async (request) => {
          sent.push(request);
          return completed();
        },
      }}
    />,
  );
  await open.see('Active');
  await open.press('u');
  await open.see('FIT2004 T3');
  await open.paste('report.pdf');
  await open.press('enter');
  await open.paste('main.py');
  await open.press('enter');
  await open.see('Back');
  await upload(open);
  await open.see('Uploaded');
  await Bun.sleep(READING_MS);
  await open.click('Close');
  await open.see('Search', { gone: true });
  expect(sent[0]?.task.title).toBe('T3: Dynamic programming report');
  expect(loads).toBe(2);
});

/** Sample services for the TUI: a student with three units, and no network. */
import type { TuiAuthActions } from '../../src/tui/auth';
import type { TaskLoader } from '../../src/tui/data';
import type { Services } from '../../src/tui/store';
import type { TaskExtrasActions } from '../../src/tui/task-extras';
import type { TuiTask } from '../../src/tui/tasks';

type Sample = Partial<TuiTask> & Pick<TuiTask, 'unit' | 'title' | 'status'>;

let next = 0;
export function sampleTask(sample: Sample): TuiTask {
  next += 1;
  return {
    id: String(next),
    projectId: Number(sample.unit.replace(/\D/gu, '')),
    taskDefinitionId: 1000 + next,
    statusRaw: sample.status,
    due: 'Aug 21',
    dueInDays: 9,
    description: '',
    uploadRequirements: [],
    ...sample,
  };
}

export const SAMPLE_TASKS: readonly TuiTask[] = [
  sampleTask({
    unit: 'FIT2004',
    title: 'T3: Dynamic programming report',
    status: 'need_help',
    statusRaw: 'fix_and_resubmit',
    due: 'Aug 13',
    dueInDays: 1,
    description:
      'Explain the recurrence behind your solution, prove that it terminates, and measure it against the greedy version on the three data sets from the workshop.',
    uploadRequirements: [
      { key: 'file0', name: 'Report' },
      { key: 'file1', name: 'Source code' },
    ],
  }),
  sampleTask({
    unit: 'FIT1045',
    title: 'P2: Pair programming milestone',
    status: 'need_help',
    due: 'Aug 10',
    dueInDays: -2,
  }),
  sampleTask({
    unit: 'FIT1045',
    title: 'H1: Code reading homework',
    status: 'working_on_it',
    due: 'Aug 16',
    dueInDays: 4,
  }),
  sampleTask({
    unit: 'FIT2099',
    title: 'A2: Design rationale for the inventory system',
    status: 'working_on_it',
    due: 'Aug 14',
    dueInDays: 2,
  }),
  sampleTask({
    unit: 'FIT2004',
    title: 'T4: Shortest paths',
    status: 'not_started',
    due: 'Aug 28',
    dueInDays: 16,
  }),
  sampleTask({
    unit: 'FIT1045',
    title: 'P3: Portfolio draft',
    status: 'not_started',
    due: 'Sep 04',
    dueInDays: 23,
  }),
  sampleTask({
    unit: 'FIT2099',
    title: 'A3: Refactoring log',
    status: 'not_started',
    due: 'Sep 11',
    dueInDays: 30,
  }),
  sampleTask({
    unit: 'FIT1045',
    title: 'P1: Algorithm design workbook',
    status: 'ready_for_feedback',
    due: 'Aug 14',
    dueInDays: 2,
  }),
  sampleTask({
    unit: 'FIT2099',
    title: 'A1: Class diagram',
    status: 'assess_in_portfolio',
    statusRaw: 'discuss',
    due: 'Aug 09',
    dueInDays: -3,
  }),
  sampleTask({
    unit: 'FIT2004',
    title: 'T2: Divide and conquer',
    status: 'complete',
    due: 'Aug 02',
    dueInDays: -10,
  }),
  sampleTask({
    unit: 'FIT1045',
    title: 'L1: Lab test',
    status: 'complete',
    due: 'Aug 05',
    dueInDays: -7,
  }),
];

export const sampleAuth: TuiAuthActions = {
  pairingAvailable: true,
  login: () => new Promise(() => {}),
  logout: async () =>
    ({ remoteSignOutFailed: false }) as Awaited<ReturnType<TuiAuthActions['logout']>>,
};

export const sampleExtras: TaskExtrasActions = {
  prerequisites: async (task) => ({
    kind: 'ok',
    value: SAMPLE_TASKS.filter(
      (one) => one.title.startsWith('T2') && task.title.startsWith('T3'),
    ).map(({ taskDefinitionId }) => ({ taskDefinitionId, requiredStatus: 'complete' })),
  }),
  submissionStatus: async () => ({
    kind: 'ok',
    value: {
      pdfState: 'ready',
      submissionObserved: true,
      submissionDate: '2026-08-10',
      taskStatus: null,
    },
  }),
  downloadTaskPdf: async () => ({ kind: 'ok', value: { path: '/tmp/T3.pdf', bytes: 10 } }),
  downloadResources: async () => ({ kind: 'ok', value: null }),
  downloadSubmissionPdf: async () => ({ kind: 'ok', value: { path: '/tmp/mine.pdf', bytes: 10 } }),
};

/** A loader that answers with these tasks. */
export const loads =
  (tasks: readonly TuiTask[], signInDueAt: string | null = null): TaskLoader =>
  async () => ({
    kind: 'ready',
    identity: { username: 'alice.zhang' } as never,
    signInDueAt,
    tasks: [...tasks],
  });

export function sampleServices(change: Partial<Services> = {}): Services {
  return {
    auth: sampleAuth,
    load: loads(SAMPLE_TASKS),
    setStatus: async ({ task, trigger }) =>
      ({
        kind: 'applied',
        before: task.statusRaw ?? null,
        after: trigger,
      }) as never,
    extras: sampleExtras,
    submit: {
      inspect: async () => ({ size: 48_213 }),
      run: () => new Promise(() => {}),
    },
    ...change,
  };
}

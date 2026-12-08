/**
 * What an Agent pays to find its way around and read a student's work.
 * Run: bun run bench:tokens
 *
 * One loopback OnTrack with a 40-task unit, then the same session twice: the
 * way it was (every schema up front, full rows) and the way the index and
 * the shaping flags allow. Sizes are bytes of stdout, which is what the
 * model reads; the token column is bytes / 4, a rough guide only.
 * `test/agent-token-budget.test.ts` holds the lean session to a budget.
 */
import { startMockOnTrack } from '../../test/support/mock-ontrack.js';
import { runCli } from '../../test/support/cli.js';
import { cleanupTestHome, makeTestHome, seedTestSession } from '../../test/support/temp-home.js';

const TASKS = 40;
const definitions = Array.from({ length: TASKS }, (_, index) => ({
  id: 500 + index,
  abbreviation: `${'PCDH'[index % 4]}${Math.floor(index / 4) + 1}`,
  name: `Week ${Math.floor(index / 4) + 1} task ${index + 1}: design and implement the exercise`,
  target_grade: index % 4,
  start_date: '2026-07-27',
  target_date: `2026-${String(8 + Math.floor(index / 14)).padStart(2, '0')}-${String(1 + (index % 27)).padStart(2, '0')}`,
  due_date: `2026-${String(9 + Math.floor(index / 20)).padStart(2, '0')}-${String(1 + (index % 27)).padStart(2, '0')}`,
  upload_requirements: [{ key: 'file0', name: 'Report', type: 'document' }],
}));
const unit = {
  id: 55,
  code: 'FIT2099',
  name: 'Object oriented design and implementation',
  my_role: 'Student',
  allow_flexible_dates: true,
  active: true,
  task_definitions: definitions,
  tutorial_streams: [],
  tutorials: [],
};
const project = {
  id: 101,
  target_grade: 3,
  unit: { id: 55, code: unit.code, name: unit.name },
  unit_id: 55,
  tasks: definitions.slice(0, 30).map((definition, index) => ({
    id: 9000 + index,
    task_definition_id: definition.id,
    status: ['complete', 'complete', 'ready_for_feedback', 'working_on_it', 'not_started'][
      index % 5
    ],
    due_date: definition.due_date,
  })),
  tutorial_enrolments: [],
};

export interface Step {
  readonly label: string;
  readonly args: readonly string[];
  readonly bytes: number;
}

export interface SessionCost {
  readonly before: readonly Step[];
  readonly after: readonly Step[];
}

const INPUT = ['--input-json', JSON.stringify({ project_id: project.id })];

/** The two sessions: [label, arguments as they were, arguments now]. */
const SESSION: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  ['discover commands', ['agent', 'list', '--full'], ['agent', 'list']],
  [
    'list projects',
    ['agent', 'call', 'projects.list'],
    [
      'agent',
      'call',
      'projects.list',
      '--fields',
      'project_id,unit_code,target_grade',
      '--compact',
    ],
  ],
  [
    'list tasks',
    ['agent', 'call', 'tasks.list', ...INPUT],
    [
      'agent',
      'call',
      'tasks.list',
      ...INPUT,
      '--fields',
      'task_definition_id,abbreviation,status,due_date',
      '--compact',
    ],
  ],
  [
    'what is due next',
    ['agent', 'call', 'plan.show', ...INPUT],
    [
      'agent',
      'call',
      'plan.show',
      ...INPUT,
      '--fields',
      'abbreviation,status,target',
      '--limit',
      '10',
      '--compact',
    ],
  ],
];

export async function measureAgentSession(): Promise<SessionCost> {
  const json = (payload: unknown) => () => ({ json: payload });
  const mock = await startMockOnTrack({
    'GET /api/projects': json([project]),
    'GET /api/projects/101': json(project),
    'GET /api/units/55': json(unit),
    'GET /api/units/55/task_prerequisites': json([]),
    'GET /api/teaching_periods': json([]),
  });
  const home = await makeTestHome('ontrack-token-bench-');
  try {
    await seedTestSession(home, {
      baseUrl: mock.baseUrl,
      authToken: 'bench-token',
      expiresAt: '2099-01-01T00:00:00.000Z',
    });
    const run = async (label: string, args: readonly string[]): Promise<Step> => {
      const result = await runCli(args, { home: home.home, xdgConfigHome: home.xdgConfigHome });
      if (result.exitCode !== 0) {
        throw new Error(
          `${args.join(' ')} exited ${result.exitCode}: ${result.stdout.slice(0, 300)}`,
        );
      }
      return { label, args, bytes: Buffer.byteLength(result.stdout, 'utf8') };
    };
    const before: Step[] = [];
    const after: Step[] = [];
    for (const [label, was, now] of SESSION) {
      before.push(await run(label, was));
      after.push(await run(label, now));
    }
    return { before, after };
  } finally {
    await mock.close();
    await cleanupTestHome(home);
  }
}

if (import.meta.main) {
  const { before, after } = await measureAgentSession();
  const total = (steps: readonly Step[]): number =>
    steps.reduce((sum, step) => sum + step.bytes, 0);
  const row = (label: string, was: number, now: number): string =>
    `${label.padEnd(20)} ${String(was).padStart(8)} ${String(now).padStart(8)} ${`${(100 * (1 - now / was)).toFixed(0)}%`.padStart(6)} ${String(Math.round(was / 4)).padStart(9)} ${String(Math.round(now / 4)).padStart(9)}`;
  console.log(
    `${'step'.padEnd(20)} ${'before B'.padStart(8)} ${'after B'.padStart(8)} ${'saved'.padStart(6)} ${'~tok was'.padStart(9)} ${'~tok now'.padStart(9)}`,
  );
  before.forEach((step, index) => {
    console.log(row(step.label, step.bytes, after[index]!.bytes));
  });
  console.log(row('whole session', total(before), total(after)));
  process.exit(0);
}

/**
 * Records what the site shows: the real CLI, run against a loopback OnTrack.
 * Nothing on the page is typed by hand, so a change in the CLI's output shows
 * up here as a diff. Run from the repository root: bun site/scripts/record.ts
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { measureAgentSession } from '../../scripts/bench/agent-tokens.js';
import { runCli } from '../../test/support/cli.js';
import { startMockOnTrack, type MockReply, type MockRequest } from '../../test/support/mock-ontrack.js';
import { cleanupTestHome, makeTestHome, seedTestSession } from '../../test/support/temp-home.js';
import { TASKS as SAMPLE } from '../web/src/home/tui-tasks.js';

const ROOT = resolve(import.meta.dir, '../..');
const PROJECT_ID = 87;

/** One unit of the student whose tasks the terminal on the page shows. */
const TASKS = SAMPLE.filter(({ unit }) => unit === 'FIT1045').map((task) => {
  const [abbreviation, name] = task.title.split(': ') as [string, string];
  const due_date = new Date(`${task.due} 2026 UTC`).toISOString().slice(0, 10);
  return { abbreviation, name, due_date, status: task.statusRaw };
});
const definitionId = (abbreviation: string) =>
  501 + TASKS.findIndex((task) => task.abbreviation === abbreviation);

const definitions = TASKS.map(({ abbreviation, name, due_date }, index) => ({
  id: 501 + index,
  abbreviation,
  name,
  target_grade: 0,
  start_date: '2026-07-27',
  target_date: due_date,
  due_date,
  upload_requirements: [{ key: 'file0', name: 'Report', type: 'document' }],
}));
const unit = {
  id: 55,
  code: 'FIT1045',
  name: 'Introduction to programming',
  my_role: 'Student',
  allow_flexible_dates: true,
  active: true,
  task_definitions: definitions,
  tutorial_streams: [],
  tutorials: [],
};
const project = {
  id: PROJECT_ID,
  target_grade: 2,
  unit: { id: unit.id, code: unit.code, name: unit.name },
  unit_id: unit.id,
  tasks: TASKS.map(({ status, due_date }, index) => ({
    id: 9001 + index,
    task_definition_id: 501 + index,
    status,
    due_date,
  })),
  tutorial_enrolments: [],
};

const UPLOADED = definitionId('C1');
let submitted = false;
const json = (payload: unknown) => () => ({ json: payload });
const submit = (request: MockRequest): MockReply => {
  submitted = true;
  void request;
  return {
    status: 201,
    json: { id: 8500 + UPLOADED, task_definition_id: UPLOADED, status: 'ready_for_feedback' },
  };
};
const mock = await startMockOnTrack({
  'GET /api/projects': json([project]),
  [`GET /api/projects/${PROJECT_ID}`]: json(project),
  'GET /api/units': json([unit]),
  'GET /api/units/55': json(unit),
  'GET /api/units/55/task_prerequisites': json([]),
  'GET /api/teaching_periods': json([]),
  [`GET /api/projects/${PROJECT_ID}/task_def_id/${UPLOADED}/submission_details`]: () => ({
    json: { has_pdf: false, processing_pdf: submitted, ...(submitted && { submission_date: '2026-08-12T04:10:00Z' }) },
  }),
  [`POST /api/projects/${PROJECT_ID}/task_def_id/${UPLOADED}/submission`]: submit,
});
const home = await makeTestHome('ontrack-site-');
// Uploads must come from inside the workspace.
const work = await mkdtemp(join(ROOT, '.site-record-'));
try {
  await seedTestSession(home, {
    baseUrl: mock.baseUrl,
    authToken: 'site-recording',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  await writeFile(join(work, 'report.pdf'), '%PDF-1.4\n%recording\n');
  const file = join(work, 'report.pdf');
  const run = async (...args: string[]): Promise<string> => {
    const result = await runCli(args, { home: home.home, xdgConfigHome: home.xdgConfigHome });
    if (result.exitCode !== 0) throw new Error(`${args.join(' ')}: ${result.stdout}${result.stderr}`);
    return result.stdout.replaceAll(file, './report.pdf').replaceAll(work, '.').trimEnd();
  };
  const upload = ['submission', 'upload', '--project-id', String(PROJECT_ID), '--abbr', 'C1', '--file', file];
  const writes = () => mock.requests.filter((request) => request.method !== 'GET').length;

  const tasks = await run(
    ...['agent', 'call', 'tasks.list', '--input-json', JSON.stringify({ project_id: PROJECT_ID })],
    ...['--fields', 'abbreviation,status,due_date', '--compact'],
  );
  const preview = await run(...upload);
  const afterPreview = writes();
  const confirm = [...upload, '--confirm', '--idempotency-key', 'c1-report-v1'];
  const confirmed = await run(...confirm);
  const afterConfirm = writes();
  const replayed = await run(...confirm);
  const afterReplay = writes();
  const { before, after } = await measureAgentSession();

  /** What the docs show: the command, and all it prints. */
  const docs: Record<string, { command: string; output: string }> = {};
  const show = async (name: string, ...args: string[]) => {
    const quoted = args.map((arg) => (arg.startsWith('{') ? `'${arg}'` : arg)).join(' ');
    docs[name] = { command: `ontrack ${quoted}`, output: await run(...args) };
  };
  await show('projects', 'projects');
  await show('agentProjects', 'agent', 'call', 'projects.list', '--input-json', '{}', '--fields', 'project_id,unit_code', '--compact');
  await show(
    ...(['agentTasks', 'agent', 'call', 'tasks.list', '--input-json', JSON.stringify({ project_id: PROJECT_ID })] as const),
    ...['--fields', 'abbreviation,status,due_date', '--limit', '3', '--compact'],
  );

  await Bun.write(
    join(ROOT, 'site/ui/src/recorded.json'),
    `${JSON.stringify(
      {
        tasks,
        upload: { preview, confirmed, replayed, writes: [afterPreview, afterConfirm, afterReplay] },
        docs,
        session: before.map((step, index) => ({ label: step.label, before: step.bytes, after: after[index]!.bytes })),
      },
      null,
      2,
    )}\n`,
  );
} finally {
  await mock.close();
  await cleanupTestHome(home);
  await rm(work, { recursive: true, force: true });
}
process.exit(0);

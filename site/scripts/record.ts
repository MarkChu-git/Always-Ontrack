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

const ROOT = resolve(import.meta.dir, '../..');
const PROJECT_ID = 87;

const TASKS = [
  ['P1', 'Algorithm design workbook', 0, 'working_on_it', '2026-08-14'],
  ['H1', 'Code reading homework', 0, 'working_on_it', '2026-08-16'],
  ['P2', 'Pair programming milestone', 0, 'need_help', '2026-08-21'],
  ['C1', 'Data structures report', 1, 'not_started', '2026-08-23'],
  ['D4', 'Concurrency report', 2, 'ready_for_feedback', '2026-08-28'],
  ['P3', 'Portfolio draft', 0, 'not_started', '2026-09-04'],
  ['L1', 'Lab test', 0, 'complete', '2026-08-02'],
] as const;

const definitions = TASKS.map(([abbreviation, name, target_grade, , due_date], index) => ({
  id: 501 + index,
  abbreviation,
  name,
  target_grade,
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
  tasks: TASKS.map(([, , , status, due_date], index) => ({
    id: 9001 + index,
    task_definition_id: 501 + index,
    status,
    due_date,
  })),
  tutorial_enrolments: [],
};

let submitted = false;
const json = (payload: unknown) => () => ({ json: payload });
const submit = (request: MockRequest): MockReply => {
  submitted = true;
  void request;
  return { status: 201, json: { id: 9004, task_definition_id: 504, status: 'ready_for_feedback' } };
};
const mock = await startMockOnTrack({
  'GET /api/projects': json([project]),
  [`GET /api/projects/${PROJECT_ID}`]: json(project),
  'GET /api/units': json([unit]),
  'GET /api/units/55': json(unit),
  'GET /api/units/55/task_prerequisites': json([]),
  'GET /api/teaching_periods': json([]),
  [`GET /api/projects/${PROJECT_ID}/task_def_id/505/comments`]: json([
    { id: 41, comment: 'Section 3 needs a diagram of the lock ordering.', author: { id: 7, name: 'Tutor' }, created_at: '2026-08-12T03:20:00Z' },
    { id: 42, comment: 'Good fix. Resubmit when the diagram is in.', author: { id: 7, name: 'Tutor' }, created_at: '2026-08-12T04:05:00Z' },
  ]),
  [`GET /api/projects/${PROJECT_ID}/task_def_id/504/submission_details`]: () => ({
    json: { has_pdf: false, processing_pdf: submitted, ...(submitted && { submission_date: '2026-08-12T04:10:00Z' }) },
  }),
  [`POST /api/projects/${PROJECT_ID}/task_def_id/504/submission`]: submit,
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
  const input = ['--input-json', JSON.stringify({ project_id: PROJECT_ID })];
  const upload = ['submission', 'upload', '--project-id', String(PROJECT_ID), '--abbr', 'C1', '--file', file];
  const writes = () => mock.requests.filter((request) => request.method !== 'GET').length;

  const human = await run('tasks', '--project-id', String(PROJECT_ID));
  const full = await run('agent', 'call', 'tasks.list', ...input);
  const lean = await run('agent', 'call', 'tasks.list', ...input, '--fields', 'abbreviation,status,due_date', '--compact');
  const preview = await run(...upload);
  const afterPreview = writes();
  const confirm = [...upload, '--confirm', '--idempotency-key', 'c1-report-v1'];
  const confirmed = await run(...confirm);
  const afterConfirm = writes();
  const replayed = await run(...confirm);
  const afterReplay = writes();
  const feedback = await run('agent', 'call', 'feedback.list', '--input-json', JSON.stringify({ project_id: PROJECT_ID, abbreviation: 'D4' }));
  const { before, after } = await measureAgentSession();

  await Bun.write(
    join(ROOT, 'site/ui/src/recorded.json'),
    `${JSON.stringify(
      {
        tasks: { human, full, lean },
        upload: { preview, confirmed, replayed, writes: [afterPreview, afterConfirm, afterReplay] },
        feedback,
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

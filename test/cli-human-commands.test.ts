import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'bun:test';
import { runCli } from './support/cli.js';
import { startMockOnTrack, type MockOnTrack } from './support/mock-ontrack.js';
import {
  cleanupTestHome,
  makeTestHome,
  seedTestSession,
  type TestHome,
} from './support/temp-home.js';

/**
 * Human-readable (table) output of the read commands, driven through the real
 * dispatcher against one loopback OnTrack. The JSON forms are covered
 * elsewhere; these pin that every read command renders without a session
 * prompt, exits 0 and shows the data it fetched.
 */
const UNIT = {
  id: 55,
  code: 'FIT0001',
  name: 'Fixture unit',
  my_role: 'Student',
  active: true,
  task_definitions: [
    {
      id: 501,
      abbreviation: 'P1',
      name: 'First pass task',
      target_grade: 0,
      due_date: '2026-08-14',
    },
    {
      id: 502,
      abbreviation: 'C1',
      name: 'First credit task',
      target_grade: 1,
      due_date: '2026-09-01',
    },
  ],
};
const PROJECT = {
  id: 101,
  target_grade: 1,
  unit: { id: 55, code: 'FIT0001', name: 'Fixture unit' },
  tasks: [
    { id: 9001, task_definition_id: 501, status: 'complete', due_date: '2026-08-14' },
    { id: 9002, task_definition_id: 502, status: 'working_on_it', due_date: '2026-09-01' },
  ],
};

let mock: MockOnTrack;
let home: TestHome;

beforeAll(async () => {
  mock = await startMockOnTrack({
    'GET /api/projects': [PROJECT],
    'GET /api/projects/101': PROJECT,
    'GET /api/units': [UNIT],
    'GET /api/units/55': UNIT,
    'GET /api/projects/101/task_def_id/501/comments': [
      {
        id: 1,
        comment: 'Looks good',
        author: { id: 7, name: 'Tutor One' },
        created_at: '2026-08-10T00:00:00Z',
      },
    ],
    'GET /api/projects/101/task_def_id/502/comments': [],
    'GET /api/auth/method': { method: 'saml', redirect_to: 'https://idp.example/sso' },
  });
  home = await makeTestHome('ontrack-human-');
  await seedTestSession(home, { baseUrl: mock.baseUrl });
});

afterAll(async () => {
  await mock.close();
  await cleanupTestHome(home);
});

const run = (args: string[]) =>
  runCli(args, { home: home.home, xdgConfigHome: home.xdgConfigHome });

const CASES: ReadonlyArray<readonly [name: string, args: string[], shows: RegExp]> = [
  ['projects', ['projects'], /FIT0001/],
  ['project show', ['project', 'show', '--project-id', '101'], /FIT0001/],
  ['units', ['units'], /FIT0001/],
  ['unit show', ['unit', 'show', '--unit-id', '55'], /Fixture unit/],
  ['unit tasks', ['unit', 'tasks', '--unit-id', '55'], /P1/],
  ['unit tasks by status', ['unit', 'tasks', '--unit-id', '55', '--status', 'complete'], /P1/],
  ['tasks', ['tasks'], /P1/],
  ['tasks for one project', ['tasks', '--project-id', '101', '--status', 'working_on_it'], /C1/],
  ['task show', ['task', 'show', '--project-id', '101', '--abbr', 'P1'], /First pass task/],
  ['task show all', ['task', 'show', '--project-id', '101', '--all-tasks'], /C1/],
  ['inbox falls back to project tasks', ['inbox'], /C1/],
  ['feedback list', ['feedback', 'list', '--project-id', '101', '--abbr', 'P1'], /Looks good/],
  ['whoami', ['whoami'], /fixture-student/],
  ['doctor', ['doctor'], /check/],
  ['welcome without a terminal prints usage', ['welcome'], /Usage:/],
];

for (const [name, args, shows] of CASES) {
  test(`human output: ${name}`, async () => {
    const result = await run(args);
    assert.equal(result.exitCode, 0, result.stderr);
    assert.match(result.stdout, shows);
    assert.doesNotMatch(result.stdout + result.stderr, /fixture-session-marker/);
  });
}

/**
 * One loopback OnTrack for the e2e matrices: a unit, a project, two tasks,
 * and a switchable fault so every command can be driven against every way the
 * server can fail.
 */
import {
  startMockOnTrack,
  type MockOnTrack,
  type MockReply,
  type MockRequest,
} from '../support/mock-ontrack.js';
import {
  cleanupTestHome,
  makeTestHome,
  seedTestSession,
  type TestHome,
} from '../support/temp-home.js';

export const AUTH_TOKEN = 'e2e-secret-token-7f3a9c';

export const UNIT = {
  id: 55,
  code: 'FIT0001',
  name: 'Fixture unit',
  my_role: 'Student',
  allow_flexible_dates: true,
  active: true,
  task_definitions: [
    {
      id: 501,
      abbreviation: 'P1',
      name: 'First pass task',
      target_grade: 0,
      due_date: '2026-08-14',
      upload_requirements: [],
    },
    {
      id: 502,
      abbreviation: 'C1',
      name: 'First credit task',
      target_grade: 1,
      due_date: '2026-09-01',
      upload_requirements: [],
    },
  ],
  tutorial_streams: [],
  tutorials: [],
};

export const PROJECT = {
  id: 101,
  target_grade: 1,
  unit: { id: 55, code: 'FIT0001', name: 'Fixture unit' },
  unit_id: 55,
  tasks: [
    { id: 9001, task_definition_id: 501, status: 'complete', due_date: '2026-08-14' },
    { id: 9002, task_definition_id: 502, status: 'working_on_it', due_date: '2026-09-01' },
  ],
  tutorial_enrolments: [],
};

/** A way the server can answer instead of the payload. */
export interface Fault {
  readonly name: string;
  readonly reply: MockReply;
}

export const FAULTS: readonly Fault[] = [
  { name: '401', reply: { status: 401, json: { error: 'Could not authenticate with token' } } },
  { name: '403', reply: { status: 403, json: { error: 'Forbidden' } } },
  { name: '404', reply: { status: 404, json: { error: 'Not found' } } },
  { name: '419', reply: { status: 419, json: { error: 'Authentication token expired.' } } },
  {
    name: '429',
    reply: { status: 429, json: { error: 'Slow down' }, headers: { 'retry-after': '1' } },
  },
  { name: '500', reply: { status: 500, json: { error: 'Internal error' } } },
  {
    name: '502',
    reply: {
      status: 502,
      body: '<html>Bad Gateway</html>',
      headers: { 'content-type': 'text/html' },
    },
  },
  { name: '503', reply: { status: 503, body: 'Service Unavailable' } },
  {
    name: 'html-200',
    reply: {
      status: 200,
      body: '<!DOCTYPE html><html><title>Request Rejected</title></html>',
      headers: { 'content-type': 'text/html' },
    },
  },
  {
    name: 'broken-json',
    reply: {
      status: 200,
      body: '{"id": 101, "tasks": [',
      headers: { 'content-type': 'application/json' },
    },
  },
  {
    name: 'empty-200',
    reply: { status: 200, body: '', headers: { 'content-type': 'application/json' } },
  },
  { name: 'wrong-shape', reply: { status: 200, json: 'unexpected' } },
];

export interface World {
  mock: MockOnTrack;
  home: TestHome;
  /** Set a fault for requests whose path matches; `null` restores the payloads. */
  fail(fault: Fault | null, onlyPath?: RegExp): void;
  /** The server-side status of task P1 (definition 501). */
  setTaskStatus(status: string): void;
  close(): Promise<void>;
}

export async function startWorld(prefix: string): Promise<World> {
  let fault: Fault | null = null;
  let faultPath: RegExp | undefined;
  const project = structuredClone(PROJECT);
  const serve =
    (payload: unknown) =>
    (request: MockRequest): MockReply => {
      if (fault && (!faultPath || faultPath.test(request.url))) return fault.reply;
      return {
        json:
          payload === PROJECT
            ? project
            : Array.isArray(payload) && payload[0] === PROJECT
              ? [project]
              : payload,
      };
    };
  const mock = await startMockOnTrack({
    'GET /api/projects': serve([PROJECT]),
    'GET /api/projects/101': serve(PROJECT),
    'GET /api/units': serve([UNIT]),
    'GET /api/units/55': serve(UNIT),
    'GET /api/projects/101/task_def_id/501/comments': serve([
      {
        id: 1,
        comment: 'Looks good',
        author: { id: 7, name: 'Tutor One' },
        created_at: '2026-08-10T00:00:00Z',
      },
    ]),
    'GET /api/projects/101/task_def_id/502/comments': serve([]),
    'GET /api/auth/method': serve({ method: 'saml', redirect_to: 'https://idp.example/sso' }),
    'GET /api/teaching_periods': serve([]),
    'PUT /api/projects/101/task_def_id/501': (request: MockRequest): MockReply => {
      if (fault && (!faultPath || faultPath.test(request.url))) return fault.reply;
      const trigger = (JSON.parse(request.body) as { trigger?: string }).trigger;
      if (trigger) project.tasks[0]!.status = trigger;
      return { json: { id: 9001, task_definition_id: 501, status: project.tasks[0]!.status } };
    },
    'GET /api/units/55/tasks/inbox': serve([]),
    'GET /api/units/55/task_prerequisites': serve([]),
    'GET /api/units/55/task_definitions/501/prerequisites': serve([]),
    'GET /api/units/55/task_definitions/502/prerequisites': serve([]),
    'GET /api/projects/101/task_def_id/501/submission_details': serve({
      has_pdf: false,
      processing_pdf: false,
    }),
    'GET /api/projects/101/task_def_id/502/submission_details': serve({
      has_pdf: false,
      processing_pdf: false,
    }),
  });
  const home = await makeTestHome(prefix);
  await seedTestSession(home, {
    baseUrl: mock.baseUrl,
    authToken: AUTH_TOKEN,
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  return {
    mock,
    home,
    fail(next, onlyPath) {
      fault = next;
      faultPath = onlyPath;
    },
    setTaskStatus(status) {
      project.tasks[0]!.status = status;
    },
    async close() {
      await mock.close();
      await cleanupTestHome(home);
    },
  };
}

/** Every way a read command is invoked: native Agent call, envelope flag, JSON flag, table. */
export type FormKind = 'native' | 'envelope' | 'json' | 'human';

export interface Form {
  readonly kind: FormKind;
  readonly label: string;
  readonly args: readonly string[];
  /** Routes the command reads, most specific last; a fault on any of them must surface. */
  readonly reads: readonly RegExp[];
}

const NATIVE: ReadonlyArray<readonly [string, object, RegExp[]]> = [
  ['projects.list', {}, [/\/projects$/]],
  ['unit.show', { project_id: 101 }, [/\/projects\/101$/, /\/units\/55$/]],
  ['tasks.list', { project_id: 101 }, [/\/projects\/101$/, /\/units\/55$/]],
  ['task.show', { project_id: 101, abbreviation: ['P1'] }, [/\/projects\/101$/, /\/units\/55$/]],
  [
    'task.prerequisites',
    { project_id: 101, abbreviation: 'P1' },
    [/\/projects\/101$/, /\/units\/55$/, /\/prerequisites$/],
  ],
  ['plan.show', { project_id: 101 }, [/\/projects\/101$/, /\/units\/55$/, /\/task_prerequisites$/]],
  [
    'feedback.list',
    { project_id: 101, abbreviation: 'P1' },
    [/\/projects\/101$/, /\/units\/55$/, /\/comments$/],
  ],
  [
    'submission.status',
    { project_id: 101, abbreviation: 'P1' },
    [/\/projects\/101$/, /\/units\/55$/, /\/submission_details$/],
  ],
];

const CLI: ReadonlyArray<readonly [string[], RegExp[], envelope: boolean]> = [
  [['projects'], [/\/projects$/], true],
  [['project', 'show', '--project-id', '101'], [/\/projects\/101$/, /\/units\/55$/], true],
  [['units'], [], true],
  [['unit', 'show', '--unit-id', '55'], [/\/units\/55$/], false],
  [['unit', 'tasks', '--unit-id', '55'], [/\/projects\/101$/, /\/units\/55$/], true],
  [['tasks'], [/\/projects\/101$/, /\/units\/55$/], false],
  [['tasks', '--project-id', '101'], [/\/projects\/101$/, /\/units\/55$/], true],
  [
    ['task', 'show', '--project-id', '101', '--abbr', 'P1'],
    [/\/projects\/101$/, /\/units\/55$/],
    true,
  ],
  [
    ['feedback', 'list', '--project-id', '101', '--abbr', 'P1'],
    [/\/projects\/101$/, /\/units\/55$/, /\/comments$/],
    true,
  ],
];

export const FORMS: readonly Form[] = [
  ...NATIVE.map(([command, input, reads]): Form => ({
    kind: 'native',
    label: `agent call ${command}`,
    args: ['agent', 'call', command, '--input-json', JSON.stringify(input)],
    reads,
  })),
  ...CLI.filter(([, , envelope]) => envelope).map(([args, reads]): Form => ({
    kind: 'envelope',
    label: `${args.join(' ')} --output agent-json`,
    args: [...args, '--output', 'agent-json'],
    reads,
  })),
  ...CLI.map(([args, reads]): Form => ({
    kind: 'json',
    label: `${args.join(' ')} --json`,
    args: [...args, '--json'],
    reads,
  })),
  ...CLI.map(([args, reads]): Form => ({ kind: 'human', label: args.join(' '), args, reads })),
];

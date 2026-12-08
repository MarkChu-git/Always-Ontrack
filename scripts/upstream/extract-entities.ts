/**
 * Snapshot the parts of upstream Doubtfire that this client depends on.
 *
 *   bun scripts/upstream/extract-entities.ts --api <doubtfire-api> --web <doubtfire-web>
 *   bun scripts/upstream/extract-entities.ts --api <...> --web <...> --check
 *
 * Without --check it rewrites test/fixtures/upstream/11.1.x/snapshot.json.
 * With --check it compares a fresh extraction against the checked-in snapshot
 * and exits 1 on any contract difference (source line moves are reported but
 * do not fail). The extraction is Ruby-free: Grape entities, route
 * declarations and the status rules are read with regular expressions.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface UpstreamExpose {
  name: string;
  /** `expose_nil: false`: the key is absent when the value is nil. */
  omittedWhenNil?: true;
  /** Raw `if:` / `unless:` condition: the key is absent for some callers. */
  condition?: string;
  /** Nested entity used to present the value. */
  using?: string;
  /** `format_with: :date_only` renders `YYYY-MM-DD`. */
  dateOnly?: true;
}

export interface UpstreamRouteParam {
  name: string;
  type: string | null;
  required: boolean;
}

export interface UpstreamRoute {
  verb: string;
  path: string;
  file: string;
  line: number;
  params: UpstreamRouteParam[];
}

export interface UpstreamSnapshot {
  branch: string;
  commits: { api: string; web: string };
  entities: Record<string, UpstreamExpose[]>;
  routes: UpstreamRoute[];
  taskStatus: {
    keys: string[];
    /** Triggers `Task#trigger_transition` applies for a student. */
    studentTriggers: string[];
    /** Statuses in which `task_submission_closed?` refuses student changes. */
    closedForStudents: string[];
  };
  auth: {
    accessTokenExpirySeconds: number;
    refreshTokenExpirySeconds: number;
    failureStatuses: number[];
    refreshCookieNames: string[];
    refreshCookiePath: string;
  };
  submission: { defaultMaxFileBytes: number; uploadTriggers: string[] };
  web: {
    studentSwitchableStates: string[];
    unitIsActive: string;
    accessTokenCycleMs: number;
  };
}

const ENTITY_FILES: Record<string, string> = {
  UserEntity: 'app/api/entities/user_entity.rb',
  MinimalUserEntity: 'app/api/entities/minimal/minimal_user_entity.rb',
  MinimalUnitEntity: 'app/api/entities/minimal/minimal_unit_entity.rb',
  ProjectEntity: 'app/api/entities/project_entity.rb',
  TaskEntity: 'app/api/entities/task_entity.rb',
  UnitEntity: 'app/api/entities/unit_entity.rb',
  TaskDefinitionEntity: 'app/api/entities/task_definition_entity.rb',
  TaskPrerequisiteEntity: 'app/api/entities/task_prerequisite_entity.rb',
  TutorialEntity: 'app/api/entities/tutorial_entity.rb',
  TutorialStreamEntity: 'app/api/entities/tutorial_stream_entity.rb',
  TutorialEnrolmentEntity: 'app/api/entities/tutorial_enrolment_entity.rb',
  TeachingPeriodEntity: 'app/api/entities/teaching_period_entity.rb',
  CommentEntity: 'app/api/entities/comment_entity.rb',
};

/** Every route this client calls: `VERB path` exactly as Grape declares it. */
const CLIENT_ROUTES: Record<string, string[]> = {
  'app/api/authentication_api.rb': [
    'POST /auth',
    'GET /auth/method',
    'DELETE /auth',
    'POST /auth/access-token',
  ],
  'app/api/projects_api.rb': ['GET /projects', 'GET /projects/:id'],
  'app/api/units_api.rb': ['GET /units', 'GET /units/:id', 'GET /units/:id/tasks/inbox'],
  'app/api/teaching_periods_public_api.rb': ['GET /teaching_periods'],
  'app/api/settings_api.rb': ['GET /settings'],
  'app/api/task_prerequisites_api.rb': [
    'GET /units/:unit_id/task_prerequisites',
    'GET /units/:unit_id/task_definitions/:task_def_id/prerequisites',
  ],
  'app/api/task_definitions_api.rb': [
    'GET /units/:unit_id/task_definitions/:task_def_id/task_pdf',
    'GET /units/:unit_id/task_definitions/:task_def_id/task_resources',
  ],
  'app/api/task_comments_api.rb': [
    'GET /projects/:project_id/task_def_id/:task_definition_id/comments',
    'POST /projects/:project_id/task_def_id/:task_definition_id/comments',
  ],
  'app/api/submission/portfolio_evidence_api.rb': [
    'POST /projects/:id/task_def_id/:task_definition_id/submission',
    'GET /projects/:id/task_def_id/:task_definition_id/submission',
  ],
  'app/api/tasks_api.rb': [
    'GET /projects/:id/task_def_id/:task_definition_id/submission_details',
    'PUT /projects/:id/task_def_id/:task_definition_id',
    'PUT /projects/:id/task_def_id/:task_definition_id/plan',
    'PUT /projects/:id/task_def_id/:task_definition_id/target_dates',
    'PUT /projects/:id/reset_target_dates',
  ],
};

/**
 * A file as the checkout's HEAD commit has it, so the snapshot describes
 * exactly the commit it records and not uncommitted edits.
 */
function read(root: string, file: string): string {
  return execFileSync('git', ['-C', root, 'show', `HEAD:${file}`], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(
      `Upstream extraction failed: ${what} not found. Upstream moved; update the extractor.`,
    );
  }
  return value;
}

/** Join an `expose` statement that continues over following lines. */
function logicalLines(source: string): string[] {
  const lines: string[] = [];
  let pending = '';
  for (const raw of source.split('\n')) {
    const line = raw.replace(/\s+#.*$/, '').trimEnd();
    pending = pending ? `${pending} ${line.trim()}` : line;
    if (/,\s*$/.test(pending)) continue;
    lines.push(pending);
    pending = '';
  }
  return lines;
}

export function extractEntity(source: string): UpstreamExpose[] {
  const exposes: UpstreamExpose[] = [];
  let dateOnlyIndent: number | null = null;
  for (const line of logicalLines(source)) {
    const indent = line.length - line.trimStart().length;
    if (/with_options\(format_with: :date_only\)/.test(line)) {
      dateOnlyIndent = indent;
      continue;
    }
    if (dateOnlyIndent !== null && indent <= dateOnlyIndent && line.trim() === 'end') {
      dateOnlyIndent = null;
      continue;
    }
    const match = line.match(/^\s*expose :(\w+\??)(.*)$/);
    if (!match) continue;
    const options = match[2];
    const expose: UpstreamExpose = {
      name: options.match(/\bas: :(\w+)/)?.[1] ?? match[1].replace(/\?$/, ''),
    };
    if (/expose_nil: false/.test(options)) expose.omittedWhenNil = true;
    const condition = options.match(
      /\b((?:if|unless): .*?)(?:, (?:using|as|expose_nil|unless|if):| do\b|$)/,
    );
    const conditions = [
      ...options.matchAll(/\b(if|unless): (:\w+|->\([^)]*\) \{.*?\}|lambda \{.*?\})/g),
    ].map((found) => `${found[1]}: ${found[2]}`);
    if (conditions.length > 0) expose.condition = conditions.join(', ');
    else if (condition) expose.condition = condition[1].trim();
    const using = options.match(/\busing: ([\w:]+)/)?.[1];
    if (using) expose.using = using.split('::').pop();
    if (dateOnlyIndent !== null) expose.dateOnly = true;
    exposes.push(expose);
  }
  return exposes;
}

export function extractRoutes(
  source: string,
  file: string,
  wanted: readonly string[],
): UpstreamRoute[] {
  const lines = source.split('\n');
  const routes: UpstreamRoute[] = [];
  let params: UpstreamRouteParam[] = [];
  let inParams = false;
  lines.forEach((line, index) => {
    if (/^\s*params do\s*$/.test(line)) {
      inParams = true;
      params = [];
      return;
    }
    const route = line.match(/^\s*(get|post|put|delete|patch) '([^']+)'/);
    if (route) {
      const key = `${route[1].toUpperCase()} ${route[2]}`;
      if (wanted.includes(key)) {
        routes.push({
          verb: route[1].toUpperCase(),
          path: route[2],
          file,
          line: index + 1,
          params,
        });
      }
      params = [];
      inParams = false;
      return;
    }
    if (/^\s*desc /.test(line)) {
      params = [];
      inParams = false;
      return;
    }
    if (!inParams) return;
    const param = line.match(/^\s*(requires|optional) :(\w+)(?:, type: ([\w:[\]]+))?/);
    if (param) {
      params.push({ name: param[2], type: param[3] ?? null, required: param[1] === 'requires' });
    }
  });
  return routes;
}

function statusNames(list: string): string[] {
  return [...list.matchAll(/TaskStatus\.(\w+)/g)].map((found) => found[1]);
}

function extractTaskStatus(apiRoot: string): UpstreamSnapshot['taskStatus'] {
  const statusModel = read(apiRoot, 'app/models/task_status.rb');
  const idToKey = must(
    statusModel.match(/def self\.id_to_key\(id\)([\s\S]*?)\n  end/),
    'TaskStatus.id_to_key',
  )[1];
  const keys = [...new Set([...idToKey.matchAll(/:(\w+)/g)].map((found) => found[1]))].sort();

  const task = read(apiRoot, 'app/models/task.rb');
  const transition = must(
    task.match(/def trigger_transition\([\s\S]*?\n    case status\n([\s\S]*?)\n    else\n/),
    'Task#trigger_transition status case',
  )[1];
  const studentTriggers = statusNames(
    transition
      .split('\n')
      .filter((line) => /^\s*when TaskStatus\./.test(line))
      .join(' '),
  ).sort();

  const closed = must(
    task.match(/def task_submission_closed\?\n\s*(.*)\n/),
    'Task#task_submission_closed?',
  )[1];
  const closedForStudents: string[] = [];
  if (/complete\?/.test(closed)) closedForStudents.push('complete');
  if (/discuss_or_demonstrate\?/.test(closed))
    closedForStudents.push('demonstrate', 'discuss', 'rediscuss');
  if (/feedback_exceeded\?/.test(closed)) closedForStudents.push('feedback_exceeded');
  if (/fail\?/.test(closed)) closedForStudents.push('fail');
  return { keys, studentTriggers, closedForStudents: closedForStudents.sort() };
}

function rubySeconds(expression: string): number {
  const match = must(
    expression.match(/(\d+)\.(hours?|weeks?|days?|minutes?)/),
    `duration in "${expression}"`,
  );
  const unit =
    { hour: 3600, week: 604800, day: 86400, minute: 60 }[match[2].replace(/s$/, '')] ?? 0;
  return Number(match[1]) * unit;
}

function extractAuth(apiRoot: string): UpstreamSnapshot['auth'] {
  const config = read(apiRoot, 'config/application.rb');
  const helpers = read(apiRoot, 'app/helpers/authentication_helpers.rb');
  const authenticated = must(
    helpers.match(/def authenticated\?\(token_type = :general\)([\s\S]*?)\n  end/),
    'AuthenticationHelpers#authenticated?',
  )[1];
  const refreshCookie = must(
    helpers.match(/def set_refresh_cookie_in_response\(remember, user = nil\)([\s\S]*?)\n  end/),
    'set_refresh_cookie_in_response',
  )[1];
  return {
    accessTokenExpirySeconds: rubySeconds(
      must(config.match(/DF_ACCESS_TOKEN_EXPIRY_SECONDS', (.*?)\)/), 'access token expiry')[1],
    ),
    refreshTokenExpirySeconds: rubySeconds(
      must(config.match(/DF_REFRESH_TOKEN_EXPIRY_SECONDS', (.*?)\)/), 'refresh token expiry')[1],
    ),
    failureStatuses: [
      ...new Set(
        [...authenticated.matchAll(/error!\(.*?, (\d{3})\)/g)].map((found) => Number(found[1])),
      ),
    ].sort((a, b) => a - b),
    refreshCookieNames: [
      ...new Set([...refreshCookie.matchAll(/cookies\[:(\w+)\] = \{/g)].map((found) => found[1])),
    ].sort(),
    refreshCookiePath: must(refreshCookie.match(/path: '([^']+)'/), 'refresh cookie path')[1],
  };
}

function extractSubmission(apiRoot: string): UpstreamSnapshot['submission'] {
  const task = read(apiRoot, 'app/models/task.rb');
  const upload = read(apiRoot, 'app/api/submission/portfolio_evidence_api.rb');
  const triggerBlock = must(
    upload.match(/trigger = if params\[:trigger\]([\s\S]*?)\n\s*end\n/),
    'upload trigger mapping',
  )[0];
  return {
    defaultMaxFileBytes: Number(
      must(
        task.match(/def self\.max_submission_file_size[\s\S]*?: ([\d_]+)\n/),
        'max_submission_file_size',
      )[1].replace(/_/g, ''),
    ),
    uploadTriggers: [
      ...new Set([...triggerBlock.matchAll(/'(\w+)'\n/g)].map((found) => found[1])),
    ].sort(),
  };
}

function extractWeb(webRoot: string): UpstreamSnapshot['web'] {
  const status = read(webRoot, 'src/app/api/models/task-status.ts');
  const unit = read(webRoot, 'src/app/api/models/unit.ts');
  const auth = read(webRoot, 'src/app/api/services/authentication.service.ts');
  const student = must(
    status.match(/SWITCHABLE_STATES = \{\s*student: \[([^\]]*)\]/),
    'SWITCHABLE_STATES.student',
  )[1];
  const cycle = must(
    auth.match(/setTimeout\(\(\) => this\.cycleAccessToken\(\), ([\d *]+)\)/),
    'cycleAccessToken timer',
  )[1];
  return {
    studentSwitchableStates: [...student.matchAll(/'(\w+)'/g)].map((found) => found[1]).sort(),
    unitIsActive: must(
      unit.match(/public get isActive\(\): boolean \{\s*return (.*?);/),
      'Unit.isActive',
    )[1],
    accessTokenCycleMs: cycle
      .split('*')
      .reduce((product, factor) => product * Number(factor.trim()), 1),
  };
}

function gitCommit(root: string): string {
  return execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

export function extractSnapshot(
  apiRoot: string,
  webRoot: string,
  branch: string,
): UpstreamSnapshot {
  const entities: Record<string, UpstreamExpose[]> = {};
  for (const [name, file] of Object.entries(ENTITY_FILES)) {
    entities[name] = extractEntity(read(apiRoot, file));
    if (entities[name].length === 0) must(null, `exposes of ${name}`);
  }
  const routes: UpstreamRoute[] = [];
  for (const [file, wanted] of Object.entries(CLIENT_ROUTES)) {
    const found = extractRoutes(read(apiRoot, file), file, wanted);
    for (const key of wanted) {
      // SAML/AAF and database deployments each mount their own `POST /auth`.
      must(
        found.find((route) => `${route.verb} ${route.path}` === key),
        `route ${key} in ${file}`,
      );
    }
    routes.push(...found);
  }
  return {
    branch,
    commits: { api: gitCommit(apiRoot), web: gitCommit(webRoot) },
    entities,
    routes,
    taskStatus: extractTaskStatus(apiRoot),
    auth: extractAuth(apiRoot),
    submission: extractSubmission(apiRoot),
    web: extractWeb(webRoot),
  };
}

function withoutVolatile(snapshot: UpstreamSnapshot): unknown {
  return {
    ...snapshot,
    commits: undefined,
    routes: snapshot.routes.map((route) => ({ ...route, line: undefined })),
  };
}

/** Human-readable contract differences; empty when the two snapshots agree. */
export function diffSnapshots(expected: UpstreamSnapshot, actual: UpstreamSnapshot): string[] {
  const differences: string[] = [];
  const walk = (left: unknown, right: unknown, path: string): void => {
    if (JSON.stringify(left) === JSON.stringify(right)) return;
    if (Array.isArray(left) && Array.isArray(right)) {
      const keyOf = (item: unknown): string =>
        typeof item === 'object' && item !== null
          ? ((item as { name?: string; verb?: string; path?: string }).name ??
            `${(item as { verb?: string }).verb} ${(item as { path?: string }).path}`)
          : String(item);
      const rightByKey = new Map(right.map((item) => [keyOf(item), item]));
      const leftKeys = new Set(left.map(keyOf));
      for (const item of left) {
        const key = keyOf(item);
        if (!rightByKey.has(key)) differences.push(`${path}: removed upstream: ${key}`);
        else walk(item, rightByKey.get(key), `${path}[${key}]`);
      }
      for (const key of rightByKey.keys()) {
        if (!leftKeys.has(key)) differences.push(`${path}: added upstream: ${key}`);
      }
      return;
    }
    if (typeof left === 'object' && left !== null && typeof right === 'object' && right !== null) {
      const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
      for (const key of [...keys].sort()) {
        walk(
          (left as Record<string, unknown>)[key],
          (right as Record<string, unknown>)[key],
          `${path}.${key}`,
        );
      }
      return;
    }
    differences.push(`${path}: ${JSON.stringify(left)} -> ${JSON.stringify(right)}`);
  };
  walk(
    JSON.parse(JSON.stringify(withoutVolatile(expected))),
    JSON.parse(JSON.stringify(withoutVolatile(actual))),
    '$',
  );
  return differences;
}

function flag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function main(): void {
  const args = process.argv.slice(2);
  const branch = flag(args, '--branch') ?? '11.1.x';
  const apiRoot = flag(args, '--api') ?? process.env.DOUBTFIRE_API_DIR;
  const webRoot = flag(args, '--web') ?? process.env.DOUBTFIRE_WEB_DIR;
  if (!apiRoot || !webRoot) {
    console.error(
      'Usage: bun scripts/upstream/extract-entities.ts --api <doubtfire-api checkout> --web <doubtfire-web checkout> [--check] [--branch 11.1.x]',
    );
    process.exit(2);
  }
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const snapshotPath = join(repoRoot, 'test', 'fixtures', 'upstream', branch, 'snapshot.json');
  const fresh = extractSnapshot(resolve(apiRoot), resolve(webRoot), branch);

  if (!args.includes('--check')) {
    mkdirSync(dirname(snapshotPath), { recursive: true });
    writeFileSync(snapshotPath, `${JSON.stringify(fresh, null, 2)}\n`);
    console.log(
      `Wrote ${snapshotPath} (api ${fresh.commits.api.slice(0, 7)}, web ${fresh.commits.web.slice(0, 7)}).`,
    );
    return;
  }

  const recorded = JSON.parse(readFileSync(snapshotPath, 'utf8')) as UpstreamSnapshot;
  const differences = diffSnapshots(recorded, fresh);
  console.log(
    `Recorded api ${recorded.commits.api.slice(0, 7)} / web ${recorded.commits.web.slice(0, 7)}; ` +
      `checked api ${fresh.commits.api.slice(0, 7)} / web ${fresh.commits.web.slice(0, 7)}.`,
  );
  if (differences.length === 0) {
    console.log('Upstream contract unchanged for every endpoint and rule this client depends on.');
    return;
  }
  console.error(`Upstream contract drift (${differences.length}):`);
  for (const difference of differences) console.error(`  ${difference}`);
  console.error(
    'Review docs/upstream-compatibility.md, fix the client, then re-run without --check.',
  );
  process.exit(1);
}

if (import.meta.main) main();

/**
 * Real data path for the TUI: composes the public src/lib primitives
 * (auth broker, project catalogue loader, Student Task View projection)
 * into one loader. The one presentation rule it owns is web-parity unit
 * currency (completed units stay out of the default view, like the OnTrack
 * home page's "all courses" split); task date precedence and task
 * visibility stay in src/lib/student-task-view.ts.
 */
import { OnTrackHttpError } from '../lib/auth';
import { createOnTrackAuthBroker } from '../lib/auth-broker';
import type { AuthDiagnosticSink } from '../lib/auth-diagnostic';
import { DEFAULT_AUTH_MIN_TTL_SECONDS } from '../lib/auth-runtime';
import { createAuthenticatedApi, loadProjectsWithTaskMetadata } from '../lib/project-catalogue';
import { buildStudentTaskViews, type StudentTaskView } from '../lib/student-task-view';
import { requiresInlineSubmissionComment } from '../lib/submission-upload';
import type { SessionData, UnitSummary } from '../lib/types';
import { redactSensitiveText, normalizeBaseUrl } from '../lib/utils';
import { toWhoAmIView, type WhoAmIView } from '../lib/whoami';
import type { TaskStatus, TuiTask, UploadSlot } from './tasks';

export type LoadState =
  | { kind: 'loading' }
  | {
      kind: 'ready';
      identity: WhoAmIView;
      /** When the next sign-in is due; see OnTrackAuthBroker.signInDueAt. */
      signInDueAt: string | null;
      tasks: TuiTask[];
    }
  | { kind: 'auth_required' }
  | { kind: 'error'; message: string };

export type TaskLoader = () => Promise<LoadState>;

/** Teaching period id to its upstream `active` flag. */
export type TeachingPeriodActivity = ReadonlyMap<number, boolean>;

/**
 * Index a `GET /teaching_periods` body by id. Undefined when the body is not a
 * list, so callers fall back to the end-date heuristic.
 */
export function teachingPeriodActivity(body: unknown): TeachingPeriodActivity | undefined {
  if (!Array.isArray(body)) return undefined;
  const activity = new Map<number, boolean>();
  for (const row of body) {
    if (typeof row !== 'object' || row === null) continue;
    const { id, active } = row as { id?: unknown; active?: unknown };
    if (typeof id === 'number' && typeof active === 'boolean') activity.set(id, active);
  }
  return activity;
}

/**
 * Web-parity default: the OnTrack home page lists a unit while it is active
 * and its teaching period is active (`Unit.isActive` in doubtfire-web). A
 * teaching period stays active past its end date until marking finishes, so
 * the period's own flag decides when `periods` describes it; a unit without a
 * teaching period is current for as long as it is active. Without that data
 * the end date stands in: a unit stays current while its end date is today or
 * later, and units without a parseable end date fail open. ISO dates compare
 * lexicographically; `today` is injectable for tests.
 */
export function isCurrentUnit(
  unit: UnitSummary | undefined,
  today?: string,
  periods?: TeachingPeriodActivity,
): boolean {
  if (!unit) return true;
  if (unit.active === false) return false;
  if (periods) {
    const periodId = unit.teaching_period_id;
    if (periodId === undefined || periodId === null) return true;
    const active = typeof periodId === 'number' ? periods.get(periodId) : undefined;
    if (active !== undefined) return active;
  }
  const end = typeof unit.end_date === 'string' ? unit.end_date.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return true;
  return end >= (today ?? new Date().toISOString().slice(0, 10));
}

/** Bucket the full OnTrack workflow status set into the TUI's six display states. */
export function bucketStatus(raw: string | undefined): TaskStatus {
  switch (raw) {
    case 'working_on_it':
      return 'working_on_it';
    case 'need_help':
    case 'fix_and_resubmit':
    case 'redo':
    case 'fail':
    case 'time_exceeded':
      return 'need_help';
    case 'ready_for_feedback':
    case 'feedback_exceeded':
      return 'ready_for_feedback';
    case 'assess_in_portfolio':
    // Accepted by staff, awaiting tutor discussion/demonstration — in the
    // assessment flow, not yet complete.
    case 'discuss':
    case 'demonstrate':
      return 'assess_in_portfolio';
    case 'complete':
      return 'complete';
    // Unknown/future statuses fall back to the neutral bucket; the raw status
    // stays visible via TuiTask.statusRaw so nothing renders misleadingly.
    case 'not_started':
    case 'not_instantiated':
    default:
      return 'not_started';
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${MONTHS[d.getMonth()]} ${String(d.getDate()).padStart(2, '0')}`;
}

function daysUntil(iso: string): number | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((dueStart.getTime() - todayStart.getTime()) / 86_400_000);
}

/** Project one Student Task View into the TUI row model. */
export function viewToTuiTask(view: StudentTaskView): TuiTask {
  const abbreviation = view.definition.abbreviation;
  const name = view.definition.name ?? 'Untitled task';
  const effectiveDue = view.dates.effectiveDue;
  const description = view.definition.description;
  // OnTrack makes the record of a task when something first happens to it.
  // Until then the student has simply not started.
  const status = view.status === 'not_instantiated' ? 'not_started' : view.status;
  return {
    id: `${view.reference.projectId}:${view.reference.taskDefinitionId}`,
    projectId: view.reference.projectId,
    taskDefinitionId: view.reference.taskDefinitionId,
    unit: view.unitCode ?? String(view.reference.unitId),
    title: abbreviation ? `${abbreviation}: ${name}` : name,
    status: bucketStatus(status),
    statusRaw: status,
    due: effectiveDue ? formatDue(effectiveDue) : '—',
    dueInDays: effectiveDue ? daysUntil(effectiveDue) : null,
    description: typeof description === 'string' ? description : '',
    uploadRequirements: uploadSlots(view),
    portfolioOnly: requiresInlineSubmissionComment(view.definition, 'ready_for_feedback'),
  };
}

/** Map the definition's upload requirements onto the wizard's slot model. */
function uploadSlots(view: StudentTaskView): UploadSlot[] {
  const raw = view.definition.uploadRequirements ?? view.definition.upload_requirements;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((requirement, index) => {
    if (typeof requirement !== 'object' || requirement === null) return [];
    const record = requirement as { key?: unknown; name?: unknown };
    const key =
      typeof record.key === 'string' && record.key.trim() ? record.key.trim() : `file${index}`;
    const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : key;
    return [{ key, name }];
  });
}

/** The saved session once the broker confirms it is fresh, without ever prompting. */
export async function readySession(
  reportDiagnostic: AuthDiagnosticSink,
): Promise<SessionData | null> {
  const broker = createOnTrackAuthBroker({ baseUrl: normalizeBaseUrl() }, { reportDiagnostic });
  const auth = await broker.ensure({
    minTtlSeconds: DEFAULT_AUTH_MIN_TTL_SECONDS,
    interaction: 'never',
  });
  return auth.status === 'ready' ? broker.currentSession() : null;
}

export function createOnTrackTaskLoader(reportDiagnostic: AuthDiagnosticSink): TaskLoader {
  return async () => {
    try {
      const broker = createOnTrackAuthBroker({ baseUrl: normalizeBaseUrl() }, { reportDiagnostic });
      const auth = await broker.ensure({
        minTtlSeconds: DEFAULT_AUTH_MIN_TTL_SECONDS,
        interaction: 'never',
      });
      if (auth.status === 'auth_required') return { kind: 'auth_required' };
      if (auth.status !== 'ready') {
        return {
          kind: 'error',
          message: 'Your session could not be renewed',
        };
      }
      const session = await broker.currentSession();
      if (!session) return { kind: 'auth_required' };
      const signInDueAt = await broker.signInDueAt();

      // Same catalogue pipeline the CLI task commands use: per-project/unit
      // read failures degrade to overview data instead of blanking the TUI.
      const api = createAuthenticatedApi(session, reportDiagnostic);
      const [projects, periods] = await Promise.all([
        loadProjectsWithTaskMetadata(api, session),
        api.listTeachingPeriods().then(teachingPeriodActivity, () => undefined),
      ]);
      const current = projects.filter((project) => isCurrentUnit(project.unit, undefined, periods));
      const tasks = buildStudentTaskViews(current).map(viewToTuiTask);
      return {
        kind: 'ready',
        identity: toWhoAmIView(session),
        signInDueAt,
        tasks,
      };
    } catch (err) {
      if (err instanceof OnTrackHttpError && err.authFailure !== 'other') {
        return { kind: 'auth_required' };
      }
      const message = err instanceof Error ? err.message : String(err);
      return { kind: 'error', message: redactSensitiveText(message) };
    }
  };
}

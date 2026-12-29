/**
 * Loaded tasks and everything that changes them. The screens call these
 * functions and draw the result; nothing here knows how it looks.
 */
import { homedir } from 'node:os';
import { sep } from 'node:path';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AuthDiagnosticSink } from '../lib/auth-diagnostic';
import { isFilesRequiredRejection } from '../lib/set-task-status';
import type { StudentStatusTrigger } from '../lib/types';
import type { TuiAuthActions } from './auth';
import { bucketStatus, createOnTrackTaskLoader, type LoadState, type TaskLoader } from './data';
import { createSetStatusRunner, type SetStatusRunner } from './status';
import { createSubmitActions, failureOf, isUnconfirmed, type SubmitActions } from './submit';
import {
  createTaskExtrasActions,
  type DownloadedArtifact,
  type ExtrasResult,
  type PrerequisiteInfo,
  type SubmissionStatusInfo,
  type TaskExtrasActions,
} from './task-extras';
import { humanizeStatus, type TuiTask } from './tasks';
import { printable, statusLabel } from './view-model';
import { track } from './writes';

/** The parts that reach the network or the disk. Tests pass their own. */
export interface Services {
  readonly load?: TaskLoader;
  readonly auth: TuiAuthActions;
  readonly setStatus?: SetStatusRunner;
  readonly extras?: TaskExtrasActions;
  readonly submit?: SubmitActions;
}

export interface Notice {
  readonly text: string;
  /** A file the text is about, shown after it. */
  readonly path?: string;
  readonly kind: 'info' | 'busy' | 'problem';
}

/** What OnTrack says about a task's submission, or that it could not be read. */
export type SubmissionRead = SubmissionStatusInfo | 'unreadable';

export type Download = 'taskPdf' | 'resources' | 'submissionPdf';

const NOTICE_MS = { info: 5000, busy: 60_000, problem: 8000 } as const;
const REFRESH_MS = 5 * 60_000;
const PDF_POLL_MS = 5000;

export function useStore(services: Services) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<Readonly<Record<string, SubmissionRead>>>({});
  const [prerequisites, setPrerequisites] = useState<
    Readonly<Record<string, readonly PrerequisiteInfo[]>>
  >({});
  const alive = useRef(true);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const warningTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Counts loads and writes, so an answer older than either is dropped. */
  const generation = useRef(0);
  const loading = useRef(false);
  const triedAt = useRef(0);
  /** Counts sign-outs. An answer asked for in an earlier session changes nothing. */
  const session = useRef(0);
  const ready = useRef(false);
  ready.current = state.kind === 'ready';
  const shown = useRef(state);
  shown.current = state;
  const detailed = useRef(new Set<string>());
  /** Tasks with a status on its way, and what the student has chosen for them since. */
  const writing = useRef(new Map<string, StudentStatusTrigger | null>());

  const inSession = useCallback(() => {
    const mine = session.current;
    return () => alive.current && mine === session.current;
  }, []);

  const say = useCallback((text: string, kind: Notice['kind'] = 'info', path?: string) => {
    if (!alive.current) return;
    clearTimeout(noticeTimer.current);
    setNotice({ text, kind, path });
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS[kind]);
  }, []);
  /** What was under way is done, and the screen shows it. */
  const done = useCallback(() => setNotice(null), []);
  /** Kept apart from the notice: the next "Saved" must not hide it. */
  const report = useCallback<AuthDiagnosticSink>((diagnostic) => {
    if (!alive.current) return;
    clearTimeout(warningTimer.current);
    setWarning(diagnostic.message);
    warningTimer.current = setTimeout(() => setWarning(null), NOTICE_MS.problem);
  }, []);

  const load = useMemo(
    () => services.load ?? createOnTrackTaskLoader(report),
    [services.load, report],
  );
  const setStatus = useMemo(
    () => services.setStatus ?? createSetStatusRunner(report),
    [services.setStatus, report],
  );
  const extras = useMemo(
    () => services.extras ?? createTaskExtrasActions(report),
    [services.extras, report],
  );
  const submit = useMemo((): SubmitActions => {
    const actions = services.submit ?? createSubmitActions(report);
    return {
      inspect: (path, allowExternal) => actions.inspect(path, allowExternal),
      run: (request) =>
        track(actions.run(request), (end) => {
          const problem =
            'error' in end
              ? isUnconfirmed(end.error)
                ? `The upload was not confirmed. Check OnTrack before you upload again. Operation key: ${request.idempotencyKey}`
                : `The upload failed. ${failureOf(end.error)}`
              : end.value.kind === 'auth_required'
                ? 'Nothing was uploaded, because your session expired'
                : null;
          return problem && `${titled(request.task)}: ${problem}`;
        }),
    };
  }, [services.submit, report]);

  const signedOut = useCallback(() => {
    session.current += 1;
    generation.current += 1;
    loading.current = false;
    detailed.current.clear();
    writing.current.clear();
    setSubmissions({});
    setPrerequisites({});
    setRefreshing(false);
    setState({ kind: 'auth_required' });
  }, []);

  const expired = useCallback(() => {
    signedOut();
    say('Your session expired', 'problem');
  }, [say, signedOut]);

  /** Load again. Tasks already on screen stay there until the answer arrives. */
  const refresh = useCallback(async () => {
    const mine = ++generation.current;
    loading.current = true;
    triedAt.current = Date.now();
    setRefreshing(true);
    const next = await load().catch((error: unknown): LoadState => ({
      kind: 'error',
      message: error instanceof Error ? error.message : String(error),
    }));
    if (!alive.current || mine !== generation.current) return;
    loading.current = false;
    setRefreshing(false);
    if (next.kind === 'auth_required') {
      if (ready.current) expired();
      else signedOut();
      return;
    }
    if (next.kind === 'ready') detailed.current.clear();
    if (next.kind === 'error' && ready.current) say(next.message, 'problem');
    else setState(next);
  }, [expired, load, say, signedOut]);

  const refreshIfOld = useCallback(() => {
    if (Date.now() - triedAt.current >= REFRESH_MS) void refresh();
  }, [refresh]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => {
      alive.current = false;
      clearTimeout(noticeTimer.current);
      clearTimeout(warningTimer.current);
    };
  }, [refresh]);

  /** What came back from a read, or a failure to show. Undefined when it no longer matters. */
  const settle = useCallback(
    async <T>(
      read: Promise<ExtrasResult<T>>,
    ): Promise<Exclude<ExtrasResult<T>, { kind: 'auth_required' }> | undefined> => {
      const current = inSession();
      const result = await read.catch((error: unknown): ExtrasResult<T> => ({
        kind: 'error',
        message: error instanceof Error ? error.message : String(error),
      }));
      if (!current()) return undefined;
      if (result.kind !== 'auth_required') return result;
      expired();
      return undefined;
    },
    [expired, inSession],
  );

  /** False when OnTrack did not say. What was known before then stays. */
  const readSubmission = useCallback(
    async (task: TuiTask): Promise<boolean> => {
      const result = await settle(extras.submissionStatus(task));
      if (!result) return true;
      const failed = result.kind === 'error';
      setSubmissions((now) => ({
        ...now,
        [task.id]: failed ? (now[task.id] ?? 'unreadable') : result.value,
      }));
      return !failed;
    },
    [extras, settle],
  );

  const readPrerequisites = useCallback(
    async (task: TuiTask): Promise<boolean> => {
      const result = await settle(extras.prerequisites(task));
      if (result?.kind === 'ok') {
        setPrerequisites((now) => ({ ...now, [task.id]: result.value }));
      }
      return result?.kind !== 'error';
    },
    [extras, settle],
  );

  /** Read what the task list does not carry, once per task and load. */
  const readDetails = useCallback(
    (task: TuiTask) => {
      if (detailed.current.has(task.id)) return;
      detailed.current.add(task.id);
      void Promise.all([readSubmission(task), readPrerequisites(task)]).then((read) => {
        // Opening the task again tries once more.
        if (read.includes(false)) detailed.current.delete(task.id);
      });
    },
    [readPrerequisites, readSubmission],
  );

  /** OnTrack renders an uploaded PDF in its own time; ask until it has. */
  const watchPdf = useCallback(
    (task: TuiTask) => {
      let timer: ReturnType<typeof setTimeout>;
      let watching = true;
      const wait = () => {
        timer = setTimeout(async () => {
          await readSubmission(task);
          if (watching) wait();
        }, PDF_POLL_MS);
      };
      wait();
      return () => {
        watching = false;
        clearTimeout(timer);
      };
    },
    [readSubmission],
  );

  const write = useCallback(
    async (task: TuiTask, trigger: StudentStatusTrigger): Promise<void> => {
      // Two writes on their way at once could land in either order.
      if (writing.current.has(task.id)) {
        writing.current.set(task.id, trigger);
        return;
      }
      if (trigger === task.statusRaw) return;
      writing.current.set(task.id, null);
      const mine = session.current;
      say(`Setting ${humanizeStatus(trigger)}`, 'busy');
      const chosenSince = () => {
        const next = writing.current.get(task.id);
        return next === trigger ? null : next;
      };
      const problemOf = (end: StatusEnd) => {
        const next = chosenSince();
        const problem = statusProblem(end, task, trigger);
        // Without an answer a second change could be overtaken by the first.
        return problem && next && !isAnswered(end)
          ? `${problem}. ${humanizeStatus(next)} was not sent`
          : problem;
      };
      const change = setStatus({ task, trigger }).catch(() => ({ kind: 'failed' }) as const);
      const outcome = await track(change, (end) => {
        const problem = 'value' in end ? problemOf(end.value) : null;
        return problem && `${titled(task)}: ${problem}`;
      });
      // Goes on after the student has quit: their last choice still has to be sent.
      if (mine !== session.current) return;
      const next = writing.current.get(task.id);
      const problem = problemOf(outcome);
      writing.current.delete(task.id);
      if (isExpired(outcome)) {
        expired();
        return;
      }
      if (outcome.kind === 'applied' || outcome.kind === 'remapped') {
        // Always the status the server returned, never the one asked for.
        const { after } = outcome;
        setState((now) => (now.kind === 'ready' ? withStatus(now, task.id, after) : now));
        if (problem) say(problem);
        else done();
        // A load that began before the change may not know about it.
        if (loading.current) void refresh();
        if (next) void write({ ...task, statusRaw: after }, next);
      } else if (problem) {
        say(problem, 'problem');
        if (next && next !== trigger && isAnswered(outcome)) void write(task, next);
      }
    },
    [done, expired, inSession, refresh, say, setStatus],
  );
  /** Set the status the student chose last. A menu can be older than the task behind it. */
  const changeStatus = useCallback(
    (task: TuiTask, trigger: StudentStatusTrigger) => {
      const { current } = shown;
      const fresh =
        current.kind === 'ready' ? current.tasks.find(({ id }) => id === task.id) : undefined;
      return write(fresh ?? task, trigger);
    },
    [write],
  );

  const download = useCallback(
    async (what: Download, task: TuiTask) => {
      say('Downloading', 'busy');
      const result = await settle<DownloadedArtifact | null>(
        what === 'taskPdf'
          ? extras.downloadTaskPdf(task)
          : what === 'resources'
            ? extras.downloadResources(task)
            : extras.downloadSubmissionPdf(task),
      );
      if (!result) return;
      if (result.kind === 'error') say(result.message, 'problem');
      else if (result.value === null) say('This task has no resources');
      else say('Saved', 'info', fromHome(result.value.path));
    },
    [extras, say, settle],
  );

  const signOut = useCallback(async () => {
    const current = inSession();
    say('Signing out', 'busy');
    try {
      // The files of the session go last. Quitting before that must not leave them.
      const { remoteSignOutFailed } = await track(services.auth.logout(report), (end) =>
        'error' in end
          ? 'Signing out did not finish. Run ontrack logout'
          : end.value.remoteSignOutFailed
            ? 'Signed out here, but OnTrack did not confirm it'
            : null,
      );
      if (!current()) return;
      signedOut();
      if (remoteSignOutFailed) say('Signed out here, but OnTrack did not confirm it', 'problem');
      else done();
    } catch {
      if (current()) say('Signing out did not finish. Try again', 'problem');
    }
  }, [done, inSession, report, say, services.auth, signedOut]);

  /** After an upload: what was read about this task is out of date. */
  const submitted = useCallback(
    (task: TuiTask) => {
      // The session may have ended while the files were on their way.
      if (!ready.current) return;
      detailed.current.delete(task.id);
      setSubmissions(({ [task.id]: _old, ...rest }) => rest);
      void readSubmission(task);
      void refresh();
    },
    [readSubmission, refresh],
  );

  return {
    state,
    refreshing,
    notice,
    warning,
    submissions,
    prerequisites,
    extras,
    submit,
    say,
    report,
    refresh,
    refreshIfOld,
    signedOut,
    expired,
    readDetails,
    watchPdf,
    changeStatus,
    download,
    signOut,
    submitted,
  };
}

export type Store = ReturnType<typeof useStore>;

const fromHome = (path: string) =>
  path.startsWith(homedir() + sep) ? `~${path.slice(homedir().length)}` : path;

type Ready = Extract<LoadState, { kind: 'ready' }>;

const withStatus = (state: Ready, id: string, statusRaw: string): Ready => ({
  ...state,
  tasks: state.tasks.map((task) =>
    task.id === id ? { ...task, statusRaw, status: bucketStatus(statusRaw) } : task,
  ),
});

type StatusEnd = Awaited<ReturnType<SetStatusRunner>> | { readonly kind: 'failed' };

const isExpired = (end: StatusEnd) =>
  end.kind === 'auth_required' || (end.kind === 'rejected' && end.error.authFailure !== 'other');

/** OnTrack has said what became of the change, so the next one cannot meet it on the way. */
const isAnswered = (end: StatusEnd): boolean =>
  !isExpired(end) && end.kind !== 'unknown' && end.kind !== 'failed';

/** What the list does not show by itself about a change of status. */
function statusProblem(
  end: StatusEnd,
  task: TuiTask,
  trigger: StudentStatusTrigger,
): string | null {
  if (isExpired(end)) return 'The status was not changed, because your session expired';
  switch (end.kind) {
    case 'remapped':
      return `OnTrack set ${humanizeStatus(end.after)} instead of ${humanizeStatus(trigger)}`;
    case 'refused':
      return `OnTrack kept ${statusLabel(task)}`;
    case 'rejected':
      return isFilesRequiredRejection(end.error, trigger)
        ? 'This task needs its files uploaded first'
        : `OnTrack rejected the change (${end.error.status})`;
    case 'unknown':
      return 'No answer from OnTrack. Refresh to see the current status';
    case 'failed':
      return 'The status could not be changed';
    default:
      return null;
  }
}

/** A task named in a line of its own, outside the list. */
const titled = (task: TuiTask) => printable(`${task.unit} ${task.title}`);

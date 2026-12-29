/**
 * What the screens show, worked out from the loaded tasks. No React and no I/O,
 * and nothing of Node: the website runs this in the browser.
 */
import { humanizeStatus, type TaskStatus, type TuiTask } from './tasks';
import type { Theme } from './theme';

/**
 * Commands to a terminal: a string for it to act on, such as a window title or
 * a link, then a control sequence, such as a colour, then the short ones.
 */
const ESCAPES =
  /\u001B(?:[\]PX^_][^\u0007\u001B]*(?:\u0007|\u001B\\)|\[[0-?]*[ -/]*[@-~]|[ -/]*[0-~])/gu;

export const withoutEscapes = (text: string) => text.replace(ESCAPES, '');

/**
 * Text from the server as it can be drawn: no escape sequences, control
 * characters or marks that turn the reading direction around, and no half
 * characters. Line breaks stay only where text may wrap.
 */
export function printable(text: string, lines = false): string {
  const clean = withoutEscapes(text.toWellFormed())
    .replace(/\r\n?/gu, '\n')
    .replace(/\t/gu, ' ')
    .replace(/[^\P{Cc}\n]|[\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu, '');
  return lines ? clean.trim() : clean.replace(/\s*\n\s*/gu, ' ').trim();
}

export type ViewId = 'active' | 'submitted' | 'done' | 'all';

const OPEN: readonly TaskStatus[] = ['need_help', 'working_on_it', 'not_started'];
const WITH_STAFF: readonly TaskStatus[] = ['ready_for_feedback', 'assess_in_portfolio'];
const ORDER: readonly TaskStatus[] = [...OPEN, ...WITH_STAFF, 'complete'];

export const VIEWS: readonly {
  readonly id: ViewId;
  readonly label: string;
  readonly has: (task: TuiTask) => boolean;
}[] = [
  { id: 'active', label: 'Active', has: (task) => OPEN.includes(task.status) },
  { id: 'submitted', label: 'Submitted', has: (task) => WITH_STAFF.includes(task.status) },
  { id: 'done', label: 'Done', has: (task) => task.status === 'complete' },
  { id: 'all', label: 'All tasks', has: () => true },
];

export const viewOf = (id: ViewId) => VIEWS.find((view) => view.id === id)!;

/** The status as OnTrack names it; the six display states are only for icons and order. */
export function statusLabel(task: TuiTask): string {
  return humanizeStatus(task.statusRaw ?? task.status);
}

/** Whether a task to finish first has come as far as it has to. */
export function meets(task: TuiTask, required: string): boolean {
  return (
    task.status === 'complete' ||
    task.statusRaw === required ||
    (required === 'ready_for_feedback' && WITH_STAFF.includes(task.status))
  );
}

/** "P1: Algorithm design" is the task P1, called "Algorithm design". */
export function splitTitle(title: string): { code: string; name: string } {
  const clean = printable(title);
  const match = /^(\S{1,12}): (.+)$/u.exec(clean);
  return match ? { code: match[1]!, name: match[2]! } : { code: '', name: clean };
}

export interface Group {
  readonly label: string;
  readonly status: TaskStatus;
  readonly tasks: readonly TuiTask[];
}

/** Tasks under their status, the ones that need work first, then by due date. */
export function groupTasks(tasks: readonly TuiTask[]): Group[] {
  const groups = new Map<string, TuiTask[]>();
  for (const task of tasks) {
    const label = statusLabel(task);
    const group = groups.get(label);
    if (group) group.push(task);
    else groups.set(label, [task]);
  }
  return [...groups]
    .map(([label, members]) => ({
      label,
      status: members[0]!.status,
      // Infinity minus Infinity is NaN, which `||` skips, so undated tasks sort by title.
      tasks: members.toSorted(
        (a, b) =>
          (a.dueInDays ?? Infinity) - (b.dueInDays ?? Infinity) || compare(a.title, b.title),
      ),
    }))
    .toSorted(
      (a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || compare(a.label, b.label),
    );
}

export const compare = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

/** Every word of the query somewhere in the text. */
export function matchesWords(text: string, query: string): boolean {
  const inside = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/u)
    .every((word) => inside.includes(word));
}

export const matchesQuery = (task: TuiTask, query: string) =>
  matchesWords(`${task.title} ${task.unit} ${statusLabel(task)}`, query);

export function dueLabel(task: TuiTask): string {
  const days = task.dueInDays;
  if (days === null) return '';
  // Nothing is late once it is with staff.
  if (task.status === 'complete' || days > 7 || (days < 0 && !OPEN.includes(task.status))) {
    return task.due;
  }
  if (days < -1) return `${-days} days late`;
  if (days === -1) return '1 day late';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

/** Only a deadline the student can still act on gets a colour. */
export function dueColor(task: TuiTask, theme: Pick<Theme, 'muted' | 'soon' | 'urgent'>): string {
  const days = task.dueInDays;
  if (days === null || !OPEN.includes(task.status) || days > 3) return theme.muted;
  return days < 0 ? theme.urgent : theme.soon;
}

/** How long until the next sign-in, once that is less than two days away. */
export function sessionNotice(signInDueAt: string | null, now: number): string | null {
  if (!signInDueAt) return null;
  const minutes = Math.floor((Date.parse(signInDueAt) - now) / 60_000);
  if (!Number.isFinite(minutes) || minutes >= 48 * 60) return null;
  if (minutes < 0) return 'Session expired';
  if (minutes < 60) return `Sign in again in ${Math.max(1, minutes)} min`;
  return `Sign in again in ${Math.floor(minutes / 60)} h`;
}

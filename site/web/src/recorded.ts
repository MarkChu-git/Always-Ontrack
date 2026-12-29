/** What the real CLI printed against the repository's mock of OnTrack. See scripts/record.ts. */
import data from '@site/ui/recorded.json';

export const { session, upload } = data;

interface TasksList {
  data: { tasks: { rows: [abbr: string, status: string, due: string][] } };
}
/** One unit of the tasks in home/tui-tasks.ts, as an agent gets them. */
export const rows = (JSON.parse(data.tasks) as TasksList).data.tasks.rows;

const sum = (key: 'before' | 'after') => session.reduce((all, step) => all + step[key], 0);
export const sessionBytes = { before: sum('before'), after: sum('after') };
export const kilobytes = (bytes: number) =>
  bytes < 1000 ? `${bytes} B` : `${(bytes / 1000).toFixed(bytes < 10_000 ? 1 : 0)} KB`;

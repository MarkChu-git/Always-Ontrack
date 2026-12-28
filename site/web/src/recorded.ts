/** What the real CLI printed against the repository's mock of OnTrack. See scripts/record.ts. */
import data from '@site/ui/recorded.json';

export const { session, upload } = data;

interface Lean {
  data: { tasks: { columns: string[]; rows: [abbr: string, status: string, due: string][] } };
}
interface Full {
  data: { tasks: { abbreviation: string; name: string; unit_code: string; status: string; due_date: string }[] };
}
export const lean = (JSON.parse(data.tasks.lean) as Lean).data.tasks;
export const full = (JSON.parse(data.tasks.full) as Full).data.tasks;
/** Bytes an agent reads for the same list, before and after asking for less. */
export const listBytes = { full: data.tasks.full.trim().length, lean: data.tasks.lean.trim().length };

const sum = (key: 'before' | 'after') => session.reduce((all, step) => all + step[key], 0);
export const sessionBytes = { before: sum('before'), after: sum('after') };
export const kilobytes = (bytes: number) =>
  bytes < 1000 ? `${bytes} B` : `${(bytes / 1000).toFixed(bytes < 10_000 ? 1 : 0)} KB`;

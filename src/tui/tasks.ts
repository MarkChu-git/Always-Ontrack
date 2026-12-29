/**
 * The TUI's task model. src/tui/data.ts (`viewToTuiTask`) maps Student Task
 * Views onto it. The website shows it too, so nothing here may need Node.
 */
import type { StudentStatusTrigger } from '../lib/types';

export type TaskStatus =
  | 'not_started'
  | 'working_on_it'
  | 'need_help'
  | 'ready_for_feedback'
  | 'assess_in_portfolio'
  | 'complete';

export interface UploadSlot {
  key: string;
  name: string;
}

export interface TuiTask {
  id: string;
  /** Owning project/task-definition ids, needed by the write paths. */
  projectId: number;
  taskDefinitionId: number;
  unit: string;
  title: string;
  status: TaskStatus;
  /** The un-bucketed OnTrack workflow status, e.g. 'fix_and_resubmit'. */
  statusRaw?: string;
  due: string;
  /** Days until the effective due date; negative means overdue, null means no date. */
  dueInDays: number | null;
  description: string;
  /** Evidence slots the server expects for a submission; empty means free-form. */
  uploadRequirements: UploadSlot[];
  /** Assessed only in the portfolio: OnTrack refuses files for feedback without a comment. */
  portfolioOnly?: boolean;
}

/** The statuses a student may set, in the order OnTrack's own menu has them. */
export const TRIGGERS: readonly StudentStatusTrigger[] = [
  'not_started',
  'working_on_it',
  'need_help',
  'ready_for_feedback',
  'assess_in_portfolio',
];

/** Humanize a raw OnTrack status ('fix_and_resubmit' → 'Fix and resubmit'). */
export function humanizeStatus(raw: string): string {
  const spaced = raw.replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export const STATUS_ICON: Record<TaskStatus, string> = {
  not_started: '○',
  working_on_it: '◐',
  need_help: '✕',
  ready_for_feedback: '●',
  assess_in_portfolio: '◆',
  complete: '✓',
};

import * as stylex from '@stylexjs/stylex';

import type { TaskStatus } from '../../../../src/tui/tasks';

const ring = (r: number) => `M${8 - r} 8a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** How far along a task is, as a pie. The shapes are those of src/tui/icons.tsx. */
const PIE: Partial<Record<TaskStatus, string>> = {
  working_on_it: 'M8 4.75a3.25 3.25 0 0 1 0 6.5Z',
  ready_for_feedback: 'M8 8V4.75A3.25 3.25 0 1 1 4.75 8Z',
  assess_in_portfolio: ring(3.25),
};
/** Drawn in the colour behind the icon, on a filled disc. */
const MARK: Partial<Record<TaskStatus, string>> = {
  complete: 'M5.4 8.2 7.2 10l3.5-3.8',
  need_help: 'M8 4.9v3.6M8 11v.05',
};

interface StatusIconProps {
  status: TaskStatus;
  color: string;
  behind: string;
}

export const StatusIcon = ({ status, color, behind }: StatusIconProps) => (
  <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.icon)}>
    {MARK[status] ? (
      <>
        <path d={ring(7)} fill={color} />
        <path d={MARK[status]} stroke={behind} strokeWidth={1.8} />
      </>
    ) : (
      <path d={ring(6)} stroke={color} strokeWidth={1.6} />
    )}
    {PIE[status] && <path d={PIE[status]} fill={color} />}
  </svg>
);

/** The Lucide icons of the terminal app, as paths: the site does not depend on Lucide. */
const LINES = {
  upload: 'M12 3v12M17 8l-5-5-5 5M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
  download: 'M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5',
  folder:
    'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2ZM12 10v6M15 13l-3 3-3-3',
  file: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2zM14 2v5a1 1 0 0 0 1 1h5M9 15l2 2 4-4',
  search: 'M21 21l-4.34-4.34M3 11a8 8 0 1 0 16 0a8 8 0 1 0-16 0',
  book: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20',
  check: 'M20 6 9 17l-5-5',
  down: 'M6 9l6 6 6-6',
  up: 'M18 15l-6-6-6 6',
  active: 'M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0',
  submitted:
    'M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04zM20.7 3.3 9.34 14.66',
  done: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M16 9l-5.5 5.5L8 12',
  all: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83zM2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17',
  refresh:
    'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5',
  theme:
    'M12 2v2M14.837 16.385a6 6 0 1 1-7.223-7.222c.624-.147.97.66.715 1.248a4 4 0 0 0 5.26 5.259c.589-.255 1.396.09 1.248.715M16 12a4 4 0 0 0-4-4M19 5l-1.256 1.256M20 12h2',
} as const;
export type IconName = keyof typeof LINES;

export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stylex.props(styles.icon)}>
    <path d={LINES[name]} stroke="currentColor" strokeWidth={2} />
  </svg>
);

const styles = stylex.create({
  icon: {
    flex: 'none',
    width: '1.125em',
    height: '1.125em',
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  },
});

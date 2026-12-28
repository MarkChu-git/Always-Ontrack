import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';

import { STATUS_ICON, type TaskStatus } from '../../../../src/tui/tasks';

/** The characters the terminal uses, drawn, because fonts on the web differ too much on them. */
const SHAPES: Record<string, ReactNode> = {
  '○': <circle cx="8" cy="8" r="5.25" fill="none" />,
  '◐': (
    <>
      <circle cx="8" cy="8" r="5.25" fill="none" />
      <path d="M8 2.75a5.25 5.25 0 0 0 0 10.5Z" />
    </>
  ),
  '●': <circle cx="8" cy="8" r="5.25" />,
  '◆': <path d="m8 2.25 5.25 5.75L8 13.75 2.75 8Z" />,
  '✕': <path d="m4 4 8 8M12 4l-8 8" fill="none" />,
  '✓': <path d="m3 8.5 3.4 3.4L13 4.6" fill="none" />,
};

export const StatusIcon = ({ status, color }: { status: TaskStatus; color?: string }) => (
  <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.icon)} style={{ color }}>
    {SHAPES[STATUS_ICON[status]] ?? <text x="8" y="12" textAnchor="middle">{STATUS_ICON[status]}</text>}
  </svg>
);

const styles = stylex.create({
  icon: {
    display: 'inline-block',
    flex: 'none',
    alignSelf: 'center',
    width: '1em',
    height: '1em',
    verticalAlign: '-0.125em',
    fill: 'currentColor',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  },
});

import { pane, type } from '@site/ui/styles';
import { color, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';

import { humanizeStatus, type TaskStatus } from '../../../../src/tui/tasks';
import { darkTheme } from '../../../../src/tui/theme';
import { full, lean } from '../recorded';
import { StatusIcon } from './icons';
import { Section } from './section';

const tint = (status: string) => darkTheme.status[status as TaskStatus];
const day = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** One list, read by a person on one side of the line and by an agent on the other. */
export function Split() {
  const [at, setAt] = useState(52);
  return (
    <Section
      title="You read it one way. Your agent reads it another."
      text="Both ask the same command. People get a table, agents get rows with a fixed schema. Drag the line."
    >
      <div {...stylex.props(pane.glass, styles.figure)}>
        <div {...stylex.props(styles.side, styles.human)} style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>
          <ul {...stylex.props(styles.rows)}>
            {full.map((task) => (
              <li key={task.abbreviation} {...stylex.props(styles.row)}>
                <StatusIcon status={task.status as TaskStatus} color={tint(task.status)} />
                <span {...stylex.props(styles.name)}>
                  <span {...stylex.props(type.quiet)}>{task.abbreviation}</span> {task.name}
                </span>
                <span {...stylex.props(styles.status)}>{humanizeStatus(task.status as TaskStatus)}</span>
                <span {...stylex.props(type.numbers, styles.due)}>{day(task.due_date)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div
          aria-hidden="true"
          {...stylex.props(styles.side, styles.agent)}
          style={{ clipPath: `inset(0 0 0 ${at}%)` }}
        >
          <ul {...stylex.props(type.code, styles.rows)}>
            {lean.rows.map(([abbr, status, due]) => (
              <li key={abbr} {...stylex.props(styles.row, styles.json)}>
                <span>
                  [<b {...stylex.props(styles.value)}>"{abbr}"</b>,
                  <b {...stylex.props(styles.value)} style={{ color: tint(status) }}>
                    "{status}"
                  </b>
                  ,<b {...stylex.props(styles.value)}>"{due}"</b>],
                </span>
              </li>
            ))}
          </ul>
        </div>
        <span aria-hidden="true" {...stylex.props(pane.glass, styles.edge)} />
        <div aria-hidden="true" {...stylex.props(styles.line)} style={{ insetInlineStart: `${at}%` }}>
          <span {...stylex.props(styles.grip)} />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={0.5}
          value={at}
          onChange={(event) => setAt(Number(event.target.value))}
          aria-label="How much of the list is shown as a person sees it"
          {...stylex.props(styles.range)}
        />
      </div>
    </Section>
  );
}

const styles = stylex.create({
  figure: {
    position: 'relative',
    overflow: 'hidden',
    outline: { default: 'none', ':focus-within': '2px solid rgb(255 255 255 / 0.4)' },
    outlineOffset: 3,
  },
  side: { paddingBlock: { default: '1.5rem', [when.phone]: '1rem' } },
  human: { backgroundColor: 'rgb(255 255 255 / 0.02)' },
  agent: {
    position: 'absolute',
    inset: 0,
    backgroundColor: '#0b0d12',
    backgroundImage: 'linear-gradient(90deg, rgb(77 155 255 / 0.05), transparent)',
  },
  edge: { position: 'absolute', inset: 0, pointerEvents: 'none', backgroundColor: 'transparent' },
  rows: { display: 'grid' },
  row: {
    display: 'grid',
    gridTemplateColumns: {
      default: '1.25rem minmax(0, 1fr) 12rem 5rem',
      [when.phone]: '1.25rem minmax(0, 1fr) 3.5rem',
    },
    alignItems: 'center',
    gap: '0.75rem',
    height: { default: '3.375rem', [when.phone]: '2.875rem' },
    paddingInline: { default: '2rem', [when.phone]: '1rem' },
    fontSize: { default: '1.0625rem', [when.phone]: '0.875rem' },
    fontWeight: 480,
  },
  json: {
    gridTemplateColumns: '1fr',
    justifyItems: 'end',
    fontSize: { default: '1rem', [when.phone]: '0.6875rem' },
    whiteSpace: 'nowrap',
    color: color.faint,
  },
  value: { fontWeight: 480, color: '#c9d4e3' },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  status: { color: color.quiet, textTransform: 'capitalize', display: { default: 'block', [when.phone]: 'none' } },
  due: { textAlign: 'end', color: color.quiet },
  line: {
    position: 'absolute',
    insetBlock: 0,
    width: 1,
    backgroundColor: color.blue,
    boxShadow: '0 0 24px 1px rgb(77 155 255 / 0.55), 0 0 90px 12px rgb(77 155 255 / 0.22)',
    pointerEvents: 'none',
  },
  grip: {
    position: 'absolute',
    top: '50%',
    insetInlineStart: -3,
    width: 7,
    height: 44,
    marginTop: -22,
    borderRadius: 99,
    backgroundColor: '#dbe9ff',
    boxShadow: '0 0 18px rgb(77 155 255 / 0.9)',
  },
  range: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    margin: 0,
    opacity: 0,
    cursor: 'ew-resize',
    touchAction: 'pan-y',
  },
});

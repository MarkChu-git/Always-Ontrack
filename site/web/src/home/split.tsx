import { pane, type } from '@site/ui/styles';
import { color, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';

import type { TaskStatus } from '../../../../src/tui/tasks';
import { darkTheme } from '../../../../src/tui/theme';
import { dueColor, dueLabel, splitTitle, statusLabel } from '../../../../src/tui/view-model';
import { rows } from '../recorded';
import { StatusIcon } from '@site/ui/tui/icons';
import { Section } from './section';
import { TASKS } from '@site/ui/tui/tui-tasks';

const tint = (status: string) => darkTheme.status[status as TaskStatus];
/** The same tasks, in the words of the terminal app. */
const tasks = rows.map(([abbr]) => TASKS.find(({ id }) => id === abbr)!);

/** How far the text runs into the light of the line. */
const FADE = '2.5rem';

/** One list, read by a person on one side of the line and by an agent on the other. */
export function Split() {
  const [at, setAt] = useState(46);
  return (
    <Section title={
        <>
          You read it one way.
          <br />
          Your agent, another.
        </>
      }>
      <div {...stylex.props(pane.glass, styles.figure)}>
        <div {...stylex.props(styles.side, styles.human)} style={{ maskImage: `linear-gradient(90deg, #000 calc(${at}% - ${FADE}), transparent ${at}%)` }}>
          <ul {...stylex.props(styles.rows)}>
            {tasks.map((task) => (
              <li key={task.id} {...stylex.props(styles.row)}>
                <StatusIcon status={task.status} color={tint(task.status)} behind={darkTheme.panel} />
                <span {...stylex.props(type.quiet)}>{task.id}</span>
                <span {...stylex.props(styles.name)}>{splitTitle(task.title).name}</span>
                <span {...stylex.props(styles.status)}>{statusLabel(task)}</span>
                <span {...stylex.props(type.numbers, styles.due)} style={{ color: dueColor(task, darkTheme) }}>
                  {dueLabel(task)}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div
          aria-hidden="true"
          {...stylex.props(styles.side, styles.agent)}
          style={{ maskImage: `linear-gradient(90deg, transparent ${at}%, #000 calc(${at}% + ${FADE}))` }}
        >
          <ul {...stylex.props(type.code, styles.rows)}>
            {rows.map(([abbr, status, due]) => (
              <li key={abbr} {...stylex.props(styles.row, styles.json)}>
                <span>
                  [<b {...stylex.props(styles.value)}>"{abbr}"</b>,
                </span>
                <span>
                  <b {...stylex.props(styles.value)} style={{ color: tint(status) }}>
                    "{status}"
                  </b>
                  ,
                </span>
                <span {...stylex.props(styles.last)}>
                  <b {...stylex.props(styles.value)}>"{due}"</b>],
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
      default: '1.25rem 1.75rem minmax(0, 1fr) 12rem 6rem',
      [when.phone]: '1.25rem 1.375rem minmax(0, 1fr) auto',
    },
    alignItems: 'center',
    gap: '0.75rem',
    height: { default: '3.375rem', [when.phone]: '2.875rem' },
    paddingInline: { default: '2rem', [when.phone]: '1rem' },
    fontSize: { default: '1.0625rem', [when.phone]: '0.875rem' },
    fontWeight: 480,
  },
  json: {
    // In columns, so that seven rows read as one table.
    gridTemplateColumns: { default: '7ch 22ch 14ch', [when.phone]: '6ch 21ch' },
    gap: 0,
    alignContent: 'center',
    justifyContent: 'end',
    fontSize: { default: '1rem', [when.phone]: '0.6875rem' },
    lineHeight: { default: 'inherit', [when.phone]: 1.5 },
    whiteSpace: 'nowrap',
    color: color.faint,
  },
  last: { gridColumnStart: { default: 'auto', [when.phone]: 2 } },
  value: { fontWeight: 480, color: '#c9d4e3' },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  status: { color: color.quiet, display: { default: 'block', [when.phone]: 'none' } },
  due: { textAlign: 'end' },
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

import { type } from '@site/ui/styles';
import { color, ease, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';

import { kilobytes, session, sessionBytes } from '../recorded';
import { Section } from './section';

const NAMES: Record<string, string> = {
  'discover commands': 'Learn the commands',
  'list projects': 'List units',
  'list tasks': 'List tasks',
  'what is due next': 'See what is due next',
};
const total = Math.round(sessionBytes.before / 1000);
const kept = Math.round(sessionBytes.after / 1000);

/** A square for every kilobyte of one session. The lit ones are those still sent. */
export function Bytes() {
  const grid = useRef<HTMLDivElement>(null);
  const [isLean, setLean] = useState(false);
  useEffect(() => {
    const sight = new IntersectionObserver(
      ([entry]) => {
        if (!entry!.isIntersecting) return;
        setLean(true);
        sight.disconnect();
      },
      { threshold: 0.6 },
    );
    sight.observe(grid.current!);
    return () => sight.disconnect();
  }, []);
  return (
    <Section
      title={`A whole session in ${kept} KB, not ${total}.`}
      text="Commands, units, tasks, what is due. An agent asks for the fields it needs, and the rest never reaches its context."
    >
      <div {...stylex.props(styles.figure)}>
        <div
          ref={grid}
          role="img"
          aria-label={`${total} squares, one for each kilobyte. ${kept} of them are lit.`}
          {...stylex.props(styles.grid)}
        >
          {Array.from({ length: total }, (_, index) => (
            <span
              key={index}
              {...stylex.props(styles.cell, isLean && (index < kept ? styles.lit : styles.out))}
              style={{ transitionDelay: isLean ? `${(total - index) * 9}ms` : undefined }}
            />
          ))}
        </div>
        <dl {...stylex.props(styles.steps)}>
          {session.map(({ label, before, after }) => (
            <div key={label} {...stylex.props(styles.step)}>
              <dt {...stylex.props(type.head)}>{NAMES[label] ?? label}</dt>
              <dd {...stylex.props(type.numbers, styles.numbers)}>
                <s {...stylex.props(styles.was)}>{kilobytes(before)}</s>
                <span>{kilobytes(after)}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Section>
  );
}

const styles = stylex.create({
  figure: {
    display: 'grid',
    gridTemplateColumns: { default: '7fr 5fr', [when.narrow]: '1fr' },
    alignItems: 'center',
    gap: { default: '4rem', [when.narrow]: '2.5rem' },
  },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(11, 1fr)', gap: { default: 8, [when.phone]: 5 } },
  cell: {
    aspectRatio: '1.35',
    borderRadius: { default: 7, [when.phone]: 4 },
    backgroundColor: 'rgb(255 255 255 / 0.2)',
    transitionProperty: 'background-color, box-shadow',
    transitionDuration: { default: '500ms', [when.calm]: '0ms' },
    transitionTimingFunction: ease.out,
  },
  out: { backgroundColor: 'rgb(255 255 255 / 0.035)', boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.035)' },
  lit: {
    backgroundColor: color.blue,
    boxShadow: '0 0 0 1px rgb(160 205 255 / 0.5), 0 0 28px rgb(77 155 255 / 0.65), 0 0 90px rgb(77 155 255 / 0.3)',
  },
  steps: { display: 'grid' },
  step: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: '1rem',
    paddingBlock: '1.125rem',
    borderBlockStartWidth: { default: 1, ':first-child': 0 },
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: color.line,
  },
  numbers: { display: 'flex', gap: '1rem', fontSize: '1.0625rem', fontWeight: 560, whiteSpace: 'nowrap' },
  was: { color: color.faint, fontWeight: 450 },
});

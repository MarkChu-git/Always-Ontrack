import { type } from '@site/ui/styles';
import { color, ease, glow, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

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
    <Section title={`Your agent reads ${kept} KB, not ${total}.`}>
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
              style={{ '--late': `${(total - index) * 4}ms` } as CSSProperties}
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
    gap: { default: '4rem', [when.narrow]: '2.5rem' },
  },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(11, 1fr)', gap: { default: 8, [when.phone]: 5 } },
  cell: {
    aspectRatio: '1.35',
    borderRadius: { default: 7, [when.phone]: 4 },
    backgroundColor: 'light-dark(rgb(9 10 12 / 0.16), rgb(255 255 255 / 0.2))',
    transitionProperty: 'background-color, box-shadow',
    transitionDuration: { default: '280ms', [when.calm]: '0ms' },
    transitionDelay: { default: 'var(--late)', [when.calm]: '0ms' },
    transitionTimingFunction: ease.out,
  },
  out: {
    backgroundColor: 'light-dark(rgb(9 10 12 / 0.03), rgb(255 255 255 / 0.035))',
    boxShadow: 'inset 0 0 0 1px light-dark(rgb(9 10 12 / 0.04), rgb(255 255 255 / 0.035))',
  },
  lit: {
    backgroundColor: color.blue,
    boxShadow: `0 0 0 1px light-dark(rgb(${glow.blue} / 0.4), rgb(160 205 255 / 0.5)), 0 0 28px light-dark(rgb(${glow.blue} / 0.35), rgb(77 155 255 / 0.65)), 0 0 90px light-dark(rgb(${glow.blue} / 0.16), rgb(77 155 255 / 0.3))`,
  },
  steps: { display: 'grid', gridAutoRows: '1fr' },
  step: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '1rem',
    paddingBlock: { default: 0, [when.narrow]: '1.125rem' },
    borderBlockStartWidth: { default: 1, ':first-child': 0 },
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: color.line,
  },
  numbers: {
    display: 'grid',
    gridTemplateColumns: '4.5rem 4.5rem',
    textAlign: 'end', 
    fontSize: '1.0625rem',
    fontWeight: 560,
    whiteSpace: 'nowrap',
  },
  was: { color: color.faint, fontWeight: 450 },
});

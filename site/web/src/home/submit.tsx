import { Button } from '@astryxdesign/core/Button';
import { pane, type } from '@site/ui/styles';
import { color, ease, glow, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { Fragment, useState } from 'react';

import { upload } from '../recorded';
import { Section } from './section';

type Step = 'dry' | 'sent' | 'again';

const lines = (text: string) => text.split('\n').filter((line) => line.trim() && !/[│┌└├]/u.test(line));
const SAID: Record<Step, string[]> = {
  dry: lines(upload.preview),
  // Of the recorded answers, the lines that say what happened.
  sent: lines(upload.confirmed).filter((line) => /accepted|state/u.test(line)),
  again: upload.replayed
    .split('\n')
    .filter((line) => /"(?:replayed|state)"/u.test(line))
    .map((line) => line.trim().replace(/,$/u, '')),
};
const REQUESTS: Record<Step, number> = {
  dry: upload.writes[0]!,
  sent: upload.writes[1]!,
  again: upload.writes[2]!,
};
const NEXT: Record<Step, string> = {
  dry: 'Run it with --confirm',
  sent: 'Run the same again',
  again: 'Start over',
};
const AFTER: Record<Step, Step> = { dry: 'sent', sent: 'again', again: 'dry' };

const STEPS = Object.keys(AFTER) as Step[];

const COMMAND = ['ontrack submission upload', '--project-id 87', '--abbr C1', '--file ./report.pdf'];
const CONFIRM = ['--confirm', '--idempotency-key c1-report-v1'];

/** A command that breaks between its options, never inside one. */
const Words = ({ of: words }: { of: string[] }) =>
  words.map((word) => (
    <Fragment key={word}>
      <span {...stylex.props(styles.whole)}>{word}</span>{' '}
    </Fragment>
  ));

/** The way of a file to OnTrack, with the gap that only --confirm closes. */
export function Submit() {
  const [step, setStep] = useState<Step>('dry');
  const isOpen = step === 'sent' || step === 'again';
  return (
    <Section title="Nothing is sent until you say so.">
      <div {...stylex.props(pane.glass, pane.figure, styles.figure)}>
        <div {...stylex.props(styles.road)}>
          <div {...stylex.props(styles.place)}>
            <svg viewBox="0 0 40 48" aria-hidden="true" {...stylex.props(styles.file)}>
              <path d="M5 1.5h20.5L38.5 14v29a3.5 3.5 0 0 1-3.5 3.5H5A3.5 3.5 0 0 1 1.5 43V5A3.5 3.5 0 0 1 5 1.5Z" />
              <path d="M25.5 1.5V11a3 3 0 0 0 3 3h10M10 25h20M10 32h13" />
            </svg>
            <span {...stylex.props(type.small, styles.label)}>report.pdf</span>
          </div>
          <div aria-hidden="true" {...stylex.props(styles.track)}>
            <span {...stylex.props(styles.half, styles.lit)} />
            <span {...stylex.props(styles.gate, isOpen && styles.gateOpen)} />
            <span {...stylex.props(styles.half, styles.ahead, isOpen && styles.arrived)} />
            {(step === 'dry' || step === 'sent') && (
              <span key={step} {...stylex.props(styles.spark, step === 'dry' ? styles.bounce : styles.pass)} />
            )}
          </div>
          <div {...stylex.props(styles.place)}>
            <span {...stylex.props(type.numbers, styles.count, isOpen && styles.counted)}>{REQUESTS[step]}</span>
            <span {...stylex.props(type.small, styles.label)}>sent to OnTrack</span>
          </div>
        </div>

        <div {...stylex.props(styles.below)}>
          <div aria-live="polite" {...stylex.props(type.code, styles.terminal)}>
            {/* All of them are there, one over the other, so the tallest keeps the height. */}
            {STEPS.map((one) => (
              <div key={one} {...stylex.props(styles.said, one !== step && styles.unsaid)}>
                <p>
                  <span {...stylex.props(styles.dollar)}>$ </span>
                  <Words of={COMMAND} />
                  {one !== 'dry' && (
                    <span {...stylex.props(styles.confirm)}>
                      <Words of={CONFIRM} />
                    </span>
                  )}
                </p>
                <div {...stylex.props(styles.output)}>
                  {SAID[one].map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <Button
            label={NEXT[step]}
            variant={step === 'again' ? 'secondary' : 'primary'}
            onClick={() => setStep(AFTER[step])}
            xstyle={styles.act}
          />
        </div>
      </div>
    </Section>
  );
}

const go = stylex.keyframes({ from: { left: '0%' }, '90%': { opacity: 1 }, to: { left: '100%', opacity: 0 } });
const turnBack = stylex.keyframes({
  '0%': { left: '0%' },
  '45%': { left: '46%', opacity: 1 },
  '100%': { left: '0%', opacity: 0 },
});

const styles = stylex.create({
  figure: { overflow: 'hidden' },
  road: {
    display: 'grid',
    gridTemplateColumns: { default: '8rem 1fr 9rem', [when.phone]: 'auto 1fr auto' },
    alignItems: 'center',
    gap: { default: '1.5rem', [when.phone]: '0.625rem' },
    padding: { default: '4rem 3.5rem', [when.phone]: '2.5rem 1.25rem' },
  },
  place: { display: 'grid', justifyItems: 'center', gap: '0.875rem', textAlign: 'center' },
  file: {
    width: { default: 50, [when.phone]: 40 },
    height: { default: 60, [when.phone]: 48 },
    fill: 'light-dark(rgb(9 10 12 / 0.03), rgb(255 255 255 / 0.06))',
    stroke: 'light-dark(#3b414b, #e6ebf2)',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  },
  label: { color: color.quiet, whiteSpace: 'nowrap' },
  count: {
    fontSize: { default: '3.75rem', [when.phone]: '3rem' },
    lineHeight: 1,
    fontWeight: 600,
    letterSpacing: '-0.04em',
    color: color.faint,
    transitionProperty: 'color, text-shadow',
    transitionDuration: { default: '240ms', [when.calm]: '0ms' },
  },
  counted: { color: color.text, textShadow: `0 0 36px light-dark(rgb(${glow.mint} / 0.45), rgb(80 227 194 / 0.8))` },
  track: { position: 'relative', display: 'flex', alignItems: 'center', height: 48 },
  half: {
    flex: 1,
    height: 2,
    borderRadius: 2,
    transitionProperty: 'background-color, box-shadow',
    transitionDuration: { default: '240ms', [when.calm]: '0ms' },
  },
  // Dots, for as long as nothing has gone this way.
  ahead: { backgroundImage: 'radial-gradient(circle, light-dark(rgb(9 10 12 / 0.35), rgb(255 255 255 / 0.3)) 1px, transparent 1.2px)', backgroundSize: '10px 2px' },
  lit: { backgroundColor: color.blue, boxShadow: `0 0 18px light-dark(rgb(${glow.blue} / 0.35), rgb(77 155 255 / 0.7))` },
  arrived: { backgroundImage: 'none', backgroundColor: color.mint, boxShadow: `0 0 18px light-dark(rgb(${glow.mint} / 0.35), rgb(80 227 194 / 0.7))`, transitionDelay: { default: '160ms', [when.calm]: '0ms' } },
  gate: {
    width: { default: 72, [when.phone]: 28 },
    height: 2,
    backgroundImage: `linear-gradient(90deg, ${color.blue}, ${color.mint})`,
    transform: 'scaleX(0)',
    transformOrigin: 'left',
    transitionProperty: 'transform',
    transitionDuration: { default: '200ms', [when.calm]: '0ms' },
    transitionTimingFunction: ease.out,
  },
  gateOpen: { transform: 'scaleX(1)' },
  spark: {
    position: 'absolute',
    top: '50%',
    width: 10,
    height: 10,
    margin: '-5px 0 0 -5px',
    borderRadius: 99,
    backgroundColor: `light-dark(rgb(${glow.blue}), #fff)`,
    boxShadow: `0 0 22px 6px light-dark(rgb(${glow.blue} / 0.4), rgb(120 180 255 / 0.9))`,
    opacity: 0,
    animationTimingFunction: 'cubic-bezier(0.45, 0, 0.2, 1)',
    display: { default: 'block', [when.calm]: 'none' },
  },
  bounce: { animationName: turnBack, animationDuration: '1100ms' },
  pass: { animationName: go, animationDuration: '850ms' },
  below: {
    display: 'grid',
    gridTemplateColumns: { default: '1fr auto', [when.narrow]: '1fr' },
    alignItems: 'start',
    gap: '1.5rem 3rem',
    padding: { default: '2rem 2.5rem', [when.phone]: '1.25rem' },
    borderBlockStartWidth: 1,
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: color.line,
    backgroundColor: 'light-dark(rgb(9 10 12 / 0.025), rgb(0 0 0 / 0.25))',
  },
  terminal: {
    display: 'grid',
    minWidth: 0,
    fontSize: { default: '0.875rem', [when.phone]: '0.75rem' },
    lineHeight: 1.65,
  },
  whole: { whiteSpace: 'nowrap' },
  dollar: { color: color.faint },
  confirm: { color: 'light-dark(#08775c, #50e3c2)' },
  output: { marginTop: '0.375rem', color: color.quiet },
  said: { gridArea: '1 / 1', minWidth: 0, overflowWrap: 'anywhere' },
  unsaid: { visibility: 'hidden' },
  // As wide as its longest label, so that the command beside it never wraps anew.
  act: { justifySelf: 'start', width: '13.5rem' },
});

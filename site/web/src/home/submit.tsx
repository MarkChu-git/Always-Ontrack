import { control, pane, type } from '@site/ui/styles';
import { color, ease, font, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { Fragment, useState } from 'react';

import { upload } from '../recorded';
import { Section } from './section';

type Step = 'ready' | 'dry' | 'sent' | 'again';

const lines = (text: string) => text.split('\n').filter((line) => line.trim() && !/[│┌└├]/u.test(line));
const SAID: Record<Step, string[]> = {
  ready: [],
  dry: lines(upload.preview),
  sent: lines(upload.confirmed),
  // The two lines of the recorded answer that differ from the first one.
  again: upload.replayed
    .split('\n')
    .filter((line) => /"(?:replayed|state)"/u.test(line))
    .map((line) => line.trim().replace(/,$/u, '')),
};
const REQUESTS: Record<Step, number> = {
  ready: 0,
  dry: upload.writes[0]!,
  sent: upload.writes[1]!,
  again: upload.writes[2]!,
};
const NEXT: Record<Step, string> = {
  ready: 'Run it',
  dry: 'Run it with --confirm',
  sent: 'Run the same again',
  again: 'Start over',
};
const AFTER: Record<Step, Step> = { ready: 'dry', dry: 'sent', sent: 'again', again: 'ready' };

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
  const [step, setStep] = useState<Step>('ready');
  const isOpen = step === 'sent' || step === 'again';
  return (
    <Section title="Nothing is sent until you say so.">
      <div {...stylex.props(pane.glass, styles.figure)}>
        <div {...stylex.props(styles.road)}>
          <div {...stylex.props(styles.place)}>
            <svg viewBox="0 0 40 48" width="40" height="48" aria-hidden="true" {...stylex.props(styles.file)}>
              <path d="M5 1.5h20.5L38.5 14v29a3.5 3.5 0 0 1-3.5 3.5H5A3.5 3.5 0 0 1 1.5 43V5A3.5 3.5 0 0 1 5 1.5Z" />
              <path d="M25.5 1.5V11a3 3 0 0 0 3 3h10M10 25h20M10 32h13" />
            </svg>
            <span {...stylex.props(type.small, styles.label)}>report.pdf</span>
          </div>
          <div aria-hidden="true" {...stylex.props(styles.track)}>
            <span {...stylex.props(styles.half, step !== 'ready' && styles.lit)} />
            <span {...stylex.props(styles.gate, isOpen && styles.gateOpen)} />
            <span {...stylex.props(styles.half, isOpen && styles.arrived)} />
            {(step === 'dry' || step === 'sent') && (
              <span key={step} {...stylex.props(styles.spark, step === 'dry' ? styles.bounce : styles.pass)} />
            )}
          </div>
          <div {...stylex.props(styles.place)}>
            <span {...stylex.props(type.numbers, styles.count, isOpen && styles.counted)}>{REQUESTS[step]}</span>
            <span {...stylex.props(type.small, styles.label)}>
              {REQUESTS[step] === 1 ? 'request' : 'requests'} to OnTrack
            </span>
          </div>
        </div>

        <div {...stylex.props(styles.below)}>
          <div {...stylex.props(type.code, styles.terminal)}>
            <p {...stylex.props(styles.command)}>
              <span {...stylex.props(styles.dollar)}>$ </span>
              <Words of={COMMAND} />
              <span {...stylex.props(styles.confirm, isOpen && styles.confirmed)}>
                <Words of={CONFIRM} />
              </span>
            </p>
            <div aria-live="polite" {...stylex.props(styles.output)}>
              {/* All of them are there, one over the other, so the tallest keeps the height. */}
              {STEPS.map((one) => (
                <div key={one} {...stylex.props(styles.said, one !== step && styles.unsaid)}>
                  {SAID[one].map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStep(AFTER[step])}
            {...stylex.props(control.base, step === 'again' ? control.glass : control.solid, styles.act)}
          >
            {NEXT[step]}
          </button>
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
    gridTemplateColumns: { default: '8rem 1fr 11rem', [when.phone]: '4.75rem 1fr 6rem' },
    alignItems: 'center',
    gap: { default: '1.5rem', [when.phone]: '0.625rem' },
    padding: { default: '5rem 4rem', [when.phone]: '3rem 1.125rem' },
  },
  place: { display: 'grid', justifyItems: 'center', gap: '0.875rem', textAlign: 'center' },
  file: { fill: 'rgb(255 255 255 / 0.05)', stroke: '#e6ebf2', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
  label: { color: color.quiet },
  count: {
    fontSize: '3rem',
    lineHeight: 1,
    fontWeight: 600,
    letterSpacing: '-0.04em',
    color: color.faint,
    transitionProperty: 'color, text-shadow',
    transitionDuration: '400ms',
  },
  counted: { color: color.text, textShadow: '0 0 36px rgb(80 227 194 / 0.8)' },
  track: { position: 'relative', display: 'flex', alignItems: 'center', height: 48 },
  half: {
    flex: 1,
    height: 2,
    borderRadius: 2,
    backgroundColor: 'rgb(255 255 255 / 0.12)',
    transitionProperty: 'background-color, box-shadow',
    transitionDuration: '500ms',
  },
  lit: { backgroundColor: color.blue, boxShadow: '0 0 18px rgb(77 155 255 / 0.7)' },
  arrived: { backgroundColor: color.mint, boxShadow: '0 0 18px rgb(80 227 194 / 0.7)', transitionDelay: '300ms' },
  gate: {
    width: { default: 72, [when.phone]: 28 },
    height: 2,
    backgroundImage: `linear-gradient(90deg, ${color.blue}, ${color.mint})`,
    transform: 'scaleX(0)',
    transformOrigin: 'left',
    transitionProperty: 'transform',
    transitionDuration: '320ms',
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
    backgroundColor: '#ffffff',
    boxShadow: '0 0 22px 6px rgb(120 180 255 / 0.9)',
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
    backgroundColor: 'rgb(0 0 0 / 0.25)',
  },
  // On a phone its two parts join the grid, with the button between them.
  terminal: { display: { default: 'block', [when.narrow]: 'contents' }, minWidth: 0, fontSize: { default: '0.875rem', [when.phone]: '0.75rem' }, lineHeight: 1.65 },
  command: { minWidth: 0 },
  whole: { whiteSpace: 'nowrap' },
  dollar: { color: color.faint },
  confirm: {
    fontFamily: font.code,
    color: color.mint,
    opacity: 0,
    transitionProperty: 'opacity',
    transitionDuration: '240ms',
  },
  confirmed: { opacity: 1 },
  output: { display: 'grid', order: 1, marginTop: { default: '0.375rem', [when.narrow]: 0 }, color: color.quiet },
  said: { gridArea: '1 / 1', minWidth: 0, overflowWrap: 'anywhere' },
  unsaid: { visibility: 'hidden' },
  // As wide as its longest label, so that the command beside it never wraps anew.
  act: { justifySelf: 'start', width: '13.5rem' },
});

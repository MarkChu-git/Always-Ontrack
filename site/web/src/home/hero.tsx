import { Inline } from '@site/ui/code';
import { CopyCommand } from '@site/ui/copy';
import type { Release } from '@site/ui/lib/releases';
import { INSTALL } from '@site/ui/lib/site';
import { control, page, type } from '@site/ui/styles';
import { color, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';

import { Mark } from './mark';
import { Tui } from './tui';

export function Hero({ latest }: { latest: Release | undefined }) {
  const stand = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [isPlaying, setPlaying] = useState(true);

  return (
    <section {...stylex.props(styles.hero)}>
      <Mark box={stand} ledge={panel} xstyle={styles.canvas} />
      <div {...stylex.props(page.column, styles.front)}>
        <div {...stylex.props(styles.words)}>
          <h1 {...stylex.props(type.display)}>Never miss a task again.</h1>
          <p {...stylex.props(type.lead, styles.lead)}>
            Your OnTrack units, due dates and feedback in one terminal. Yours to drive, or your
            agent’s.
          </p>
          <div {...stylex.props(styles.actions)}>
            <CopyCommand command={INSTALL} />
            <a href="/docs/start/" {...stylex.props(control.base, control.link, styles.more)}>
              Read the docs
            </a>
          </div>
        </div>
        <div ref={stand} {...stylex.props(styles.stand)} />
      </div>
      <div {...stylex.props(page.column)}>
        <div ref={panel} {...stylex.props(styles.window)}>
          <div {...stylex.props(type.small, styles.top)}>
            <span>ontrack</span>
            <span {...stylex.props(styles.hint)}>
              {isPlaying ? 'Playing by itself. Click to take over.' : 'It’s yours. Try ↓, enter, esc.'}
            </span>
            {latest && (
              <a href="/changelog" {...stylex.props(control.link, styles.version)}>
                v{latest.version}
              </a>
            )}
          </div>
          <Tui isPlaying={isPlaying} onTakeOver={() => setPlaying(false)} />
        </div>
        {latest?.changes[0] && (
          <p {...stylex.props(type.small, type.quiet, styles.news)}>
            <a href="/changelog" {...stylex.props(control.link)}>
              New in {latest.version}: <Inline text={latest.changes[0].text} />
            </a>
          </p>
        )}
      </div>
    </section>
  );
}

const rise = stylex.keyframes({ from: { opacity: 0 } });

const styles = stylex.create({
  hero: { position: 'relative', isolation: 'isolate', overflow: 'clip', paddingBottom: '2rem' },
  canvas: {
    position: 'absolute',
    zIndex: -1,
    top: 0,
    right: { default: 'max(-12rem, calc(50% - 52rem))', [when.narrow]: '-10%' },
    width: { default: '68rem', [when.narrow]: '120%' },
    height: { default: '52rem', [when.narrow]: '60rem' },
    // Its own light must never end at an edge.
    maskImage:
      'linear-gradient(90deg, transparent, #000 18%, #000 88%, transparent), linear-gradient(#000 82%, transparent)',
    maskComposite: 'intersect',
  },
  front: {
    display: 'grid',
    gridTemplateColumns: { default: 'minmax(0, 7fr) minmax(0, 5fr)', [when.narrow]: '1fr' },
    alignItems: 'end',
    paddingTop: { default: 'clamp(8rem, 17svh, 11rem)', [when.phone]: '7.5rem' },
  },
  words: { paddingBottom: { default: '4.5rem', [when.narrow]: '3rem' } },
  lead: { maxWidth: '29rem', marginTop: '1.5rem' },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', marginTop: '2rem' },
  more: { paddingInline: '0.875rem', marginInlineStart: { default: 0, [when.phone]: '-0.875rem' } },
  stand: {
    justifySelf: { default: 'end', [when.narrow]: 'center' },
    width: { default: 'min(100%, 28rem)', [when.narrow]: 'min(78%, 19rem)' },
    aspectRatio: '294 / 171',
    marginInlineEnd: { default: '2.5rem', [when.narrow]: 0 },
  },
  window: {
    position: 'relative',
    borderRadius: '1.125rem',
    padding: '0 0.5rem 0.5rem',
    // Thin at the top, where the bars stand and are mirrored in it.
    backgroundImage: 'linear-gradient(rgb(255 255 255 / 0.035), rgb(255 255 255 / 0.05))',
    boxShadow:
      'inset 0 0 0 1px rgb(255 255 255 / 0.08), inset 0 1px 0 rgb(255 255 255 / 0.22), 0 40px 120px rgb(0 0 0 / 0.5)',
  },
  top: {
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
    height: { default: '3.25rem', [when.phone]: '2.75rem' },
    paddingInline: '1rem',
    color: color.quiet,
  },
  hint: { marginInlineStart: 'auto', display: { default: 'inline', [when.phone]: 'none' }, color: color.quiet },
  version: { marginInlineStart: { default: 0, [when.phone]: 'auto' }, fontVariantNumeric: 'tabular-nums' },
  news: {
    marginTop: '1.25rem',
    paddingInline: '1.125rem',
    animationName: { default: rise, [when.calm]: 'none' },
    animationDuration: '500ms',
  },
});

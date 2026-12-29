import { Button } from '@astryxdesign/core/Button';
import { CopyCommand } from '@site/ui/copy';
import type { Release } from '@site/ui/lib/releases';
import { INSTALL } from '@site/ui/lib/site';
import { control, page, type } from '@site/ui/styles';
import { color, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';

import { Mark, Still } from './mark';
import { Tui } from '@site/ui/tui/tui';

export function Hero({ latest }: { latest: Release | undefined }) {
  const stand = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const [isPlaying, setPlaying] = useState(true);
  const [isLive, setLive] = useState(false);

  return (
    <section {...stylex.props(styles.hero)}>
      <Mark box={stand} ledge={panel} isLive={isLive} onLive={setLive} xstyle={styles.canvas} />
      <div {...stylex.props(page.column, styles.front)}>
        <div {...stylex.props(styles.words)}>
          <h1 {...stylex.props(type.display)}>Never miss a task again.</h1>
          <p {...stylex.props(type.lead, styles.lead)}>
            Your OnTrack units, due dates and feedback in the terminal, for you and your agent.
          </p>
          <div {...stylex.props(styles.actions)}>
            <CopyCommand command={INSTALL} />
            <Button label="Read the docs" href="/docs/start/" variant="ghost" xstyle={[control.link, styles.more]} />
          </div>
        </div>
        <div ref={stand} {...stylex.props(styles.stand)}>
          <Still name="window" wide="72.8rem" narrow="window-narrow" small="min(203vw, 49.4rem)" isCovered={isLive} isFirst />
        </div>
      </div>
      <div {...stylex.props(page.column)}>
        <div ref={panel} {...stylex.props(styles.window)}>
          <div {...stylex.props(type.small, styles.top)}>
            {latest && (
              <a href="/changelog" {...stylex.props(control.link, styles.version)}>
                v{latest.version}
              </a>
            )}
            <Button
              label={isPlaying ? 'Try it' : 'Replay'}
              variant="ghost"
              size="sm"
              onClick={() => (isPlaying ? screen.current!.focus() : setPlaying(true))}
              xstyle={[control.link, styles.play]}
            />
          </div>
          <Tui root={screen} isPlaying={isPlaying} onTakeOver={() => setPlaying(false)} />
        </div>
      </div>
    </section>
  );
}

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
    gridTemplateColumns: { default: 'minmax(0, 7fr) minmax(0, 5fr)', [when.narrow]: 'minmax(0, 1fr)' },
    alignItems: 'end',
    paddingTop: { default: 'clamp(8rem, 17svh, 11rem)', [when.phone]: '7.5rem' },
  },
  words: { paddingBottom: { default: '4.5rem', [when.narrow]: '3rem' } },
  lead: { maxWidth: '29rem', marginTop: '1.5rem' },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginTop: '2rem' },
  // On a line of its own its text starts where the others do.
  more: { marginInlineStart: { default: 0, [when.phone]: '-1.125rem' } },
  stand: {
    position: 'relative',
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
    backgroundImage: 'linear-gradient(light-dark(rgb(9 10 12 / 0.012), rgb(255 255 255 / 0.035)), light-dark(rgb(9 10 12 / 0.035), rgb(255 255 255 / 0.05)))',
    // The page ends the hero right below it, which a wide shadow shows on a light page.
    boxShadow:
      'inset 0 0 0 1px light-dark(rgb(9 10 12 / 0.1), rgb(255 255 255 / 0.08)), inset 0 1px 0 light-dark(transparent, rgb(255 255 255 / 0.22)), 0 10px 30px -10px light-dark(rgb(9 10 12 / 0.12), transparent), 0 40px 120px light-dark(transparent, rgb(0 0 0 / 0.5))',
  },
  top: {
    display: 'flex',
    alignItems: 'center',
    gap: '1rem',
    height: { default: '3.25rem', [when.phone]: '2.75rem' },
    paddingInline: '1rem 0.375rem',
    color: color.quiet,
  },
  version: { fontVariantNumeric: 'tabular-nums' },
  // Nothing plays for somebody who asked for less motion.
  play: { marginInlineStart: 'auto', display: { default: 'inline-flex', [when.calm]: 'none' } },
});

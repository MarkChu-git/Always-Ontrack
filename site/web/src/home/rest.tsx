/** The quiet end of the page: what it can do, what is new, and how to get it. */
import { Button } from '@astryxdesign/core/Button';
import { Inline } from '@site/ui/code';
import { CopyCommand, useCopy } from '@site/ui/copy';
import { inShort, longDate, type Release } from '@site/ui/lib/releases';
import { INSTALL } from '@site/ui/lib/site';
import { page, type } from '@site/ui/styles';
import { color, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';
import { agentMessage, features } from 'virtual:product';

import { Mark, Still } from './mark';

export const Features = () => (
  <section {...stylex.props(page.column, styles.section)}>
    <h2 {...stylex.props(type.title)}>Everything you open OnTrack for.</h2>
    <dl {...stylex.props(styles.features)}>
      {features.map(({ title, text }) => (
        <div key={title} {...stylex.props(styles.feature)}>
          <dt {...stylex.props(type.head)}>{title}</dt>
          <dd {...stylex.props(type.body, type.quiet, styles.does)}>
            <Inline text={text} />
          </dd>
        </div>
      ))}
    </dl>
  </section>
);

export const News = ({ releases }: { releases: Release[] }) => (
  <section {...stylex.props(page.column, styles.section)}>
    <div {...stylex.props(styles.head)}>
      <h2 {...stylex.props(type.title)}>Lately</h2>
      <Button label="All changes" href="/changelog" />
    </div>
    <ul {...stylex.props(styles.releases)}>
      {releases.map((release) => {
        const { version, date } = release;
        return (
        <li key={version} {...stylex.props(styles.release)}>
          <a href={`/changelog#v${version}`} {...stylex.props(styles.version)}>
            <span {...stylex.props(type.head, type.numbers)}>{version}</span>
            <time dateTime={date} {...stylex.props(type.small, type.quiet)}>
              {longDate(date)}
            </time>
          </a>
          <ul {...stylex.props(styles.changes)}>
            {inShort(release).map((text) => (
              <li key={text} {...stylex.props(type.body, type.quiet)}>
                <Inline text={text} />
              </li>
            ))}
          </ul>
        </li>
        );
      })}
    </ul>
  </section>
);

const PROMPT = 'Copy setup prompt for your agent';

/** The three bars once more, now standing on the last thing there is to do. */
export function Install() {
  const [isCopied, copy] = useCopy(agentMessage);
  const stand = useRef<HTMLDivElement>(null);
  const [isLive, setLive] = useState(false);
  return (
    <section {...stylex.props(styles.end)}>
      <Mark box={stand} isLive={isLive} onLive={setLive} xstyle={styles.canvas} />
      <div ref={stand} {...stylex.props(styles.stand)}>
        <Still name="ground" wide="65rem" small="65rem" isCovered={isLive} />
      </div>
      <hr {...stylex.props(styles.ledge)} />
      <div {...stylex.props(page.column, styles.install)}>
        <h2 {...stylex.props(type.display)}>Install</h2>
        <CopyCommand command={INSTALL} isLarge />
        <p {...stylex.props(type.small, type.quiet)}>
          Needs Bun 1.5 on macOS, Linux or Windows. No fullscreen app on Windows or musl Linux.
        </p>
        <Button label={isCopied ? 'Copied' : PROMPT} onClick={copy} xstyle={styles.prompt} />
      </div>
    </section>
  );
}

const styles = stylex.create({
  section: { paddingBlock: { default: '6.5rem', [when.phone]: '4rem' } },
  features: {
    display: 'grid',
    gridTemplateColumns: { default: 'repeat(3, minmax(0, 1fr))', [when.narrow]: '1fr 1fr', [when.phone]: '1fr' },
    gap: { default: '3rem 2.5rem', [when.phone]: '1.75rem' },
    marginTop: { default: '3.5rem', [when.phone]: '2rem' },
  },
  feature: {
    paddingTop: '1.375rem',
    borderBlockStartWidth: 1,
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: color.line,
  },
  does: { marginTop: '0.5rem', textWrap: 'pretty' },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' },
  releases: { marginTop: { default: '3rem', [when.phone]: '1.5rem' } },
  release: {
    display: 'grid',
    gridTemplateColumns: { default: '14rem 1fr', [when.phone]: '1fr' },
    gap: '0.75rem 2rem',
    paddingBlock: '1.75rem',
    borderBlockStartWidth: 1,
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: color.line,
  },
  version: { display: 'grid', alignContent: 'start', gap: '0.125rem' },
  changes: { display: 'grid', gap: '0.5rem' },
  end: { position: 'relative', isolation: 'isolate', overflow: 'clip', paddingTop: '9rem' },
  canvas: {
    position: 'absolute',
    zIndex: -1,
    top: 0,
    left: '50%',
    width: { default: '80rem', [when.phone]: '46rem' },
    height: { default: '44rem', [when.phone]: '32rem' },
    translate: '-50% 0',
    maskImage: 'radial-gradient(closest-side, #000 60%, transparent)',
  },
  stand: { position: 'relative', width: { default: '25rem', [when.phone]: '15rem' }, aspectRatio: '294 / 171', marginInline: 'auto' },
  ledge: {
    width: 'min(56rem, 88%)',
    height: 1,
    marginInline: 'auto',
    borderWidth: 0,
    backgroundImage: 'linear-gradient(90deg, transparent, light-dark(rgb(9 10 12 / 0.2), rgb(255 255 255 / 0.28)), transparent)',
  },
  install: {
    display: 'grid',
    justifyItems: 'center',
    gap: '2rem',
    paddingBlock: { default: '6rem 8rem', [when.phone]: '4rem 5rem' },
    textAlign: 'center',
  },
  // As wide with either label.
  prompt: { minWidth: '17rem' },
});

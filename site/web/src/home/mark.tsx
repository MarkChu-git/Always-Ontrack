import { useTheme } from '@astryxdesign/core/theme';
import { DRAW_STORED } from '@site/ui/mode';
import { ease, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { Fragment, useEffect, useRef, type RefObject } from 'react';

/** The mark in the units it is drawn in: how wide, and from its middle to its feet. */
const MARK = { width: 294.58, half: 86.5 };

/** Resolves when the page has loaded and has a moment to spare. */
const atLeisure = async () => {
  if (document.readyState !== 'complete') {
    await new Promise((done) => addEventListener('load', done, { once: true }));
  }
  await new Promise<unknown>((done) => ('requestIdleCallback' in window ? requestIdleCallback(done) : setTimeout(done, 200)));
};

interface MarkProps {
  /** An empty box in the layout, which the bars fill. */
  box: RefObject<HTMLElement | null>;
  /** What they are mirrored in, when that ends before the picture does. */
  ledge?: RefObject<HTMLElement | null>;
  isLive: boolean;
  onLive(isLive: boolean): void;
  xstyle: stylex.StyleXStyles;
}

/** The three bars of light, drawn anew for every frame over the still picture of them. */
export function Mark({ box, ledge, isLive, onLive, xstyle }: MarkProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { mode } = useTheme();
  const isDay = useRef(false);
  useEffect(() => {
    isDay.current = mode === 'light';
  }, [mode]);
  useEffect(() => {
    // The still picture is what somebody who asked for less motion wants.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const room = canvas.current!;
    const end = new AbortController();
    const start = async () => {
      await atLeisure();
      const { startMark } = await import('@site/ui/mark');
      if (end.signal.aborted) return;
      await startMark(room, {
        signal: end.signal,
        isDay: () => isDay.current,
        onFirstFrame: () => onLive(true),
        onGiveUp: () => onLive(false),
        place(width, height) {
          const all = room.getBoundingClientRect();
          const here = box.current!.getBoundingClientRect();
          const scale = (MARK.width / here.width) * height;
          const floor = (here.bottom - all.top) / height;
          const middle = (here.left + here.width / 2 - all.left - width / 2) / height;
          return [middle, 0.5 - floor + MARK.half / scale, scale];
        },
        ledge(width, height) {
          if (!ledge) return [-width / height, width / height, 0, 9];
          const all = room.getBoundingClientRect();
          const here = ledge.current!.getBoundingClientRect();
          const radius = parseFloat(getComputedStyle(ledge.current!).borderTopLeftRadius);
          return [
            (here.left - all.left - width / 2) / height,
            (here.right - all.left - width / 2) / height,
            radius / height,
            // A little under the rounded corners of what is inside it.
            (ledge.current!.lastElementChild!.getBoundingClientRect().top - here.top + radius) / height,
          ];
        },
      });
    };
    // Nothing is loaded or drawn for a part of the page nobody has come near.
    const sight = new IntersectionObserver(
      ([entry]) => {
        if (!entry!.isIntersecting) return;
        sight.disconnect();
        void start();
      },
      { rootMargin: '50%' },
    );
    sight.observe(room);
    return () => {
      sight.disconnect();
      end.abort();
    };
  }, [box, ledge, onLive]);
  return <canvas ref={canvas} aria-hidden="true" {...stylex.props(styles.canvas, isLive && styles.live, xstyle)} />;
}

const both = (name: string) => `/mark/${name}.webp 1400w, /mark/${name}-large.webp 2400w`;
const NARROW = when.narrow.replace('@media ', '');
const SCHEMES = ['light', 'dark'] as const;
/** For one scheme, as ui/src/mode.ts wants it said. */
const only = (scheme: (typeof SCHEMES)[number], when = 'all') => ({
  'data-scheme': scheme,
  'data-when': when,
  media: `${when} and (prefers-color-scheme: ${scheme})`,
  suppressHydrationWarning: true,
});

interface StillProps {
  /** Its files in public/mark/, and how wide it is on a wide and on a narrow screen. */
  name: string;
  wide: string;
  small: string;
  /** Others for phones and tablets. */
  narrow?: string;
  /** The live one is there and covers it. */
  isCovered: boolean;
  isFirst?: boolean;
}

/** One frame of the mark, for the box it stands in. Made by scripts/still.ts, which knows the same shape. */
export const Still = ({ name, wide, small, narrow, isCovered, isFirst = false }: StillProps) => (
  <picture>
    {SCHEMES.map((scheme) => (
      <Fragment key={scheme}>
        <source {...only(scheme, NARROW)} srcSet={both(`${narrow ?? name}-${scheme}`)} sizes={small} />
        <source {...only(scheme)} srcSet={both(`${name}-${scheme}`)} sizes={wide} />
      </Fragment>
    ))}
    <img
      src={`/mark/${name}-dark.webp`}
      alt=""
      width={1400}
      height={910}
      loading={isFirst ? 'eager' : 'lazy'}
      fetchPriority={isFirst ? 'high' : 'auto'}
      decoding="async"
      {...stylex.props(styles.still, isCovered && styles.covered)}
    />
    {isFirst && <script dangerouslySetInnerHTML={{ __html: DRAW_STORED }} />}
  </picture>
);

const styles = stylex.create({
  canvas: {
    opacity: 0,
    transitionProperty: 'opacity',
    transitionDuration: '700ms',
    transitionTimingFunction: ease.out,
    pointerEvents: 'none',
  },
  live: { opacity: 1 },
  still: {
    position: 'absolute',
    zIndex: -1,
    // 2.6 of the box wide, and the ground 0.55 of it from the bottom.
    left: '-80%',
    bottom: '-94.56%',
    width: '260%',
    maxWidth: 'none',
    height: 'auto',
    maskImage: 'radial-gradient(closest-side, #000 55%, transparent)',
    pointerEvents: 'none',
    transitionProperty: 'opacity',
    transitionDelay: '500ms',
    transitionDuration: '500ms',
  },
  covered: { opacity: 0 },
});

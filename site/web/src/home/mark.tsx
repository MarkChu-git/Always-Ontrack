import { ease, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, type RefObject } from 'react';

/** The mark in the units it is drawn in: how wide, and from its middle to its feet. */
const MARK = { width: 294.58, half: 86.5 };

interface MarkProps {
  /** An empty box in the layout, which the bars fill. */
  box: RefObject<HTMLElement | null>;
  /** What they are mirrored in, when that ends before the picture does. */
  ledge?: RefObject<HTMLElement | null>;
  xstyle: stylex.StyleXStyles;
}

/** The three bars of light. Decoration: without WebGL there is an empty space. */
export function Mark({ box, ledge, xstyle }: MarkProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let isGone = false;
    const start = async () => {
      const { startMark } = await import('@site/ui/mark');
      if (isGone || !canvas.current) return;
      const room = canvas.current;
      stop = startMark(room, {
        place(width, height) {
          const all = room.getBoundingClientRect();
          const here = box.current!.getBoundingClientRect();
          const scale = (MARK.width / here.width) * height;
          const floor = (here.bottom - all.top) / height;
          const middle = (here.left + here.width / 2 - all.left - width / 2) / height;
          return [middle, 0.5 - floor + MARK.half / scale, scale];
        },
        ledge(width, height) {
          if (!ledge) return [-width / height, width / height];
          const all = room.getBoundingClientRect();
          const here = ledge.current!.getBoundingClientRect();
          return [(here.left - all.left - width / 2) / height, (here.right - all.left - width / 2) / height];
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
    sight.observe(canvas.current!);
    return () => {
      isGone = true;
      sight.disconnect();
      stop?.();
    };
  }, [box, ledge]);
  return <canvas ref={canvas} aria-hidden="true" {...stylex.props(styles.canvas, xstyle)} />;
}

const styles = stylex.create({
  canvas: {
    opacity: { default: 0, ':is([data-ready])': 1 },
    transitionProperty: 'opacity',
    transitionDuration: { default: '900ms', [when.calm]: '0ms' },
    transitionTimingFunction: ease.out,
    pointerEvents: 'none',
  },
});

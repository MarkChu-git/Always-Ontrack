/** Keeps one press from also confirming the thing it opened. */
import { useLayoutEffect, useMemo } from 'react';

/** Longer than a double click, and than the pause before a held key repeats. */
export const SETTLE_MS = 700;
/** Presses closer together than this come from a key held down, not from a person. */
const REPEAT_MS = 150;

export interface Deliberate {
  /** Run this for Enter or a click, unless what it confirms has only just appeared. */
  readonly confirm: (act: () => void) => void;
  /** The student did something else here first, so they have seen it. */
  readonly seen: () => void;
}

/**
 * A second click, or an Enter still held down, lands on whatever the first one
 * opened. Give `step` a new value whenever the thing to confirm changes. A key
 * held down starts the wait again with each repeat, so it never gets through.
 */
export function useDeliberate(step: unknown): Deliberate {
  const guard = useMemo(() => {
    let quietSince = performance.now();
    let pressedAt = -Infinity;
    return {
      appeared: () => {
        quietSince = performance.now();
      },
      seen: () => {
        quietSince = -Infinity;
      },
      confirm: (act: () => void) => {
        const now = performance.now();
        const held = now - pressedAt < REPEAT_MS;
        pressedAt = now;
        if (now - quietSince >= SETTLE_MS) act();
        else if (held) quietSince = now;
      },
    };
  }, []);
  useLayoutEffect(guard.appeared, [guard, step]);
  return guard;
}

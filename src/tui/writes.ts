/**
 * Changes on their way to OnTrack. A student can quit the TUI before OnTrack
 * has answered; the process waits for these, so that nothing is lost unsaid.
 */
const writes = new Set<Promise<void>>();
/** Set once the screen is gone: until then, the screens say what went wrong. */
let print: ((line: string) => void) | null = null;

/** Keep an eye on a write. `problemOf` tells what a student has to know about its end. */
export function track<T>(
  write: Promise<T>,
  problemOf: (end: { readonly value: T } | { readonly error: unknown }) => string | null,
): Promise<T> {
  const say = (problem: string | null) => {
    writes.delete(entry);
    if (problem !== null) print?.(problem);
  };
  const entry = write.then(
    (value) => say(problemOf({ value })),
    (error: unknown) => say(problemOf({ error })),
  );
  writes.add(entry);
  return write;
}

/** Forget the writes of an app before this one. Only tests start more than one in a process. */
export function startWithoutWrites(): void {
  writes.clear();
  print = null;
}

/** A wait this short needs no word about it. */
const UNNOTICED_MS = 300;

/** Wait for what is still on its way, once the screen is gone. */
export async function finishWrites(line: (text: string) => void): Promise<void> {
  if (writes.size === 0) return;
  print = line;
  const timer = setTimeout(
    () => line('Waiting for OnTrack to answer. Press Ctrl+C to leave without the answer.'),
    UNNOTICED_MS,
  );
  while (writes.size > 0) {
    await Promise.all(writes);
    // The answer to one write can start the next.
    await new Promise((resolve) => setImmediate(resolve));
  }
  clearTimeout(timer);
  print = null;
}

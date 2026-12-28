/**
 * Puts the app on screen and takes it off again. Leaving the terminal the way
 * it was found, however the app ends, is this module's job.
 */
import { writeFileSync } from 'node:fs';
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import {
  Box,
  cancelable,
  createRoot,
  type CoreRoot,
  type EngineInfo,
  type EngineKeyEvent,
  type NativeEngine,
} from '@zenbu-labs/pixel/core';
import { KeyBus, KeyProvider, SplitKeys, type Key } from './keys';

export interface Screen {
  /** Size of the pane in the engine's pixels. */
  readonly width: number;
  readonly height: number;
  /** Turns a design size into the engine's pixels, so text matches the terminal's own. */
  readonly s: (size: number) => number;
  /** The same for a distance across or down, snapped to whole cells where only text is drawn. */
  readonly x: (size: number) => number;
  readonly y: (size: number) => number;
  /** Height of something that holds one line: that line alone where only text is drawn. */
  readonly line: (size: number) => number;
  /** True where the terminal only draws text, so shapes need a character instead. */
  readonly cells: boolean;
  readonly cell: { readonly width: number; readonly height: number };
}

/** The design is drawn for a terminal whose text is this many pixels. */
const DESIGN_PX = 13.6;
const DESIGN_CELL = { width: 9, height: 18 };

export function screenOf(info: EngineInfo): Screen {
  const scale = info.basePx > 0 ? info.basePx / DESIGN_PX : 1;
  const cells = info.renderer === 'cells';
  const s = (size: number) => Math.round(size * scale * 2) / 2;
  return {
    width: info.width,
    height: info.height,
    s,
    x: cells ? (size) => Math.round(size / DESIGN_CELL.width) * info.cellWidth : s,
    y: cells ? (size) => Math.round(size / DESIGN_CELL.height) * info.cellHeight : s,
    line: cells ? () => info.cellHeight : s,
    cells,
    cell: { width: info.cellWidth, height: info.cellHeight },
  };
}

interface Host {
  readonly quit: () => void;
  readonly copy: (text: string) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly screen: () => Screen;
}

const HostContext = createContext<Host | null>(null);

function useHost(): Host {
  const host = useContext(HostContext);
  if (!host) throw new Error('This component needs to be inside mount().');
  return host;
}

export function useScreen(): Screen {
  const host = useHost();
  return useSyncExternalStore(host.subscribe, host.screen, host.screen);
}

export function useQuit(): () => void {
  return useHost().quit;
}

/** Put text on the clipboard, through the terminal, so it also works over SSH. */
export function useCopy(): (text: string) => void {
  return useHost().copy;
}

export function toKey(event: EngineKeyEvent): Key {
  const chord = event.mods.ctrl || event.mods.alt || event.mods.super;
  return {
    name: event.key.toLowerCase(),
    text: chord ? '' : (event.text ?? ''),
    ctrl: event.mods.ctrl,
    shift: event.mods.shift,
    alt: event.mods.alt,
  };
}

/** How long the engine waits for its last output to leave before it gives up on it. */
const ENGINE_PATIENCE_MS = 1_000;

const END_OF_PICTURE = '\u001B\\';

/**
 * Everything the engine turns on, turned off: an unfinished frame, colours,
 * the cursor's shape, key, mouse, paste, focus and size reports, the hidden
 * cursor and the alternate screen.
 */
const RESET =
  `${END_OF_PICTURE}\u001B[?2026l\u001B[0m\u001B[0 q\u001B[>4;0m\u001B[<u` +
  '\u001B[?1003;1006;1016;1004;2004;2048;2031;2033;5522l\u001B[?25h\u001B[?1049l';

/** What the engine writes after its last picture takes no longer than this. */
const LAST_WORDS_MS = 100;

/**
 * Stop the engine and give the terminal back. On a slow connection a picture
 * can still be on its way when the engine gives up, and the process would end
 * with its half sent. A write waits for the picture to go out first; then the
 * engine gets a moment to finish, and this has the last word.
 */
function leaveScreen(stop: () => void): void {
  const asked = performance.now();
  try {
    stop();
  } catch {
    // The engine is already gone, and it restores the terminal as it goes.
  }
  if (performance.now() - asked < ENGINE_PATIENCE_MS) return;
  writeNow(END_OF_PICTURE);
  holdUp(LAST_WORDS_MS);
  writeNow(RESET);
}

/** Wait without letting anything else run: the process may be on its way out. */
function holdUp(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function writeNow(text: string): void {
  for (;;) {
    try {
      writeFileSync(process.stdout.fd, text);
      return;
    } catch (error) {
      // A shell can leave its output in a mode that refuses to wait. Otherwise the terminal is gone.
      if ((error as NodeJS.ErrnoException).code !== 'EAGAIN') return;
      holdUp(20);
    }
  }
}

export interface Mounted {
  readonly root: CoreRoot;
  readonly bus: KeyBus;
  readonly stop: () => void;
  /** Settles once the app is off the screen; rejects if the engine failed. */
  readonly done: Promise<void>;
}

export function mount(app: ReactNode, engine: NativeEngine): Mounted {
  const bus = new KeyBus();
  const listeners = new Set<() => void>();
  let stopped = false;
  let settle: { resolve: () => void; reject: (error: Error) => void };
  const done = new Promise<void>((resolve, reject) => {
    settle = { resolve, reject };
  });

  const end = (error?: Error) => {
    if (stopped) return;
    stopped = true;
    process.stdout.off('resize', resized);
    process.off('exit', restore);
    for (const signal of SIGNALS) process.off(signal, stop);
    leaveScreen(() => {
      try {
        root.stop();
      } catch {
        // React could not take its tree down. Only the terminal matters now.
        engine.stop();
      }
    });
    if (error) settle.reject(error);
    else settle.resolve();
  };
  const stop = () => end();
  /** The last resort when the process ends without stop(): only the terminal matters. */
  const restore = () => leaveScreen(() => engine.stop());

  const root = createRoot({
    engine,
    devtools: false,
    // Presses repeat while a key is held; releases would run every shortcut twice.
    keyEventTypes: false,
    onKey(event) {
      if (event.kind === 'release') return;
      const key = toKey(event);
      if (key.ctrl && key.name === 'c') stop();
      // The screen follows before the next key, which may already be waiting.
      else if (!split?.take(key)) root.flushSync(() => bus.stray(key));
    },
    onPaste: (event) => root.flushSync(() => bus.paste(event.text)),
    onResize() {
      screen = screenOf(root.info);
      for (const listener of listeners) listener();
    },
    onEngineExit: (error) => end(error ? new Error(error) : undefined),
  });
  // With the kitty keyboard protocol the engine puts a paste together itself.
  const split = root.info.kittyKeyboard
    ? undefined
    : new SplitKeys({
        onKey: (key) => root.flushSync(() => bus.stray(key)),
        onPaste: (text) => root.flushSync(() => bus.paste(text)),
      });
  let screen = screenOf(root.info);
  const resized = () => root.nudgeResize();
  process.stdout.on('resize', resized);
  // Before Pixel's own listener, which would use up the engine's patience.
  process.prependListener('exit', restore);
  for (const signal of SIGNALS) process.on(signal, stop);

  const host: Host = {
    quit: stop,
    copy: (text) => root.setClipboard(text),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    screen: () => screen,
  };
  root.render(
    <HostContext.Provider value={host}>
      <KeyProvider bus={bus}>
        <Box
          style={{ width: '100%', height: '100%' }}
          // A focused field gets its keys straight from the engine, but not those of a paste.
          onKeyCapture={
            split &&
            cancelable((event) => {
              if (!split.take(toKey(event))) return;
              event.preventDefault();
              event.stopPropagation();
            })
          }
        >
          {app}
        </Box>
      </KeyProvider>
    </HostContext.Provider>,
  );
  return { root, bus, stop, done };
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

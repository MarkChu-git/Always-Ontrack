/** Light, dark, or as the reader's system has it, on every page. */
import type { ThemeMode } from '@astryxdesign/core/theme';
import { useSyncExternalStore } from 'react';

const KEY = 'theme';
export const SCHEMES = ['light', 'dark'] as const;

/** Marks a picture or a colour that is there once for each scheme. `draw` picks between them. */
export const forScheme = (scheme: (typeof SCHEMES)[number], when = 'all') => ({
  'data-scheme': scheme,
  'data-when': when,
  media: `${when} and (prefers-color-scheme: ${scheme})`,
});

/** What the reader chose before. */
function stored(key: string): ThemeMode {
  try {
    const mode = localStorage.getItem(key);
    if (mode === 'light' || mode === 'dark') return mode;
  } catch {
    // Storage is switched off.
  }
  return 'system';
}

function draw(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === 'system') delete root.dataset.theme;
  else root.dataset.theme = mode;
  // As `forScheme` marks them.
  for (const one of document.querySelectorAll<HTMLMetaElement | HTMLSourceElement>('[data-scheme]')) {
    const { scheme, when = '' } = one.dataset;
    one.media = mode === 'system' ? `${when} and (prefers-color-scheme: ${scheme})` : mode === scheme ? when : 'not all';
  }
}

/**
 * For the head of every page, so that the choice is there before anything is drawn, and again after
 * each picture made with `forScheme`. `draw` and `stored` must do without the rest of this file.
 */
export const DRAW_STORED = `(${draw})((${stored})('${KEY}'))`;

let current: ThemeMode | undefined;
const mode = () => (current ??= stored(KEY));
/** What storage held when it refused this page's choice. The choice then lasts as long as the page, or until another tab's. */
let outdated: ThemeMode | undefined;
const listeners = new Set<() => void>();

function change(next: ThemeMode) {
  current = next;
  draw(next);
  for (const listener of listeners) listener();
}

function setMode(next: ThemeMode) {
  try {
    localStorage.setItem(KEY, next);
    outdated = undefined;
  } catch {
    outdated = stored(KEY);
  }
  change(next);
}

/** From light to dark or back. Whoever arrives at what the system has goes along with it again. */
export function flip() {
  const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const next = (mode() === 'system' ? system : mode()) === 'dark' ? 'light' : 'dark';
  setMode(next === system ? 'system' : next);
}

/** Another tab may have chosen meanwhile. */
function reread() {
  const next = stored(KEY);
  if (next === outdated) return;
  outdated = undefined;
  change(next);
}
const onStorage = ({ key }: StorageEvent) => (key === KEY || key === null) && reread();
const onReturn = ({ persisted }: PageTransitionEvent) => persisted && reread();

function subscribe(listener: () => void) {
  listeners.add(listener);
  addEventListener('storage', onStorage);
  addEventListener('pageshow', onReturn);
  // Since the script in the head ran, nothing was listening.
  reread();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    removeEventListener('storage', onStorage);
    removeEventListener('pageshow', onReturn);
  };
}

export const useMode = () => useSyncExternalStore(subscribe, mode, (): ThemeMode => 'system');

/** Light, dark, or as the reader's system has it, in the docs. The other pages are always dark. */
import type { ThemeMode } from '@astryxdesign/core/theme';
import { useSyncExternalStore } from 'react';

const KEY = 'theme';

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
  // The colour of a phone's browser around the page: one for a light page, one for a dark one.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[data-scheme]')) {
    const { scheme } = meta.dataset;
    meta.media = mode === 'system' ? `(prefers-color-scheme: ${scheme})` : mode === scheme ? 'all' : 'not all';
  }
}

/** For the head of every page, so that the choice is there before anything is drawn. Both must do without the rest of this file. */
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

export function setMode(next: ThemeMode) {
  try {
    localStorage.setItem(KEY, next);
    outdated = undefined;
  } catch {
    outdated = stored(KEY);
  }
  change(next);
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

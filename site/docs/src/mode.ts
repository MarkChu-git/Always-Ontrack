/** Light, dark, or as the reader's system has it. Chosen in the docs; the landing page is always dark. */
import { useSyncExternalStore } from 'react';

export type Mode = 'system' | 'light' | 'dark';
type Scheme = Exclude<Mode, 'system'>;

const KEY = 'theme';
const DARK = '(prefers-color-scheme: dark)';

/**
 * Draws the page in the chosen mode. Runs in the head of every page of the docs, as text, before
 * anything is drawn. So it may use nothing from outside itself.
 */
export function applyMode(key: string): string {
  let mode: string | null = null;
  try {
    mode = localStorage.getItem(key);
  } catch {
    // Storage is switched off. The system decides then.
  }
  const root = document.documentElement;
  if (mode === 'light' || mode === 'dark') root.dataset.theme = mode;
  else delete root.dataset.theme;
  // The bars of a phone's browser, around the page.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own = meta.media.includes('dark') ? 'dark' : 'light';
    meta.content = (root.dataset.theme ?? own) === 'dark' ? '#08090a' : '#fcfcfd';
  }
  return root.dataset.theme ?? 'system';
}
export const APPLY_MODE = `(${applyMode})('${KEY}')`;

let chosen: Mode | undefined;
const mode = (): Mode => (chosen ??= applyMode(KEY) as Mode);
const listeners = new Set<() => void>();
const refresh = () => {
  chosen = undefined;
  for (const listener of listeners) listener();
};

export function setMode(next: Mode) {
  try {
    if (next === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    // It then lasts as long as this page.
  }
  refresh();
}

function onMode(listener: () => void) {
  if (listeners.size === 0) {
    // Another tab chose, or this page comes back as it was left.
    addEventListener('storage', refresh);
    addEventListener('pageshow', refresh);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    removeEventListener('storage', refresh);
    removeEventListener('pageshow', refresh);
  };
}

function onScheme(listener: () => void) {
  const media = matchMedia(DARK);
  media.addEventListener('change', listener);
  const off = onMode(listener);
  return () => {
    media.removeEventListener('change', listener);
    off();
  };
}
const scheme = (): Scheme => {
  const now = mode();
  return now === 'system' ? (matchMedia(DARK).matches ? 'dark' : 'light') : now;
};

export const useMode = () => useSyncExternalStore(onMode, mode, (): Mode => 'system');
/** What the page looks like now. */
export const useScheme = () => useSyncExternalStore(onScheme, scheme, (): Scheme => 'dark');

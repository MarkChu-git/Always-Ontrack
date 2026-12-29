/**
 * Keyboard and paste input. Every key reaches one place, `KeyBus`, which hands
 * it to the topmost layer on screen: an open menu or dialog takes all keys and
 * the page below it gets none.
 */
import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { withoutEscapes } from './view-model';

export interface Key {
  /** Lower-case name: `a`, `enter`, `escape`, `up`, `tab`, `backspace`. */
  readonly name: string;
  /** The typed characters, or empty for keys and chords that type nothing. */
  readonly text: string;
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
}

/** Where a handler sits. Keys go to the highest layer that has a handler. */
export type Layer = 'page' | 'dialog' | 'menu';

const ORDER: readonly Layer[] = ['page', 'dialog', 'menu'];

export interface InputHandlers {
  readonly onKey?: (key: Key) => void;
  /** Pasted text, on one line and without control characters. */
  readonly onPaste?: (text: string) => void;
}

interface Entry {
  readonly layer: Layer;
  readonly handlers: { current: InputHandlers };
}

export class KeyBus {
  readonly #entries = new Set<Entry>();
  #typing: ((text: string) => void) | null = null;

  /**
   * Name the text field that has the cursor. The engine types into it, except
   * for keys that were already on their way when the field appeared: a slow
   * connection delivers several at once.
   */
  field(type: (text: string) => void): () => void {
    this.#typing = type;
    return () => {
      if (this.#typing === type) this.#typing = null;
    };
  }

  /** A key the engine did not give to a text field. */
  stray(key: Key): void {
    const text = singleLine(key.text);
    if (text !== '' && this.#typing) this.#typing(text);
    else this.key(key);
  }

  add(entry: Entry): () => void {
    this.#entries.add(entry);
    return () => {
      this.#entries.delete(entry);
    };
  }

  key(key: Key): void {
    for (const entry of this.#top()) entry.handlers.current.onKey?.(key);
  }

  paste(text: string): void {
    const line = singleLine(text);
    if (line === '') return;
    if (this.#typing) this.#typing(line);
    else for (const entry of this.#top()) entry.handlers.current.onPaste?.(line);
  }

  #top(): Entry[] {
    const entries = [...this.#entries];
    const top = Math.max(...entries.map((entry) => ORDER.indexOf(entry.layer)));
    return entries.filter((entry) => ORDER.indexOf(entry.layer) === top);
  }
}

const ESCAPE: Key = { name: 'escape', text: '', ctrl: false, shift: false, alt: false };

/** What a terminal writes before pasted text, as the keys the engine makes of it. */
const PASTE_START = ['escape', '[', '2', '0', '0', '~'];
/** What it writes after, where that was split as well. */
const PASTE_END = /\[201~$/u;

/** The rest of a sequence comes with its Escape. A press of the key comes alone. */
const ALONE_MS = 15;
/** The longest a paste can pause on its way. */
const PAUSE_MS = 2_000;

/** What follows the Escape of a key with Alt: more of its sequence, up to a letter or `~`. */
const CHORD_REST = /^[[O0-9;]$/u;

/**
 * Puts back together what the engine takes apart. It gives up on a paste that
 * arrives in two pieces, as over SSH, and sends it as key presses, where Escape
 * closes what is open and every letter is a shortcut. And it does not know Alt
 * with an arrow key, nor two Escapes that arrive at once: both start with the
 * same key without a name.
 */
export class SplitKeys {
  readonly #to: { readonly onKey: (key: Key) => void; readonly onPaste: (text: string) => void };
  #start: Key[] = [];
  #text: string | null = null;
  #chord: 'begun' | 'sequence' | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(to: {
    readonly onKey: (key: Key) => void;
    readonly onPaste: (text: string) => void;
  }) {
    this.#to = to;
  }

  /** True when the key is, or may be, part of a paste. It comes back if it was not. */
  take(key: Key): boolean {
    if (key.ctrl && key.name === 'c') return false;
    if (this.#chord !== null && this.#inChord(key)) return true;
    if (this.#text !== null) {
      this.#text += key.text;
      if (PASTE_END.test(this.#text)) this.#finish();
      // The end arrives as an unknown key, but so does a colour in the text.
      else this.#wait(key.name === 'unknown' ? ALONE_MS : PAUSE_MS);
      return true;
    }
    if (key.name === 'unknown' && key.alt) {
      this.#finish();
      this.#chord = 'begun';
      this.#wait(ALONE_MS);
      return true;
    }
    if (key.name !== PASTE_START[this.#start.length]) this.#finish();
    if (key.name !== PASTE_START[this.#start.length]) return false;
    this.#start.push(key);
    this.#wait(this.#start.length === 1 ? ALONE_MS : PAUSE_MS);
    if (this.#start.length === PASTE_START.length) {
      this.#start = [];
      this.#text = '';
    }
    return true;
  }

  /** A key with Alt does nothing here, so what it is made of is dropped. */
  #inChord(key: Key): boolean {
    if (this.#chord === 'begun' && key.name === 'unknown') {
      clearTimeout(this.#timer);
      this.#chord = null;
      return true;
    }
    if (CHORD_REST.test(key.text)) {
      this.#chord = 'sequence';
      this.#wait(ALONE_MS);
      return true;
    }
    if (this.#chord === 'begun') {
      this.#finish();
      return false;
    }
    clearTimeout(this.#timer);
    this.#chord = null;
    return true;
  }

  #wait(ms: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#finish(), ms);
  }

  #finish(): void {
    clearTimeout(this.#timer);
    const text = this.#text;
    const start = this.#chord === 'begun' ? [ESCAPE] : this.#start;
    this.#chord = null;
    this.#text = null;
    this.#start = [];
    if (text !== null) this.#to.onPaste(text.replace(PASTE_END, ''));
    for (const key of start) this.#to.onKey(key);
  }
}

/** Pasted text as a field can hold it: no line breaks, escapes or control characters. */
export function singleLine(text: string): string {
  return withoutEscapes(text)
    .replace(/[\r\n]+/gu, '')
    .replace(/\p{Cc}/gu, '');
}

const KeyContext = createContext<KeyBus | null>(null);

export function KeyProvider({ bus, children }: { bus: KeyBus; children: ReactNode }) {
  return <KeyContext.Provider value={bus}>{children}</KeyContext.Provider>;
}

export function useKeyBus(): KeyBus {
  const bus = useContext(KeyContext);
  if (!bus) throw new Error('useKeyBus needs a KeyProvider above it.');
  return bus;
}

/** Take keys while mounted. The handlers may close over state: the newest ones run. */
export function useInput(layer: Layer, handlers: InputHandlers): void {
  const bus = useKeyBus();
  const latest = useRef(handlers);
  latest.current = handlers;
  useLayoutEffect(() => bus.add({ layer, handlers: latest }), [bus, layer]);
}

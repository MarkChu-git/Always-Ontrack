/**
 * Drives the TUI without a terminal or the native engine. It keeps the tree
 * Pixel sends to an engine and sends back the events an engine would, so a
 * test reads what is on screen and presses, types and clicks like a student.
 *
 * Layout is not simulated: how it looks is what `scripts/tui-shots.tsx` and
 * the packaged TUI check are for.
 */
import type { ReactNode } from 'react';
import type { EngineKeyEvent, NativeEngine } from '@zenbu-labs/pixel/core';
import { mount } from '../../src/tui/root';
import { startWithoutWrites } from '../../src/tui/writes';

interface Node {
  readonly id: number;
  text: string;
  hidden: boolean;
  modal: boolean;
  clickable: boolean;
  style: Style;
  parent: Node | null;
  children: Node[];
}

type Style = Readonly<Record<string, unknown>>;

type Op = Record<string, unknown> & { readonly op: string; readonly id?: number };

/** The part of what Pixel sends for a node that a test can observe. */
interface Props {
  readonly text?: string;
  readonly input?: { readonly value?: string; readonly autoFocus: boolean };
  readonly hidden: boolean;
  readonly modal: boolean;
  readonly clickable: boolean;
  readonly style: Style;
}

const NO_MODS = { shift: false, alt: false, ctrl: false, super: false };

/** Keys a focused field keeps to itself. Escape and Tab go on to the app. */
const isTyping = (event: EngineKeyEvent) =>
  !['escape', 'tab', 'shift+tab'].includes(event.key) && !(event.mods.ctrl && event.key === 'c');

class HeadlessEngine implements NativeEngine {
  readonly nodes = new Map<number, Node>();
  readonly #info: Record<string, unknown>;
  focused: Node | null = null;
  stopped = false;
  #send: (event: Record<string, unknown>) => void = () => {};

  constructor(width: number, height: number, renderer: 'kitty' | 'cells', kittyKeyboard: boolean) {
    this.#info = {
      width,
      height,
      cellWidth: 9,
      cellHeight: 18,
      basePx: 13.6,
      displayScale: 1,
      renderer,
      device: { name: 'headless', lattice: [1, 1], colors: 'truecolor', pointer: 'precise' },
      kittyKeyboard,
      hosted: false,
      colors: { foreground: null, background: null, palette: [] },
    };
    this.nodes.set(0, this.#blank(0));
  }

  #blank(id: number): Node {
    return {
      id,
      text: '',
      hidden: false,
      modal: false,
      clickable: false,
      style: {},
      parent: null,
      children: [],
    };
  }

  applyOps(json: string): void {
    const { view, ops } = JSON.parse(json) as { view: number; ops: Op[] };
    if (view !== 0) return;
    for (const op of ops) this.#apply(op);
  }

  #apply(op: Op): void {
    const node = op.id === undefined ? undefined : this.nodes.get(op.id);
    switch (op.op) {
      case 'create':
        this.nodes.set(op.id!, this.#blank(op.id!));
        this.#update(this.nodes.get(op.id!)!, op);
        break;
      case 'update':
        if (node) this.#update(node, op);
        break;
      case 'insertBefore': {
        const parent = this.nodes.get(Number(op.parent));
        const child = this.nodes.get(Number(op.child));
        if (!parent || !child) throw new Error(`Bad insert: ${JSON.stringify(op)}`);
        this.#detach(child);
        const before = parent.children.findIndex((one) => one.id === op.before);
        parent.children.splice(before < 0 ? parent.children.length : before, 0, child);
        child.parent = parent;
        break;
      }
      case 'remove':
        if (node) {
          this.#detach(node);
          if (this.focused && !this.#attached(this.focused)) this.focused = null;
        }
        break;
      case 'forget':
        this.nodes.delete(op.id!);
        break;
      case 'clear':
        this.nodes.get(0)!.children = [];
        this.focused = null;
        break;
      case 'focus':
        this.focused = node ?? null;
        break;
      case 'blur':
        if (this.focused === node) this.focused = null;
        break;
    }
  }

  #update(node: Node, op: Op): void {
    const props = op.props as Props;
    node.text = props.text ?? props.input?.value ?? (props.input ? node.text : '');
    node.hidden = props.hidden;
    node.modal = props.modal;
    node.clickable = props.clickable;
    node.style = props.style;
    if (op.op === 'create' && props.input?.autoFocus) this.focused = node;
  }

  #detach(node: Node): void {
    if (node.parent) node.parent.children = node.parent.children.filter((one) => one !== node);
    node.parent = null;
  }

  #attached(node: Node): boolean {
    return node.id === 0 || (node.parent !== null && this.#attached(node.parent));
  }

  /** What can be seen and clicked, in reading order. */
  visible(): Node[] {
    const walk = (node: Node): Node[] =>
      node.hidden ? [] : [node, ...node.children.flatMap((child) => walk(child))];
    return walk(this.nodes.get(0)!);
  }

  static path(node: Node): number[] {
    const ids: number[] = [];
    for (let at: Node | null = node; at && at.id !== 0; at = at.parent) ids.push(at.id);
    return ids;
  }

  emit(event: Record<string, unknown>): void {
    this.#send({ view: 0, ...event });
  }

  start(callback: (error: unknown, event: string) => void): void {
    this.#send = (event) => callback(null, JSON.stringify(event));
  }

  stop(): void {
    this.stopped = true;
  }

  info(): string {
    return JSON.stringify(this.#info);
  }

  resize(width: number, height: number): void {
    this.emit({ type: 'resize', width, height, basePx: 13.6, cellWidth: 9, cellHeight: 18 });
  }

  updateSurface(): void {}
  removeSurface(): void {}
  surfaceStats(): string {
    return '{}';
  }
  startSurfaceCapture(): number {
    return 0;
  }
  stopSurfaceCapture(): string {
    return '{}';
  }
  captureIndex(): string {
    return '{}';
  }
  captureFrame(): Buffer {
    return Buffer.alloc(0);
  }
  releaseCapture(): void {}
  setKeyEventTypes(): void {}
  setFocusClick(): void {}
  setUnfocusedHover(): void {}
}

export interface Driver {
  readonly engine: HeadlessEngine;
  /** Everything on screen, one text per line. A modal hides what is under it. */
  text(): string;
  /** Press keys by name: `down`, `enter`, `ctrl+k`, `shift+tab`, `j`. */
  press(...keys: string[]): Promise<void>;
  /** Type characters one key at a time. */
  type(text: string): Promise<void>;
  paste(text: string): Promise<void>;
  /** Click the innermost clickable thing that shows exactly this text. */
  click(text: string): Promise<void>;
  /** Move the pointer onto what shows exactly this text. */
  hover(text: string): Promise<void>;
  /** How what shows exactly this text is laid out, then each box around it. */
  styles(text: string): readonly Style[];
  /** Wait until the screen shows (or, with `gone`, no longer shows) the text. */
  see(text: string | RegExp, options?: { gone?: boolean }): Promise<void>;
  /** Let promises and effects settle. */
  settle(): Promise<void>;
  resize(width: number, height: number): Promise<void>;
  readonly done: Promise<void>;
  stop(): void;
}

export function drive(
  app: ReactNode,
  {
    width = 1350,
    height = 828,
    renderer = 'kitty',
    kittyKeyboard = true,
  }: {
    width?: number;
    height?: number;
    renderer?: 'kitty' | 'cells';
    kittyKeyboard?: boolean;
  } = {},
): Driver {
  startWithoutWrites();
  const engine = new HeadlessEngine(width, height, renderer, kittyKeyboard);
  const mounted = mount(app, engine);

  const settle = async () => {
    for (let turn = 0; turn < 5; turn += 1) await Bun.sleep(1);
  };
  const onTop = () => {
    const nodes = engine.visible();
    const modal = nodes.findLast((node) => node.modal);
    return modal ? nodes.filter((node) => HeadlessEngine.path(node).includes(modal.id)) : nodes;
  };
  const text = () =>
    onTop()
      .map((node) => node.text)
      .filter((line) => line !== '')
      .join('\n');

  const send = async (key: string, typed?: string) => {
    const parts = key === '+' ? ['+'] : key.split('+');
    const name = parts.at(-1)!;
    const mods = {
      ...NO_MODS,
      ctrl: parts.includes('ctrl'),
      shift: parts.length > 1 && parts.includes('shift'),
      alt: parts.includes('alt'),
    };
    const event: EngineKeyEvent = {
      key: name,
      kind: 'press',
      text: typed ?? (name.length === 1 && !mods.ctrl && !mods.alt ? name : undefined),
      mods,
    };
    const field = engine.focused;
    if (field) {
      let prevented = false;
      const { applyOps } = engine;
      engine.applyOps = (json) => {
        const { ops } = JSON.parse(json) as { ops: Op[] };
        if (ops.some((op) => op.op === 'resolveEvent' && op.prevented === true)) prevented = true;
        applyOps.call(engine, json);
      };
      engine.emit({ type: 'nodeKey', token: 1, targets: HeadlessEngine.path(field), ...event });
      engine.applyOps = applyOps;
      if (prevented || isTyping(event)) {
        if (!prevented) edit(field, event);
        await settle();
        return;
      }
    }
    engine.emit({ type: 'key', ...event });
    await settle();
  };
  const find = (label: string) => {
    const node = onTop().find((one) => one.text === label);
    if (!node) throw new Error(`"${label}" is not on screen:\n${text()}`);
    return node;
  };
  const edit = (field: Node, event: EngineKeyEvent) => {
    if (event.key === 'backspace') change(field, field.text.slice(0, -1));
    else if (event.text) change(field, field.text + event.text);
  };
  const change = (field: Node, value: string) => {
    field.text = value;
    engine.emit({ type: 'change', node: field.id, text: value, cursor: value.length });
  };

  return {
    engine,
    text,
    settle,
    done: mounted.done,
    stop: mounted.stop,
    async press(...keys) {
      for (const key of keys) await send(key);
    },
    async type(value) {
      for (const character of value) await send(character, character);
    },
    async paste(value) {
      const field = engine.focused;
      if (field) change(field, field.text + value.replace(/[\r\n]+/gu, ''));
      else engine.emit({ type: 'paste', text: value });
      await settle();
    },
    async click(label) {
      const targets = HeadlessEngine.path(find(label));
      if (!targets.some((id) => engine.nodes.get(id)!.clickable)) {
        throw new Error(`"${label}" does nothing when clicked.`);
      }
      engine.emit({ type: 'click', x: 0, y: 0, targets });
      await settle();
    },
    async hover(label) {
      for (const node of HeadlessEngine.path(find(label))) {
        engine.emit({ type: 'hoverEnter', node });
      }
      await settle();
    },
    styles: (label) => HeadlessEngine.path(find(label)).map((id) => engine.nodes.get(id)!.style),
    async see(wanted, { gone = false } = {}) {
      const shown = () =>
        typeof wanted === 'string' ? text().includes(wanted) : wanted.test(text());
      const end = performance.now() + 2000;
      while (shown() === gone) {
        if (performance.now() > end) {
          throw new Error(`Expected ${gone ? 'no ' : ''}${String(wanted)} on screen:\n${text()}`);
        }
        await Bun.sleep(2);
      }
    },
    async resize(nextWidth, nextHeight) {
      engine.resize(nextWidth, nextHeight);
      await settle();
    },
  };
}

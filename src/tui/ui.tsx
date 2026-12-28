/** The parts every screen is made of. Sizes are design sizes; see `Screen.s`. */
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import {
  Box,
  Input,
  Text,
  cancelable,
  useRect,
  type NodeHandle,
  type Style,
  type TextSpan,
} from '@zenbu-labs/pixel/core';
import { useDeliberate } from './deliberate';
import { singleLine, useKeyBus } from './keys';
import { toKey, useQuit, useScreen } from './root';
import { darkTheme, type Theme } from './theme';
import { printable } from './view-model';

const ThemeContext = createContext<Theme>(darkTheme);
export const ThemeProvider = ThemeContext.Provider;
export const useTheme = (): Theme => useContext(ThemeContext);

/** Text on one line, or wrapped with `wrap`. */
export function Label({
  children,
  size = 13.5,
  weight = 500,
  color,
  grow = false,
  wrap = false,
  mono = false,
  spans,
  style,
}: {
  children: string | number;
  size?: number;
  weight?: number;
  color?: string;
  /** Take the free width, and end in "…" when the text is longer. */
  grow?: boolean;
  wrap?: boolean;
  mono?: boolean;
  spans?: TextSpan[];
  style?: Style;
}) {
  const theme = useTheme();
  const { s } = useScreen();
  return (
    <Text
      spans={spans}
      style={{
        fontFamily: mono ? 'monospace' : 'sans-serif',
        fontSize: s(size),
        fontWeight: weight,
        color: color ?? theme.fg,
        wrap,
        ...(grow ? { flexGrow: 1, flexShrink: 1, ellipsis: true } : { flexShrink: wrap ? 1 : 0 }),
        ...style,
      }}
    >
      {printable(String(children), wrap)}
    </Text>
  );
}

/** The key that does the same as the button or row it sits in. */
export function KeyCap({ children, onPrimary = false }: { children: string; onPrimary?: boolean }) {
  const theme = useTheme();
  const { s, x, cells } = useScreen();
  if (cells) return <Label color={onPrimary ? theme.onPrimary : theme.muted}>{children}</Label>;
  return (
    <Box
      style={{
        height: s(18),
        minWidth: s(18),
        padding: { left: x(5), right: x(5) },
        cornerRadius: s(4),
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        ...(onPrimary ? {} : { border: { width: 1, color: theme.edge } }),
      }}
    >
      <Label size={11} weight={500} color={onPrimary ? theme.onPrimary : theme.muted}>
        {children}
      </Label>
    </Box>
  );
}

export function Button({
  label,
  hotkey,
  kind = 'plain',
  onPress,
}: {
  label: string;
  hotkey?: string;
  kind?: 'primary' | 'plain' | 'quiet';
  onPress: () => void;
}) {
  const theme = useTheme();
  const { s, x, line, cells } = useScreen();
  const primary = kind === 'primary';
  return (
    <Box
      onClick={(event) => {
        event.stopPropagation();
        onPress();
      }}
      style={{
        height: line(28),
        flexShrink: 0,
        alignItems: 'center',
        gap: x(7),
        padding: { left: x(10), right: x(hotkey ? 6 : 10) },
        cornerRadius: s(6),
        pointerShape: 'pointer',
        ...(primary ? { background: theme.primary } : { hoverBackground: theme.hover }),
        ...(kind === 'plain'
          ? {
              background: theme.selection,
              // A border takes a whole line above and below where only text is drawn.
              ...(cells ? {} : { border: { width: 1, color: theme.edge } }),
            }
          : {}),
      }}
    >
      <Label size={13} weight={560} color={primary ? theme.onPrimary : theme.fg}>
        {label}
      </Label>
      {hotkey ? <KeyCap onPrimary={primary}>{hotkey}</KeyCap> : null}
    </Box>
  );
}

/**
 * Marks what is selected where only text is drawn: few colours, or none, can
 * hide the background. It lies in the inset, so nothing moves.
 */
export function SelectedMark({ color }: { color?: string }) {
  const { cells } = useScreen();
  if (!cells) return null;
  return (
    <Box style={{ position: 'absolute', inset: { left: 0, top: 0 } }}>
      <Label color={color}>▌</Label>
    </Box>
  );
}

/** One line of a list or menu. */
export function Row({
  children,
  selected = false,
  height = 34,
  inset = 12,
  onPress,
  onHover,
  ref,
}: {
  children: ReactNode;
  selected?: boolean;
  height?: number;
  inset?: number;
  onPress?: () => void;
  onHover?: () => void;
  ref?: Ref<NodeHandle>;
}) {
  const theme = useTheme();
  const { s, x, line } = useScreen();
  return (
    <Box
      ref={ref}
      onMouseEnter={onHover}
      onClick={
        onPress &&
        ((event) => {
          event.stopPropagation();
          onPress();
        })
      }
      style={{
        height: line(height),
        flexShrink: 0,
        alignItems: 'center',
        gap: x(10),
        padding: { left: x(inset), right: x(inset) },
        cornerRadius: s(6),
        background: selected ? theme.selection : undefined,
        hoverBackground: selected ? theme.selection : theme.hover,
        pointerShape: onPress ? 'pointer' : 'default',
      }}
    >
      {selected ? <SelectedMark /> : null}
      {children}
    </Box>
  );
}

/** A panel above the page. Clicking beside it, like Escape, is `onClose`. */
export function Dialog({
  children,
  width = 560,
  top,
  onClose,
}: {
  children: ReactNode;
  width?: number;
  /** Distance from the top; centred without it. */
  top?: number;
  onClose?: () => void;
}) {
  const theme = useTheme();
  const { s, x, y, cells, cell, width: page, height } = useScreen();
  // The click that opened it may be the first of two.
  const { confirm } = useDeliberate(null);
  const edge = height < y(300) ? 0 : y(18);
  // The panel moves up in a low pane, before its content has to shrink.
  const spare = Math.floor((height - y(500)) / cell.height) * cell.height;
  return (
    <Box
      modal
      onClick={onClose && (() => confirm(onClose))}
      style={{
        position: 'absolute',
        inset: { left: 0, top: 0 },
        width: '100%',
        height: '100%',
        zIndex: 10,
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: top === undefined ? 'center' : 'start',
        padding: {
          left: x(18),
          right: x(18),
          top: top === undefined ? edge : Math.max(edge, Math.min(y(top), spare)),
          bottom: edge,
        },
        background: theme.shade,
      }}
    >
      <Box
        onClick={(event) => event.stopPropagation()}
        style={{
          width: Math.min(x(width), page - 2 * x(18)),
          maxHeight: '100%',
          flexShrink: 1,
          flexDirection: 'column',
          overflow: 'hidden',
          cornerRadius: s(12),
          background: theme.raised,
          ...(cells ? {} : { border: { width: 1, color: theme.edge } }),
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

/** Keys a field gives to the app instead of using them itself. */
const PASSED_ON = ['enter', 'up', 'down', 'ctrl+k', 'ctrl+r', 'ctrl+c', 'ctrl+x', 'ctrl+enter'];

/** A one-line text field. Escape, Tab, Enter and the arrows up and down reach the app. */
export function TextField({
  value,
  onChange,
  placeholder,
  focused,
  size = 13.5,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  focused: boolean;
  size?: number;
}) {
  const theme = useTheme();
  const { s, line, cells } = useScreen();
  const bus = useKeyBus();
  const quit = useQuit();
  const input = useRef<NodeHandle>(null);
  const type = useRef<(text: string) => void>(() => {});
  type.current = (text) => onChange(value + text);
  useLayoutEffect(() => {
    if (!focused) return;
    const field = input.current;
    field?.focus();
    const leave = bus.field((text) => type.current(text));
    return () => {
      leave();
      field?.blur();
    };
  }, [focused, input, bus]);
  return (
    // Without a least width of nothing, long text would hold the field open instead of scrolling.
    <Box style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, alignItems: 'center' }}>
      <Input
        ref={input}
        value={value}
        // The engine puts a paste in as it is, with the colours of what was copied.
        onChange={(text) => onChange(singleLine(text))}
        caretColor={theme.accent}
        onKey={cancelable((event) => {
          const chord = `${event.mods.ctrl ? 'ctrl+' : ''}${event.key}`;
          if (event.kind === 'release' || !PASSED_ON.includes(chord)) return;
          event.preventDefault();
          event.stopPropagation();
          if (chord === 'ctrl+c') quit();
          else bus.key({ ...toKey(event), text: '' });
        }, PASSED_ON)}
        style={{
          wrap: false,
          flexGrow: 1,
          flexShrink: 1,
          minWidth: 0,
          height: line(size * 1.7),
          fontFamily: 'sans-serif',
          fontSize: s(size),
          fontWeight: 500,
          color: theme.fg,
        }}
      />
      {value === '' && placeholder ? (
        <Box
          style={{
            position: 'absolute',
            // Clear of the caret, which is a whole character where only text is drawn.
            inset: { left: cells ? 0 : s(3), top: 0 },
            height: '100%',
            alignItems: 'center',
            pointerEvents: 'none',
          }}
        >
          <Label size={size} color={theme.muted}>
            {placeholder}
          </Label>
        </Box>
      ) : null}
    </Box>
  );
}

/**
 * Which one of a list is selected. It stays with its item while others come,
 * go and change places; once it is gone, the item now in its place is next.
 * `select` without an id goes to the top.
 */
export function useSelection(
  items: readonly { readonly id: string }[],
  initial?: string,
): { readonly at: number; readonly select: (id?: string) => void } {
  const [selection, setSelection] = useState<{ id?: string; at: number }>({ id: initial, at: 0 });
  const found = items.findIndex(({ id }) => id === selection.id);
  const at = found === -1 ? Math.min(selection.at, items.length - 1) : found;
  const id = items[at]?.id;
  if (id !== undefined && (id !== selection.id || at !== selection.at)) setSelection({ id, at });
  return {
    at,
    select: (next) =>
      setSelection((now) => (next === undefined ? { at: 0 } : { id: next, at: now.at })),
  };
}

/** Longer than the engine takes to answer where a row is. */
const MEASURED_MS = 1000;

/**
 * Keep the selected row in view, moving the list only as far as needed. It
 * scrolls for a new selection, for a new `within`, such as the text the list is
 * filtered by, and for a pane of another height. A student who scrolls away is
 * left there.
 */
export function useReveal(
  selected: string | undefined,
  within = '',
): {
  list: RefObject<NodeHandle | null>;
  row: RefObject<NodeHandle | null>;
  /** Call before selecting what the pointer is on: moving it would select the next row too. */
  hold: (id: string) => void;
} {
  const list = useRef<NodeHandle>(null);
  const row = useRef<NodeHandle>(null);
  const held = useRef<string>(undefined);
  const { y, height } = useScreen();
  const inside = useRect(row);
  const frame = useRect(list);
  /** What was known when the selection changed: the rectangle of the row before it. */
  const before = useRef<{
    readonly inside: typeof inside;
    readonly frame: typeof frame;
    readonly at: number;
  } | null>(null);
  useLayoutEffect(() => {
    before.current = selected === held.current ? null : { inside, frame, at: performance.now() };
    held.current = undefined;
  }, [selected, within, height]);
  useEffect(() => {
    if (!before.current || !inside || !frame) return;
    if (inside === before.current.inside && frame === before.current.frame) return;
    const late = performance.now() - before.current.at > MEASURED_MS;
    before.current = null;
    // The new row was where the old one had been, so nothing had to move at the time.
    if (late) return;
    // Room for the heading of a group, and for a glimpse of the next row.
    const margin = Math.min(y(46), (frame.height - inside.height) / 2);
    const above = inside.y - margin - frame.y;
    const below = inside.y + inside.height + margin - (frame.y + frame.height);
    if (above < 0) list.current?.scrollBy(above);
    else if (below > 0) list.current?.scrollBy(below);
  });
  return {
    list,
    row,
    hold: (id) => {
      if (id !== selected) held.current = id;
    },
  };
}

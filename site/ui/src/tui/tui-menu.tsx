/** The command menu and the status menu of the terminal on the page. */
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, type ReactNode } from 'react';

import { matchesWords } from '../../../../src/tui/view-model';
import { Icon } from './icons';

/** The screen is this narrow on a phone. */
const small = '@container (max-width: 32.5rem)';

export interface MenuItem {
  id: string;
  label: string;
  detail?: string;
  section?: string;
  icon: ReactNode;
  hotkey?: string;
  /** The one that holds now. */
  isCurrent?: boolean;
  run(): void;
}

export const search = (items: MenuItem[], query: string): MenuItem[] =>
  items.filter(({ label, detail = '' }) => matchesWords(`${label} ${detail}`, query));

/** Scrolls a list just far enough to show a row. The page itself never moves. */
export function reveal(list: HTMLElement | null, id: string | undefined) {
  const row = id && list?.querySelector<HTMLElement>(`[id="${id}"]`);
  if (!row) return;
  const [frame, inside] = [list!.getBoundingClientRect(), row.getBoundingClientRect()];
  const margin = 36;
  if (inside.top - margin < frame.top) list!.scrollTop += inside.top - margin - frame.top;
  else if (inside.bottom + margin > frame.bottom) list!.scrollTop += inside.bottom + margin - frame.bottom;
}

interface MenuProps {
  items: MenuItem[];
  placeholder: string;
  query: string;
  /** The row that Enter runs. */
  at: number;
  /** Take the keyboard. Not while the demo plays, and not to raise the keyboard of a phone. */
  isFocused: boolean;
  onQuery(query: string): void;
  onAt(at: number): void;
  onRun(item: MenuItem): void;
  onClose(): void;
}

export function Menu({ items, placeholder, query, at, isFocused, onQuery, onAt, onRun, onClose }: MenuProps) {
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const current = items[at]?.id;
  useEffect(() => {
    if (isFocused) input.current?.focus({ preventScroll: true });
  }, [isFocused]);
  useEffect(() => reveal(list.current, current && `menu-${current}`), [current]);

  return (
    <Panel onClose={onClose}>
      <div {...stylex.props(styles.head)}>
        <input
          ref={input}
          role="combobox"
          aria-label={placeholder}
          aria-expanded="true"
          aria-controls="menu"
          aria-activedescendant={current && `menu-${current}`}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          {...stylex.props(styles.field)}
        />
      </div>
      <div ref={list} id="menu" role="listbox" aria-label={placeholder} {...stylex.props(styles.list)}>
        {items.map((item, index) => (
          <div key={item.id} role="presentation">
            {item.section && item.section !== items[index - 1]?.section && (
              <p role="presentation" {...stylex.props(styles.section)}>
                {item.section}
              </p>
            )}
            <div
              id={`menu-${item.id}`}
              role="option"
              aria-selected={index === at}
              onClick={() => onRun(item)}
              onPointerMove={() => onAt(index)}
              {...stylex.props(styles.row, index === at && styles.selected)}
            >
              {item.icon}
              <span {...stylex.props(styles.label)}>{item.label}</span>
              {item.detail && <span {...stylex.props(styles.detail)}>{item.detail}</span>}
              <span {...stylex.props(styles.end)}>
                {item.isCurrent && <Icon name="check" />}
                {item.hotkey && <KeyCap on="grey">{item.hotkey}</KeyCap>}
              </span>
            </div>
          </div>
        ))}
        {items.length === 0 && <p {...stylex.props(styles.row, styles.none)}>Nothing found</p>}
      </div>
    </Panel>
  );
}

interface PanelProps {
  label?: string;
  /** For a click beside it. */
  onClose?: (() => void) | undefined;
  children: ReactNode;
}

/** A panel above the page. */
export const Panel = ({ label, onClose, children }: PanelProps) => (
  <div
    onClick={onClose}
    // The second click of a double one was meant for what this panel, or this step of it, has replaced.
    onClickCapture={(event) => event.detail > 1 && event.stopPropagation()}
    {...stylex.props(styles.shade)}
  >
    <div
      role={label && 'dialog'}
      aria-label={label}
      onClick={(event) => event.stopPropagation()}
      {...stylex.props(styles.panel)}
    >
      {children}
    </div>
  </div>
);

/** The key that does the same as what it stands in. */
interface KeyCapProps {
  children: string;
  /** What it lies on, unless that is the panel. */
  on?: 'grey' | 'primary';
}
export const KeyCap = ({ children, on }: KeyCapProps) => (
  <kbd aria-hidden="true" {...stylex.props(styles.key, on && styles[on])}>
    {children}
  </kbd>
);

const styles = stylex.create({
  shade: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: { default: '5rem 1.125rem 1.125rem', [small]: '2.5rem 0.625rem 0.625rem' },
    backgroundColor: 'var(--t-shade)',
  },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    maxWidth: '37.5rem',
    minHeight: 0,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--t-edge)',
    backgroundColor: 'var(--t-raised)',
    overflow: 'hidden',
  },
  head: {
    flex: 'none',
    height: '3.125rem',
    paddingInline: '1.125rem',
    borderBlockEndWidth: 1,
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'var(--t-border)',
  },
  field: {
    width: '100%',
    height: '100%',
    outline: 'none',
    userSelect: 'text',
    // Below 16px, Safari on a phone zooms into a field.
    fontSize: { default: '0.9375rem', '@media (hover: none)': '1rem' },
    color: 'var(--t-fg)',
    caretColor: 'var(--t-accent)',
    '::placeholder': { color: 'var(--t-muted)', opacity: 1 },
  },
  list: {
    flex: '0 1 auto',
    maxHeight: '23.75rem',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    padding: '0.4375rem 0.5rem',
    scrollbarWidth: 'none',
  },
  section: {
    display: 'flex',
    alignItems: 'center',
    height: '1.75rem',
    paddingInline: '0.75rem',
    fontSize: '0.75rem',
    color: 'var(--t-muted)',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.625rem',
    height: '2.375rem',
    paddingInline: '0.75rem',
    borderRadius: 6,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    color: 'var(--t-muted)',
  },
  selected: { backgroundColor: 'var(--t-selection)' },
  label: { flex: '0 1 auto', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--t-fg)' },
  detail: { flex: 'none', color: 'var(--t-muted)' },
  end: { display: 'flex', alignItems: 'center', gap: '0.625rem', marginInlineStart: 'auto' },
  none: { cursor: 'default' },
  key: {
    display: 'inline-grid',
    placeItems: 'center',
    height: '1.125rem',
    minWidth: '1.125rem',
    paddingInline: '0.3125rem',
    borderRadius: 4,
    fontSize: '0.6875rem',
    lineHeight: 1,
    whiteSpace: 'nowrap',
    color: 'var(--t-muted)',
    boxShadow: 'inset 0 0 0 1px var(--t-edge)',
  },
  grey: { color: 'var(--t-soft)' },
  primary: { color: 'var(--t-on-primary)', boxShadow: 'none' },
});

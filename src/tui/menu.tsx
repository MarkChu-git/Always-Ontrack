import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Box } from '@zenbu-labs/pixel/core';
import { Check } from 'lucide';
import { useDeliberate } from './deliberate';
import { Icon } from './icons';
import { useInput } from './keys';
import { useScreen } from './root';
import { Dialog, KeyCap, Label, Row, TextField, useReveal, useSelection, useTheme } from './ui';
import { matchesWords } from './view-model';

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  /** Shown after the label in grey, and searched with it. */
  readonly detail?: string;
  readonly section?: string;
  readonly icon?: ReactNode;
  readonly hotkey?: string;
  /** What is chosen now, marked with a tick. */
  readonly current?: boolean;
  readonly run: () => void;
}

/** A searchable list of things to do: the command menu, and the status picker. */
export function Menu({
  items,
  placeholder,
  initial,
  onClose,
}: {
  items: readonly MenuItem[];
  placeholder: string;
  /** The item to start on. */
  initial?: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { x, y, line, height, cells, cell } = useScreen();
  const [query, setQuery] = useState('');
  const found = useMemo(
    () => items.filter(({ label, detail = '' }) => matchesWords(`${label} ${detail}`, query)),
    [items, query],
  );
  const { at: current, select } = useSelection(found, initial);
  const { list, row, hold } = useReveal(found[current]?.id, query);
  const { confirm, seen } = useDeliberate(null);
  /** The row the pointer was last on. Moving to another is looking at the menu. */
  const under = useRef<string>(undefined);

  const run = (item: MenuItem | undefined) => {
    if (!item) return;
    confirm(() => {
      onClose();
      item.run();
    });
  };
  const step = (by: number) => {
    seen();
    select(found[(current + by + found.length) % found.length]?.id);
  };
  useInput('menu', {
    onKey(key) {
      if (key.name === 'escape' || (key.ctrl && key.name === 'k')) onClose();
      else if (key.name === 'enter') run(found[current]);
      else if (found.length === 0) return;
      else if (key.name === 'down' || (key.name === 'tab' && !key.shift)) step(1);
      else if (key.name === 'up' || key.name === 'tab') step(-1);
    },
  });

  return (
    <Dialog width={600} top={108} onClose={onClose}>
      <Box
        style={{
          height: height < y(300) ? y(36) : y(50),
          flexShrink: 0,
          alignItems: 'center',
          padding: { left: x(18), right: x(18) },
          border: { bottom: [1, theme.border] },
        }}
      >
        <TextField
          focused
          size={15}
          value={query}
          placeholder={placeholder}
          onChange={(value) => {
            seen();
            setQuery(value);
            select();
          }}
        />
      </Box>
      <Box
        ref={list}
        style={{
          flexDirection: 'column',
          flexShrink: 1,
          maxHeight: y(380),
          overflow: 'scroll',
          padding: { left: x(8), right: x(8), top: y(7), bottom: cells ? cell.height : y(7) },
        }}
      >
        {found.length === 0 ? (
          <Row>
            <Label color={theme.muted}>Nothing found</Label>
          </Row>
        ) : null}
        {found.map((item, index) => (
          <Box key={item.id} style={{ flexDirection: 'column', flexShrink: 0 }}>
            {item.section && item.section !== found[index - 1]?.section ? (
              <Box
                style={{
                  height: line(28),
                  alignItems: 'center',
                  padding: { left: x(12), right: x(12) },
                }}
              >
                <Label size={12} weight={540} color={theme.muted} grow>
                  {item.section}
                </Label>
              </Box>
            ) : null}
            <Row
              ref={index === current ? row : undefined}
              height={38}
              selected={index === current}
              onHover={() => {
                if (under.current !== undefined && under.current !== item.id) seen();
                under.current = item.id;
                hold(item.id);
                select(item.id);
              }}
              onPress={() => run(item)}
            >
              {item.icon}
              <Label weight={540} grow={!item.detail} style={{ flexShrink: 1, ellipsis: true }}>
                {item.label}
              </Label>
              {item.detail ? (
                <Label color={theme.muted} grow>
                  {item.detail}
                </Label>
              ) : null}
              {item.current ? <Icon node={Check} glyph="✓" color={theme.muted} /> : null}
              {item.hotkey ? <KeyCap>{item.hotkey}</KeyCap> : null}
            </Row>
          </Box>
        ))}
      </Box>
    </Dialog>
  );
}

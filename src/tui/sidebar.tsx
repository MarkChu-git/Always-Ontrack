import { Box, Path } from '@zenbu-labs/pixel/core';
import { CircleCheck, CircleDot, Layers, Send, type IconNode } from 'lucide';
import { Icon } from './icons';
import { useScreen } from './root';
import type { TuiTask } from './tasks';
import { Label, Row, useTheme } from './ui';
import { VIEWS, type ViewId } from './view-model';

export const SIDEBAR_WIDTH = 216;

export const VIEW_ICON: Record<ViewId, { readonly node: IconNode; readonly glyph: string }> = {
  active: { node: CircleDot, glyph: '○' },
  submitted: { node: Send, glyph: '↑' },
  done: { node: CircleCheck, glyph: '✓' },
  all: { node: Layers, glyph: '≡' },
};

/** The bars of assets/brand/logo.svg, the right way round and centred in a square. */
const BARS = [
  {
    color: '#50e3c2',
    d: 'M226.82 205.52l0.38 0.38L246.14 224.84a27.36 27.36 0 0 0 38.67 0L286.58 223.07a27.33 27.33 0 0 0 -0 -38.66L267.58 165.47l-0.38 -0.38Z',
  },
  {
    color: '#3939ff',
    d: 'M130.29 220.95h-0a27.33 27.33 0 0 0 38.65 0L246.03 143.87L207.38 105.22l-77.09 77.07A27.33 27.33 0 0 0 130.29 220.95Z',
  },
  {
    color: '#3691ff',
    d: 'M8 222.55h-0a27.33 27.33 0 0 0 38.67 0l139 -139l-9.87 -9.87a40.72 40.72 0 0 0 -57.57 0L8 183.9A27.33 27.33 0 0 0 8 222.55Z',
  },
] as const;

export function Mark({ size = 20 }: { size?: number }) {
  const { s, cells } = useScreen();
  if (cells) return null;
  const box = { width: s(size), height: s(size) };
  return (
    <Box style={{ ...box, flexShrink: 0 }}>
      {BARS.map(({ color, d }) => (
        <Path
          key={color}
          d={d}
          viewBox={294.58}
          fill={color}
          style={{ ...box, position: 'absolute', inset: { left: 0, top: 0 } }}
        />
      ))}
    </Box>
  );
}

export function Sidebar({
  tasks,
  units,
  view,
  unit,
  username,
  notice,
  onView,
  onUnit,
}: {
  tasks: readonly TuiTask[];
  units: readonly string[];
  view: ViewId;
  unit: string | null;
  username: string;
  notice: string | null;
  onView: (view: ViewId) => void;
  onUnit: (unit: string | null) => void;
}) {
  const theme = useTheme();
  const { x, y, line } = useScreen();
  const inUnit = unit === null ? tasks : tasks.filter((task) => task.unit === unit);
  const inView = tasks.filter(VIEWS.find(({ id }) => id === view)!.has);
  return (
    <Box
      style={{
        width: x(SIDEBAR_WIDTH),
        flexShrink: 0,
        flexDirection: 'column',
        padding: { left: x(10), right: x(10), top: y(14), bottom: y(12) },
      }}
    >
      <Box
        style={{
          height: line(28),
          alignItems: 'center',
          gap: x(9),
          padding: { left: x(9) },
          margin: { bottom: y(14) },
          flexShrink: 0,
        }}
      >
        <Mark />
        <Label weight={600}>Ontrack</Label>
      </Box>
      <Box style={{ flexDirection: 'column', flexGrow: 1, flexShrink: 1, overflow: 'scroll' }}>
        <Box style={{ flexDirection: 'column', flexShrink: 0, gap: y(1) }}>
          {VIEWS.map(({ id, label, has }) => (
            <Item
              key={id}
              icon={VIEW_ICON[id]}
              label={label}
              count={inUnit.filter(has).length}
              selected={id === view}
              onPress={() => onView(id)}
            />
          ))}
        </Box>
        {units.length > 1 ? (
          <Box
            style={{ flexDirection: 'column', flexShrink: 0, gap: y(1), margin: { top: y(22) } }}
          >
            <Box style={{ height: line(24), alignItems: 'center', padding: { left: x(9) } }}>
              <Label size={12} weight={540} color={theme.muted}>
                Units
              </Label>
            </Box>
            {units.map((name) => (
              <Item
                key={name}
                label={name}
                count={inView.filter((task) => task.unit === name).length}
                selected={name === unit}
                onPress={() => onUnit(name === unit ? null : name)}
              />
            ))}
          </Box>
        ) : null}
      </Box>
      <Box
        style={{
          flexDirection: 'column',
          flexShrink: 0,
          gap: y(3),
          padding: { left: x(9), right: x(9), top: y(8) },
        }}
      >
        <Label size={12.5} color={theme.muted} grow>
          {username}
        </Label>
        {notice ? (
          <Label size={12.5} color={theme.soon}>
            {notice}
          </Label>
        ) : null}
      </Box>
    </Box>
  );
}

function Item({
  icon,
  label,
  count,
  selected,
  onPress,
}: {
  icon?: { readonly node: IconNode; readonly glyph: string };
  label: string;
  count: number;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Row height={28} inset={9} selected={selected} onPress={onPress}>
      {icon ? <Icon {...icon} color={selected ? theme.fg : theme.muted} /> : null}
      <Label size={13} weight={540} color={selected ? theme.fg : theme.soft} grow>
        {label}
      </Label>
      {count > 0 ? (
        <Label size={12} color={theme.muted}>
          {count}
        </Label>
      ) : null}
    </Row>
  );
}

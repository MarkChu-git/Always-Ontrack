/** Icons as vector paths, with a character for terminals that only draw text. */
import { useEffect, useState } from 'react';
import { Box, Path } from '@zenbu-labs/pixel/core';
import type { IconNode } from 'lucide';
import { useScreen } from './root';
import { STATUS_ICON, type TaskStatus } from './tasks';

/** Pixel draws paths only, so the other shapes an icon is made of become one. */
export function toPath(node: IconNode): string {
  return node
    .map(([tag, attributes]) => {
      const n = (name: string) => Number(attributes[name] ?? 0);
      switch (tag) {
        case 'path':
          return absoluteStart(String(attributes.d));
        case 'circle':
          return ring(n('cx'), n('cy'), n('r'));
        case 'line':
          return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
        case 'polyline':
          return `M${String(attributes.points)}`;
        case 'rect': {
          const [x, y, w, h, r] = [n('x'), n('y'), n('width'), n('height'), n('rx')];
          const corner = (dx: number, dy: number) =>
            r === 0 ? '' : `a${r} ${r} 0 0 1 ${dx} ${dy}`;
          return `M${x + r} ${y}h${w - 2 * r}${corner(r, r)}v${h - 2 * r}${corner(-r, r)}h${2 * r - w}${corner(-r, -r)}v${2 * r - h}${corner(r, -r)}Z`;
        }
        default:
          throw new Error(`No path for <${tag}>.`);
      }
    })
    .join('');
}

/**
 * A path that opens with `m` starts at that point on its own, but at an offset
 * once it follows another path. Points after the first stay relative.
 */
function absoluteStart(d: string): string {
  const start = /^m\s*(-?[\d.]+)[\s,]*(-?[\d.]+)\s*/u.exec(d);
  if (!start) return d;
  const rest = d.slice(start[0].length);
  return `M${start[1]} ${start[2]}${/^[-\d.]/u.test(rest) ? 'l' : ''}${rest}`;
}

function ring(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
}

export function Icon({
  node,
  glyph,
  color,
  size = 15,
}: {
  node: IconNode;
  glyph: string;
  color: string;
  size?: number;
}) {
  const { s, cells, cell } = useScreen();
  return (
    <Path
      d={toPath(node)}
      viewBox={24}
      glyph={glyph}
      stroke={{ width: 2, color, cap: 'round', join: 'round' }}
      style={
        cells
          ? { width: cell.width, height: cell.height, flexShrink: 0, color }
          : { width: s(size), height: s(size), flexShrink: 0 }
      }
    />
  );
}

/** How far along a task is, as a pie: empty, half, three quarters, full. */
const PIE: Partial<Record<TaskStatus, string>> = {
  working_on_it: 'M8 4.75a3.25 3.25 0 0 1 0 6.5Z',
  ready_for_feedback: 'M8 8V4.75A3.25 3.25 0 1 1 4.75 8Z',
  assess_in_portfolio: ring(8, 8, 3.25),
};

/** Drawn in the page colour on a filled disc. */
const MARK: Partial<Record<TaskStatus, string>> = {
  complete: 'M5.4 8.2 7.2 10l3.5-3.8',
  need_help: 'M8 4.9v3.6M8 11v.05',
};

export function StatusIcon({
  status,
  color,
  behind,
  size = 15,
}: {
  status: TaskStatus;
  color: string;
  /** The colour under the icon, for the marks cut out of a filled disc. */
  behind: string;
  size?: number;
}) {
  const { s, cells, cell } = useScreen();
  if (cells) {
    return (
      <Path
        d={ring(8, 8, 6)}
        viewBox={16}
        glyph={STATUS_ICON[status]}
        fill={color}
        style={{ width: cell.width, height: cell.height, flexShrink: 0, color }}
      />
    );
  }
  const box = { width: s(size), height: s(size) };
  const layer = { ...box, position: 'absolute' as const, inset: { left: 0, top: 0 } };
  const mark = MARK[status];
  const pie = PIE[status];
  return (
    <Box style={{ ...box, flexShrink: 0 }}>
      {mark ? (
        <Path d={ring(8, 8, 7)} viewBox={16} fill={color} style={layer} />
      ) : (
        <Path d={ring(8, 8, 6)} viewBox={16} stroke={{ width: 1.6, color }} style={layer} />
      )}
      {pie ? <Path d={pie} viewBox={16} fill={color} style={layer} /> : null}
      {mark ? (
        <Path
          d={mark}
          viewBox={16}
          stroke={{ width: 1.8, color: behind, cap: 'round', join: 'round' }}
          style={layer}
        />
      ) : null}
    </Box>
  );
}

const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] as const;

/** Something is happening and nobody knows how long it takes. */
export function Spinner({
  color,
  track,
  size = 15,
}: {
  color: string;
  track: string;
  size?: number;
}) {
  const { s, cells, cell } = useScreen();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTurn((now) => now + 1), 80);
    return () => clearInterval(timer);
  }, []);
  const angle = (turn / FRAMES.length) * 2 * Math.PI;
  const at = (radians: number) =>
    `${(8 + 6 * Math.cos(radians)).toFixed(2)} ${(8 + 6 * Math.sin(radians)).toFixed(2)}`;
  const box = cells
    ? { width: cell.width, height: cell.height }
    : { width: s(size), height: s(size) };
  const layer = { ...box, position: 'absolute' as const, inset: { left: 0, top: 0 } };
  return (
    <Box style={{ ...box, flexShrink: 0 }}>
      {cells ? null : (
        <Path d={ring(8, 8, 6)} viewBox={16} stroke={{ width: 1.8, color: track }} style={layer} />
      )}
      <Path
        d={`M${at(angle)}A6 6 0 0 1 ${at(angle + Math.PI / 2)}`}
        viewBox={16}
        glyph={FRAMES[turn % FRAMES.length]}
        stroke={{ width: 1.8, color, cap: 'round' }}
        style={{ ...layer, color }}
      />
    </Box>
  );
}

/**
 * Pictures of the TUI, drawn by the real engine from sample data, in `tui-shots/`.
 *
 *   bun scripts/tui-shots.tsx [columns] [rows] [pixels per cell row]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { createRef } from 'react';
import { Box, type NodeHandle } from '@zenbu-labs/pixel/core';
import { App } from '../src/tui/app';
import { loadBinding, openEngine } from '../src/tui/engine';
import { mount, toKey } from '../src/tui/root';
import { sampleServices } from '../test/support/tui-fixtures';
import { TestTerminal } from './tui-terminal';

/** What to press before each picture. `ctrl+k` is a chord, `text:abc` is typed. */
const SHOTS: readonly (readonly [name: string, ...keys: string[]])[] = [
  ['list'],
  ['menu', 'ctrl+k'],
  ['task', 'escape', 'enter'],
  ['status', 's'],
  ['submit', 'escape', 'u'],
];

const DIRECTORY = 'tui-shots';

function chosen(): typeof SHOTS {
  const { TUI_SHOTS } = process.env;
  if (!TUI_SHOTS) return SHOTS;
  const shots = JSON.parse(TUI_SHOTS) as typeof SHOTS;
  for (const [name] of shots) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`Not a name for a picture: ${name}`);
  }
  return shots;
}

const NO_MODS = { shift: false, alt: false, ctrl: false, super: false };

function press(bus: ReturnType<typeof mount>['bus'], key: string): void {
  if (key.startsWith('text:')) {
    bus.paste(key.slice('text:'.length));
    return;
  }
  const ctrl = key.startsWith('ctrl+');
  const name = ctrl ? key.slice('ctrl+'.length) : key;
  bus.key(
    toKey({
      key: name,
      kind: 'press',
      text: !ctrl && name.length === 1 ? name : undefined,
      mods: { ...NO_MODS, ctrl },
    }),
  );
}

async function inside(): Promise<void> {
  const binding = loadBinding();
  if (!binding) throw new Error('Pixel has no engine for this machine.');
  const engine = await openEngine(binding);
  if (!engine) return;
  const page = createRef<NodeHandle>();
  const shots = chosen();
  const services = sampleServices(
    process.env.TUI_SIGNED_OUT ? { load: async () => ({ kind: 'auth_required' }) } : {},
  );
  const app = mount(
    <Box ref={page} style={{ width: '100%', height: '100%' }}>
      <App {...services} />
    </Box>,
    engine,
  );
  await Bun.sleep(400);
  for (const [name, ...keys] of shots) {
    for (const key of keys) {
      press(app.bus, key);
      await Bun.sleep(80);
    }
    await Bun.sleep(350);
    const png = page.current?.toImage();
    if (!png) throw new Error('The engine drew nothing.');
    await writeFile(`${DIRECTORY}/${name}.png`, png);
  }
  app.stop();
}

async function outside(columns: number, rows: number, cell: number) {
  chosen();
  await mkdir(DIRECTORY, { recursive: true });
  const terminal = new TestTerminal({ columns, rows, cell, graphics: true });
  const child = Bun.spawn([process.execPath, import.meta.path, '--inside'], {
    terminal: terminal.pty,
    env: { ...process.env, PIXEL_RENDERER: process.env.PIXEL_RENDERER ?? 'kitty' },
  });
  const code = await child.exited;
  if (code !== 0) throw new Error(`The TUI exited with ${code}:\n${terminal.text().trim()}`);
  terminal.close();
}

if (import.meta.main) {
  if (process.argv[2] === '--inside') {
    await inside();
    process.exit(0);
  }
  const [columns = '150', rows = '46', cell = '18'] = process.argv.slice(2);
  await outside(Number(columns), Number(rows), Number(cell));
}

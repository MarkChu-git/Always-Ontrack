import { afterEach, describe, expect, test } from 'bun:test';
import { useState } from 'react';
import { KeyBus, singleLine, useInput, type Key, type Layer } from '../src/tui/keys';
import { toKey, useScreen } from '../src/tui/root';
import { TextField } from '../src/tui/ui';
import { drive, type Driver } from './support/tui-driver';

let open: Driver | undefined;
afterEach(() => open?.stop());

const press = (name: string, change: Partial<Key> = {}): Key => ({
  name,
  text: name.length === 1 ? name : '',
  ctrl: false,
  shift: false,
  alt: false,
  ...change,
});

/** A bus that writes down who got what. */
function listen(...layers: Layer[]) {
  const bus = new KeyBus();
  const got: string[] = [];
  const leave = layers.map((layer) =>
    bus.add({
      layer,
      handlers: {
        current: {
          onKey: (key) => got.push(`${layer} ${key.name}`),
          onPaste: (text) => got.push(`${layer} "${text}"`),
        },
      },
    }),
  );
  return { bus, got, leave };
}

describe('layers', () => {
  test('only the highest one gets keys and pastes', () => {
    const { bus, got, leave } = listen('page', 'dialog', 'menu');
    bus.key(press('a'));
    leave[2]!();
    bus.key(press('b'));
    bus.paste('text');
    leave[1]!();
    bus.key(press('c'));
    leave[0]!();
    bus.key(press('d'));
    expect(got).toEqual(['menu a', 'dialog b', 'dialog "text"', 'page c']);
  });

  test('a paste goes into the open field', () => {
    const { bus, got } = listen('page');
    let typed = '';
    bus.field((text) => (typed += text));
    bus.paste('one\ntwo');
    expect(typed).toBe('onetwo');
    expect(got).toEqual([]);
  });

  test('a menu opened by a dialog comes before it, whichever was there first', () => {
    const { bus, got } = listen('menu', 'dialog', 'page');
    bus.key(press('a'));
    expect(got).toEqual(['menu a']);
  });

  test('handlers on one layer all get the key', () => {
    const { bus, got } = listen('page', 'page');
    bus.key(press('a'));
    expect(got).toEqual(['page a', 'page a']);
  });
});

describe('text', () => {
  test('a paste is one line of plain text', () => {
    expect(singleLine('one\r\ntwo\u001B[31m\u0007\tthree')).toBe('onetwothree');
    const { bus, got } = listen('page');
    bus.paste('\r\n\u001B[0m');
    expect(got).toEqual([]);
  });

  test('letters already on their way go into a field that has just opened', () => {
    const { bus, got } = listen('page');
    let typed = '';
    const leave = bus.field((text) => (typed += text));
    bus.stray(press('a'));
    bus.stray(press('escape'));
    leave();
    bus.stray(press('b'));
    expect(typed).toBe('a');
    expect(got).toEqual(['page escape', 'page b']);
  });

  test('leaving one field does not close the next', () => {
    const { bus } = listen('page');
    let typed = '';
    const leave = bus.field(() => {});
    bus.field((text) => (typed += text));
    leave();
    bus.stray(press('a'));
    expect(typed).toBe('a');
  });

  test('a chord types nothing', () => {
    const mods = { shift: false, alt: false, ctrl: true, super: false };
    expect(toKey({ key: 'K', kind: 'press', text: 'k', mods })).toEqual(
      press('k', { text: '', ctrl: true }),
    );
    expect(toKey({ key: 'é', kind: 'press', text: 'é', mods: { ...mods, ctrl: false } }).text).toBe(
      'é',
    );
  });
});

function Field({ got }: { got: string[] }) {
  const [value, setValue] = useState('');
  const [typing, setTyping] = useState(true);
  const { width } = useScreen();
  useInput('page', {
    onKey(key) {
      got.push(`${key.ctrl ? 'ctrl+' : ''}${key.name}`);
      if (key.name === 'escape') setTyping(false);
    },
  });
  return (
    <TextField value={value} onChange={setValue} focused={typing} placeholder={`Width ${width}`} />
  );
}

describe('a field', () => {
  test('keeps what is typed and passes the keys that move or act on', async () => {
    const got: string[] = [];
    open = drive(<Field got={got} />);
    await open.see('Width 1350');
    await open.type('ab c');
    await open.press('backspace', 'enter', 'up', 'down', 'tab', 'ctrl+k', 'ctrl+r');
    expect(open.text()).toBe('ab ');
    expect(got).toEqual(['enter', 'up', 'down', 'tab', 'ctrl+k', 'ctrl+r']);
    await open.press('escape', 'x');
    expect(open.text()).toBe('ab ');
    expect(got.slice(-2)).toEqual(['escape', 'x']);
  });

  test('follows a resize', async () => {
    open = drive(<Field got={[]} />);
    await open.see('Width 1350');
    await open.resize(300, 200);
    await open.see('Width 300');
  });
});

/** What a terminal without the kitty keyboard protocol leads the engine to report. */
describe('a paste or Escape the engine takes apart', () => {
  const NO_MODS = { shift: false, alt: false, ctrl: false, super: false };
  const START = ['escape', '[', '2', '0', '0', '~'];

  function Page({ got, field }: { got: string[]; field: boolean }) {
    const [value, setValue] = useState('');
    useInput('page', {
      onKey: (key) => got.push(key.name),
      onPaste: (text) => got.push(`"${text}"`),
    });
    return field ? <TextField value={value} onChange={setValue} focused /> : null;
  }

  async function show(field = false) {
    const got: string[] = [];
    const page = drive(<Page got={got} field={field} />, { kittyKeyboard: false });
    open = page;
    const unknown = async (alt = false) => {
      page.engine.emit({ type: 'key', key: 'unknown', kind: 'press', mods: { ...NO_MODS, alt } });
      await page.settle();
    };
    await page.settle();
    return { page, got, unknown };
  }

  test('is one paste, without its colours and line breaks', async () => {
    const { page, got, unknown } = await show();
    await page.press(...START, 'q');
    await unknown();
    await page.press('2', 'enter');
    await Bun.sleep(100);
    expect(got).toEqual([]);
    await page.press('s');
    await unknown();
    await Bun.sleep(40);
    await page.press('j');
    expect(got).toEqual(['"q2s"', 'j']);
  });

  test('goes into the field that has the cursor and leaves it open', async () => {
    const { page, got } = await show(true);
    await page.type('a');
    await page.press(...START, 'b', 'c', 'escape', '[', '2', '0', '1', '~');
    await page.type('d');
    expect(page.text()).toBe('abcd');
    expect(got).toEqual([]);
  });

  test('Escape alone still arrives, and before the next key', async () => {
    const { page, got } = await show();
    await page.press('escape');
    await Bun.sleep(40);
    await page.press('escape', 'j', 'escape', '[', 'x');
    expect(got).toEqual(['escape', 'escape', 'j', 'escape', '[', 'x']);
  });

  test('two Escapes in one key are an Escape, and the next key counts', async () => {
    const { page, got, unknown } = await show();
    await unknown(true);
    await Bun.sleep(40);
    await unknown(true);
    await page.press('j');
    expect(got).toEqual(['escape', 'escape', 'j']);
  });

  test('Alt with an arrow, a page key or a letter does nothing', async () => {
    const { page, got, unknown } = await show();
    await unknown(true);
    await page.press('[', 'D');
    await unknown(true);
    await page.press('[', '5', '~');
    await unknown(true);
    await unknown();
    await page.press('j');
    await Bun.sleep(40);
    expect(got).toEqual(['j']);
  });
});

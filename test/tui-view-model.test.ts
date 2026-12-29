import { describe, expect, test } from 'bun:test';
import * as lucide from 'lucide';
import { toPath } from '../src/tui/icons';
import type { TaskStatus } from '../src/tui/tasks';
import { darkTheme, isLight, lightTheme } from '../src/tui/theme';
import {
  VIEWS,
  dueColor,
  dueLabel,
  groupTasks,
  matchesQuery,
  printable,
  sessionNotice,
  meets,
  splitTitle,
  statusLabel,
} from '../src/tui/view-model';
import { SAMPLE_TASKS, sampleTask } from './support/tui-fixtures';

const task = (change: Partial<Parameters<typeof sampleTask>[0]> = {}) =>
  sampleTask({ unit: 'FIT1045', title: 'P1: Workbook', status: 'not_started', ...change });

describe('text', () => {
  test('a title is a code and a name, or only a name', () => {
    expect(splitTitle('P1: Algorithm design')).toEqual({ code: 'P1', name: 'Algorithm design' });
    expect(splitTitle('T1: One: two')).toEqual({ code: 'T1', name: 'One: two' });
    expect(splitTitle('Lab test')).toEqual({ code: '', name: 'Lab test' });
    expect(splitTitle('Quiz 3: Data')).toEqual({ code: '', name: 'Quiz 3: Data' });
    expect(splitTitle('')).toEqual({ code: '', name: '' });
    expect(splitTitle('\u001B[1mP2\u001B[0m: Two\nlines')).toEqual({
      code: 'P2',
      name: 'Two lines',
    });
  });

  test('printable text has no control characters and no half characters', () => {
    expect(printable('a\u001B[31mb\u0000c\u009Bd')).toBe('abcd');
    expect(printable('\u001B]8;;http://x\u001B\\link\u001B]8;;\u001B\\ \u001BPq\u001B\\b')).toBe(
      'link b',
    );
    expect(printable('\u001B[38;2;1;2;3mred\u001B[0m \u001B(Bkeys\u001B7')).toBe('red keys');
    // Nothing ends this title, so only the escape character goes.
    expect(printable('a\u001B]0;b')).toBe('a0;b');
    expect(printable('a\u202Eb\u2066c')).toBe('abc');
    expect(printable('x\uD83D')).toBe('x\uFFFD');
    expect(printable('a\tb')).toBe('a b');
    expect(printable(' a \r\n b\rc ')).toBe('a b c');
    expect(printable('a\r\n\r\nb\u0007', true)).toBe('a\n\nb');
    expect(printable('👩‍👩‍👧‍👦 动态 שלום')).toBe('👩‍👩‍👧‍👦 动态 שלום');
  });

  test('a status keeps the name OnTrack has for it, known or not', () => {
    expect(statusLabel(task({ status: 'need_help', statusRaw: 'fix_and_resubmit' }))).toBe(
      'Fix and resubmit',
    );
    expect(statusLabel(task({ statusRaw: 'something_new' }))).toBe('Something new');
    expect(statusLabel(task({ statusRaw: undefined }))).toBe('Not started');
  });
});

test('what the website shares runs without Node', async () => {
  for (const name of ['view-model', 'tasks', 'theme']) {
    const built = await Bun.build({
      entrypoints: [`src/tui/${name}.ts`],
      target: 'browser',
      external: ['*'],
    });
    const source = await built.outputs[0]!.text();
    expect(source).not.toMatch(/\b(?:node:|Buffer|process|Bun)\b/u);
  }
});

describe('the list', () => {
  test('every task is in one of the first three views, and in the last', () => {
    for (const one of SAMPLE_TASKS) {
      expect(VIEWS.filter((view) => view.has(one)).map((view) => view.id)).toHaveLength(2);
    }
  });

  test('groups go from what needs work to what is done, each by due date', () => {
    const groups = groupTasks([
      task({ title: 'done', status: 'complete' }),
      task({ title: 'undated 10', dueInDays: null }),
      task({ title: 'undated 9', dueInDays: null }),
      task({ title: 'later', dueInDays: 8 }),
      task({ title: 'late', dueInDays: -8 }),
      task({ title: 'sent', status: 'ready_for_feedback' }),
      task({ title: 'redo', status: 'need_help', statusRaw: 'redo' }),
      task({ title: 'help', status: 'need_help' }),
    ]);
    expect(groups.map((group) => group.label)).toEqual([
      'Need help',
      'Redo',
      'Not started',
      'Ready for feedback',
      'Complete',
    ]);
    expect(groups[2]!.tasks.map((one) => one.title)).toEqual([
      'late',
      'later',
      'undated 9',
      'undated 10',
    ]);
    expect(groupTasks([])).toEqual([]);
  });

  test('a search needs every word, in any order and case', () => {
    const one = task({ unit: 'FIT2004', title: 'T3: Dynamic programming' });
    for (const query of ['', '  ', 'dyn', 'PROGRAMMING t3', 'fit2004 not started'])
      expect(matchesQuery(one, query)).toBe(true);
    expect(matchesQuery(one, 'dynamic fit1045')).toBe(false);
  });
});

test('a task to finish first is far enough once it is past what is asked', () => {
  const at = (status: TaskStatus, statusRaw: string = status) => task({ status, statusRaw });
  expect(meets(at('complete'), 'ready_for_feedback')).toBe(true);
  expect(meets(at('assess_in_portfolio', 'discuss'), 'discuss')).toBe(true);
  expect(meets(at('assess_in_portfolio', 'discuss'), 'ready_for_feedback')).toBe(true);
  expect(meets(at('ready_for_feedback'), 'complete')).toBe(false);
  expect(meets(at('need_help'), 'ready_for_feedback')).toBe(false);
});

describe('deadlines', () => {
  test('are near days by name and far ones by date', () => {
    const label = (dueInDays: number | null, status: 'not_started' | 'complete' = 'not_started') =>
      dueLabel(task({ due: 'Aug 21', dueInDays, status }));
    expect([-9, -1, 0, 1, 2, 7, 8].map((days) => label(days))).toEqual([
      '9 days late',
      '1 day late',
      'Today',
      'Tomorrow',
      'In 2 days',
      'In 7 days',
      'Aug 21',
    ]);
    expect(label(null)).toBe('');
    expect(label(1, 'complete')).toBe('Aug 21');
  });

  test('nothing is late or urgent once it is with staff', () => {
    const sent = task({ status: 'ready_for_feedback', due: 'Aug 21', dueInDays: -3 });
    expect(dueLabel(sent)).toBe('Aug 21');
    expect(dueColor(sent, darkTheme)).toBe(darkTheme.muted);
  });

  test('take a colour when there is little time left', () => {
    const color = (dueInDays: number | null) => dueColor(task({ dueInDays }), lightTheme);
    expect([-1, 0, 3, 4, null].map(color)).toEqual([
      lightTheme.urgent,
      lightTheme.soon,
      lightTheme.soon,
      lightTheme.muted,
      lightTheme.muted,
    ]);
  });

  test('the next sign-in is announced two days ahead', () => {
    const now = Date.parse('2026-08-10T00:00:00Z');
    const notice = (minutes: number) =>
      sessionNotice(new Date(now + minutes * 60_000).toISOString(), now);
    expect(notice(48 * 60)).toBeNull();
    expect(notice(47 * 60)).toBe('Sign in again in 47 h');
    expect(notice(59)).toBe('Sign in again in 59 min');
    expect(notice(0)).toBe('Sign in again in 1 min');
    expect(notice(-1)).toBe('Session expired');
    expect(sessionNotice(null, now)).toBeNull();
    expect(sessionNotice('soon', now)).toBeNull();
  });
});

describe('drawing', () => {
  test('the shapes of an icon become one path', () => {
    expect(toPath([['circle', { cx: 12, cy: 12, r: 10 }]])).toBe(
      'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0Z',
    );
    expect(toPath([['line', { x1: 1, y1: 2, x2: 3, y2: 4 }]])).toBe('M1 2L3 4');
    expect(toPath([['polyline', { points: '1 2 3 4' }]])).toBe('M1 2 3 4');
    expect(toPath([['rect', { x: 1, y: 2, width: 6, height: 5 }]])).toBe('M1 2h6v5h-6v-5Z');
    // The second path must not start where the first one ended.
    expect(
      toPath([
        ['path', { d: 'M1 1h2' }],
        ['path', { d: 'm6 9 6 6' }],
      ]),
    ).toBe('M1 1h2M6 9l6 6');
    expect(() => toPath([['ellipse', {}]])).toThrow('No path for <ellipse>.');
  });

  test('every icon the TUI uses can be drawn', async () => {
    const used = new Set<string>();
    for await (const file of new Bun.Glob('src/tui/*.tsx').scan()) {
      const source = await Bun.file(file).text();
      const names = /import \{([^}]*)\} from 'lucide';/u.exec(source)?.[1] ?? '';
      for (const name of names.split(',')) {
        if (name.trim() !== '' && !name.includes('type ')) used.add(name.trim());
      }
    }
    expect(used.size).toBeGreaterThan(5);
    const icons = new Map(Object.entries(lucide));
    for (const name of used) {
      expect(toPath(icons.get(name) as lucide.IconNode)).toMatch(/^M/u);
    }
  });

  test('all text can be read, on the selected row too', () => {
    const light = (color: string) => {
      const [red, green, blue] = [1, 3, 5]
        .map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255)
        .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue! + 0.05;
    };
    const contrast = (a: string, b: string) =>
      Math.max(light(a), light(b)) / Math.min(light(a), light(b));
    for (const theme of [darkTheme, lightTheme]) {
      for (const text of [theme.fg, theme.soft, theme.muted, theme.urgent, theme.soon]) {
        for (const under of [theme.bg, theme.panel, theme.raised, theme.hover, theme.selection]) {
          expect(contrast(text, under)).toBeGreaterThan(4.5);
        }
      }
      // The selection shows in the sidebar as well as on the page.
      expect(contrast(theme.selection, theme.bg)).toBeGreaterThan(1.12);
      expect(contrast(theme.selection, theme.panel)).toBeGreaterThan(1.12);
    }
  });

  test('the theme follows the background of the terminal', () => {
    expect(isLight([255, 255, 255])).toBe(true);
    expect(isLight([253, 246, 227])).toBe(true);
    expect(isLight([0, 43, 54])).toBe(false);
    expect(isLight([0, 0, 0])).toBe(false);
  });
});

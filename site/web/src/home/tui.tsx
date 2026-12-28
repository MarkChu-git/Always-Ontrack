/**
 * The product's own screen, playable. Colours, icons, labels and the sample
 * tasks are imported from src/tui, so it looks like the version the site was
 * built with. It plays by itself until somebody touches it.
 */
import { type as text } from '@site/ui/styles';
import { font, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';

import {
  FAKE_TASKS,
  humanizeStatus,
  STATUS_LABEL,
  STATUS_SHORT_LABEL,
  type TaskStatus,
  type TuiTask,
} from '../../../../src/tui/tasks';
import { StatusIcon } from './icons';
import { darkTheme, lightTheme, type Theme } from '../../../../src/tui/theme';

const OPEN: TaskStatus[] = ['not_started', 'working_on_it', 'need_help'];
const TABS: { label: string; has(task: TuiTask): boolean }[] = [
  { label: 'All', has: () => true },
  { label: 'Active', has: ({ status }) => OPEN.includes(status) },
  { label: 'Ready', has: ({ status }) => /^(?:ready|assess)/u.test(status) },
  { label: 'Done', has: ({ status }) => status === 'complete' },
];
const TRIGGERS: [key: string, status: TaskStatus][] = [
  ['w', 'working_on_it'],
  ['h', 'need_help'],
  ['n', 'not_started'],
  ['r', 'ready_for_feedback'],
  ['a', 'assess_in_portfolio'],
];
const COMMANDS: [name: string, text: string][] = [
  ['watch', 'Toggle watch mode'],
  ['theme', 'Switch dark / light theme'],
  ['reset', 'Put this demo back as it was'],
];

function due({ status, dueInDays }: TuiTask, theme: Theme): [text: string, color: string] {
  if (status === 'complete') return ['done', theme.status.complete];
  const days = dueInDays ?? 0;
  if (days < 0) return [`${-days}d overdue`, theme.urgent];
  return [days === 0 ? 'today' : `in ${days}d`, days <= 3 ? theme.soon : theme.muted];
}

/** What it does while nobody is there: a key, and how long to look at what it did. */
const SCRIPT: [key: string, wait: number][] = [
  ['ArrowDown', 650],
  ['ArrowDown', 650],
  ['ArrowUp', 900],
  ['Enter', 1900],
  ['r', 1500],
  ['Enter', 2200],
  ['Escape', 1300],
  ['p', 130],
  ['o', 130],
  ['r', 130],
  ['t', 1600],
  ['Escape', 1300],
  ['next', 1300],
  ['next', 1300],
  ['back', 500],
  ['back', 1700],
  ['reset', 1000],
];

interface TuiProps {
  isPlaying: boolean;
  onTakeOver(): void;
}

export function Tui({ isPlaying, onTakeOver }: TuiProps) {
  const [tasks, setTasks] = useState(FAKE_TASKS);
  const [selected, setSelected] = useState(0);
  const [tab, setTab] = useState(0);
  const [mode, setMode] = useState<'main' | 'detail' | 'palette'>('main');
  const [query, setQuery] = useState('');
  const [pick, setPick] = useState(0);
  const [pending, setPending] = useState<TaskStatus>();
  const [toast, setToast] = useState('');
  const [isWatching, setWatching] = useState(true);
  const [theme, setTheme] = useState(darkTheme);
  const root = useRef<HTMLDivElement>(null);

  const isPalette = mode === 'palette';
  const visible = useMemo(() => {
    const wanted = isPalette ? '' : query.toLowerCase();
    return tasks.filter(
      (one) =>
        TABS[tab]!.has(one) &&
        `${one.title} ${one.unit} ${STATUS_LABEL[one.status]}`.toLowerCase().includes(wanted),
    );
  }, [tasks, tab, query, isPalette]);
  const at = Math.min(selected, Math.max(visible.length - 1, 0));
  const task = visible[at];
  const commands = COMMANDS.filter(([name]) => name.includes(isPalette ? query : ''));

  const reset = () => {
    setTasks(FAKE_TASKS);
    setSelected(0);
    setTab(0);
    setMode('main');
    setQuery('');
    setPending(undefined);
    setWatching(true);
  };
  const apply = (status: TaskStatus) => {
    setTasks((all) => all.map((one) => (one.id === task?.id ? { ...one, status } : one)));
    setPending(undefined);
    setToast(`status: ${humanizeStatus(status)}`);
  };
  const toggleWatch = () => {
    setToast(`watch ${isWatching ? 'off' : 'on'}`);
    setWatching(!isWatching);
  };
  const run = (name: string | undefined) => {
    setMode('main');
    setQuery('');
    if (name === 'watch') toggleWatch();
    if (name === 'theme') setTheme((now) => (now === darkTheme ? lightTheme : darkTheme));
    if (name === 'reset') reset();
  };
  const goTo = (index: number) => {
    setTab((index + TABS.length) % TABS.length);
    setSelected(0);
  };

  /** One key, taken as the real screen takes it. False leaves it to the page. */
  const press = (key: string): boolean => {
    if (key === 'reset') reset();
    else if (key === 'next') goTo(tab + 1);
    else if (key === 'back') goTo(tab - 1);
    else if (key === 'Escape') {
      if (mode === 'main' && !query) return false;
      if (pending) setPending(undefined);
      else {
        setMode('main');
        setQuery('');
      }
    } else if (mode === 'detail') {
      if (key === 'Enter' && pending) apply(pending);
      const next = TRIGGERS.find(([letter]) => letter === key)?.[1];
      if (next && next !== task?.status) setPending(next);
      if (/^[sdz]$/u.test(key)) setToast('in your terminal this opens real files');
      return key !== ' ' && !key.startsWith('Page');
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      const by = key === 'ArrowDown' ? 1 : -1;
      if (isPalette) setPick(Math.max(0, Math.min(pick + by, commands.length - 1)));
      else setSelected(Math.max(0, Math.min(at + by, visible.length - 1)));
    } else if (key === 'Enter') {
      if (isPalette) run(commands[pick]?.[0]);
      else if (task) setMode('detail');
    } else if (key === 'Backspace') setQuery(query.slice(0, -1));
    else if (key === '/' && !query && !isPalette) {
      setMode('palette');
      setPick(0);
    } else if (key.length === 1) {
      setQuery((now) => now + key);
      setSelected(0);
      setPick(0);
    } else return false;
    return true;
  };
  const latest = useRef(press);
  useEffect(() => {
    latest.current = press;
  });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!isPlaying || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let step = 0;
    const next = () => {
      const [key, wait] = SCRIPT[step % SCRIPT.length]!;
      latest.current(key);
      step += 1;
      timer = setTimeout(next, wait);
    };
    const sight = new IntersectionObserver(
      ([entry]) => {
        clearTimeout(timer);
        if (entry!.isIntersecting) timer = setTimeout(next, 1600);
      },
      { threshold: 0.3 },
    );
    sight.observe(root.current!);
    return () => {
      clearTimeout(timer);
      sight.disconnect();
    };
  }, [isPlaying]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.altKey || event.key === 'Tab') return;
    let { key } = event;
    if (event.ctrlKey) {
      if (key === 'ArrowRight') key = 'next';
      else if (key === 'ArrowLeft') key = 'back';
      else return;
    }
    // A focused button takes Enter and space itself.
    if ((key === 'Enter' || key === ' ') && event.target !== event.currentTarget) return;
    onTakeOver();
    if (press(key)) event.preventDefault();
  };

  const palette = {
    '--t-bg': theme.bg,
    '--t-panel': theme.panel,
    '--t-line': theme.border,
    '--t-fg': theme.fg,
    '--t-dim': theme.muted,
    '--t-accent': theme.accent,
    '--t-select': theme.selection,
    '--t-hover': theme.hover,
    '--t-on': theme.onAccent,
  } as CSSProperties;

  return (
    <div
      ref={root}
      role="application"
      aria-label="A playable copy of the ontrack screen. Arrow keys choose a task, Enter opens it, Escape goes back."
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onTakeOver}
      {...withStyle(stylex.props(text.code, styles.screen), palette)}
    >
      <header {...stylex.props(styles.header)}>
        <pre aria-hidden="true" {...stylex.props(styles.banner)}>
          {'█▀█ █▄ █ ▀█▀ █▀█ ▄▀█ █▀▀ █▄▀\n█▄█ █ ▀█  █  █▀▄ █▀█ █▄▄ █ █'}
        </pre>
        <p {...stylex.props(styles.who)}>
          <span style={{ color: theme.status.complete }}>●</span> alice.zhang <Dim>·</Dim>{' '}
          <span style={{ color: theme.status.complete }}>5d left</span>{' '}
          <span {...stylex.props(styles.wide)}>
            <Dim>·</Dim> <Accent>all units</Accent>
          </span>
          <br />
          <button type="button" onClick={toggleWatch} {...stylex.props(styles.tab, isWatching && styles.on)}>
            {isWatching ? '● watching' : '○ watch off'}
          </button>
        </p>
      </header>

      <div role="group" aria-label="Filter by state" {...stylex.props(styles.tabs)}>
        {TABS.map(({ label, has }, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={index === tab}
            onClick={() => goTo(index)}
            {...stylex.props(styles.tab, index === tab && styles.on)}
          >
            {label} {tasks.filter(has).length}
          </button>
        ))}
      </div>

      <div {...stylex.props(styles.panes)}>
        <Box title={`Tasks (${visible.length})`}>
          {visible.map((one, index) => {
            const [when_, tint] = due(one, theme);
            return (
              <button
                key={one.id}
                type="button"
                aria-current={index === at}
                onClick={() => {
                  setSelected(index);
                  setMode('detail');
                }}
                {...stylex.props(styles.row, index === at && styles.selected)}
              >
                <StatusIcon status={one.status} color={theme.status[one.status]} />
                <span {...stylex.props(styles.cut)}>{one.title}</span>
                <span style={{ color: tint }}>{when_}</span>
              </button>
            );
          })}
          {visible.length === 0 && <p {...stylex.props(styles.none)}>no tasks match the current filters</p>}
        </Box>
        <Box title={task?.title ?? ''} isSide>
          {task ? <Detail task={task} theme={theme} /> : <p {...stylex.props(styles.none)}>nothing selected</p>}
        </Box>
      </div>

      <p {...stylex.props(styles.box, styles.input, mode === 'main' && styles.focus)}>
        <Accent>❯</Accent>{' '}
        {!isPalette && query ? (
          <>
            {query}
            <Caret />
          </>
        ) : (
          <>
            <Caret />
            <Dim>Filter tasks…  (type / for commands)</Dim>
          </>
        )}
      </p>

      <footer {...stylex.props(styles.footer)}>
        <span>
          {(['ready_for_feedback', 'need_help', 'working_on_it'] as const).map((status) => {
            const count = tasks.filter((one) => one.status === status).length;
            return (
              count > 0 && (
                <span key={status} {...stylex.props(styles.count)}>
                  <StatusIcon status={status} color={theme.status[status]} />{' '}
                  <Dim>
                    {count} {STATUS_SHORT_LABEL[status]}
                  </Dim>
                </span>
              )
            );
          })}
        </span>
        <span {...stylex.props(styles.wide)}>
          <Accent>↑↓</Accent> <Dim>select</Dim> <Accent>enter</Accent> <Dim>open</Dim>{' '}
          <Accent>ctrl+←→</Accent> <Dim>tabs</Dim> <Accent>/</Accent> <Dim>commands</Dim>
        </span>
      </footer>

      {mode === 'detail' && task && (
        <div {...stylex.props(styles.box, styles.over, styles.focus)}>
          <b {...stylex.props(styles.strong)}>{task.title}</b>
          <Detail task={task} theme={theme} />
          <p {...stylex.props(styles.keys)}>
            {(
              [
                ['s', 'Submit files'],
                ['d', 'Task PDF'],
                ['z', 'Resources'],
              ] as const
            ).map(([key, label]) => (
              <button key={key} type="button" onClick={() => press(key)} {...stylex.props(styles.tab)}>
                <Accent>[{key}]</Accent> {label}
              </button>
            ))}
          </p>
          <div>
            <Dim>Set status:</Dim>
            <p {...stylex.props(styles.keys)}>
              {TRIGGERS.filter(([, status]) => status !== task.status).map(([key, status]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => (pending === status ? apply(status) : setPending(status))}
                  {...stylex.props(styles.tab, pending === status && styles.on)}
                >
                  <span {...stylex.props(pending !== status && styles.accent)}>[{key}]</span> {humanizeStatus(status)}
                </button>
              ))}
            </p>
          </div>
          <p {...stylex.props(styles.last)}>
            {pending ? (
              <>
                <span style={{ color: theme.soon }}>Apply {humanizeStatus(pending)}?</span>{' '}
                <Dim>enter / click again to confirm · esc cancel</Dim>
              </>
            ) : (
              <button type="button" onClick={() => press('Escape')}>
                <Dim>esc / click here to close</Dim>
              </button>
            )}
          </p>
        </div>
      )}

      {isPalette && (
        <div {...stylex.props(styles.box, styles.palette, styles.focus)}>
          <p {...stylex.props(styles.ask)}>
            <Accent>/</Accent> {query}
            <Caret />
            {!query && <Dim>Type a command…</Dim>}
          </p>
          {commands.map(([name, label], index) => (
            <button
              key={name}
              type="button"
              onClick={() => run(name)}
              {...stylex.props(styles.row, index === pick && styles.selected)}
            >
              <span {...stylex.props(index === pick && styles.accent)}>/{name}</span>
              <Dim>{label}</Dim>
            </button>
          ))}
          {commands.length === 0 && <p {...stylex.props(styles.none)}>no matching commands</p>}
        </div>
      )}

      {toast && (
        <p role="status" {...stylex.props(styles.box, styles.toast)}>
          {toast}
        </p>
      )}
    </div>
  );
}

const withStyle = <T extends { style?: object }>(props: T, style: CSSProperties) => ({
  ...props,
  style: { ...props.style, ...style },
});

const Dim = ({ children }: { children: ReactNode }) => <span {...stylex.props(styles.dim)}>{children}</span>;
const Accent = ({ children }: { children: ReactNode }) => (
  <span {...stylex.props(styles.accent)}>{children}</span>
);
const Caret = () => <span aria-hidden="true" {...stylex.props(styles.caret)} />;

/** A box of box-drawing characters, whose title interrupts its upper line. */
const Box = ({ title, isSide = false, children }: { title: string; isSide?: boolean; children: ReactNode }) => (
  <section {...stylex.props(styles.box, isSide && styles.side)}>
    <span aria-hidden="true" {...stylex.props(styles.legend)}>
      {title}
    </span>
    {children}
  </section>
);

const Detail = ({ task, theme }: { task: TuiTask; theme: Theme }) => {
  const [when_, tint] = due(task, theme);
  return (
    <div {...stylex.props(styles.detail)}>
      <b {...stylex.props(styles.pill)} style={{ backgroundColor: theme.status[task.status] }}>
        <StatusIcon status={task.status} /> {STATUS_LABEL[task.status]}
      </b>
      <p>
        <Dim>Due</Dim> {task.due} <span style={{ color: tint }}>{when_}</span> <Dim>({task.dateSource})</Dim>
      </p>
      <p>
        <Dim>Unit</Dim> {task.unit}
      </p>
      <p>{task.description}</p>
      {task.prerequisites.length > 0 && (
        <p>
          <Dim>Requires</Dim> <Accent>{task.prerequisites.join(', ')}</Accent>
        </p>
      )}
    </div>
  );
};

const blink = stylex.keyframes({ '50%': { opacity: 0 } });

const styles = stylex.create({
  screen: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
    height: { default: '33rem', [when.phone]: '30rem' },
    padding: { default: '1.25rem 1.5rem 1rem', [when.phone]: '0.875rem' },
    borderRadius: '0.75rem',
    overflow: 'hidden',
    color: 'var(--t-fg)',
    backgroundColor: 'var(--t-bg)',
    fontSize: { default: '0.875rem', [when.phone]: '0.75rem' },
    lineHeight: 1.6,
    letterSpacing: '-0.01em',
    outlineOffset: { default: 0, ':focus-visible': -2 },
    transitionProperty: 'background-color, color',
    transitionDuration: '200ms',
  },
  header: { display: 'flex', justifyContent: 'space-between', gap: '1rem' },
  banner: {
    fontFamily: font.code,
    fontSize: { default: '0.8125rem', [when.phone]: '0.5rem' },
    lineHeight: 1.12,
    letterSpacing: 0,
    color: 'var(--t-accent)',
  },
  who: { textAlign: 'end' },
  tabs: { display: 'flex', gap: '0.375rem' },
  tab: {
    paddingInline: '0.625em',
    borderRadius: 3,
    color: 'var(--t-dim)',
    backgroundColor: { default: 'transparent', ':hover': { default: null, [when.hover]: 'var(--t-hover)' } },
  },
  on: {
    color: 'var(--t-on)',
    backgroundColor: { default: 'var(--t-accent)', ':hover': { default: null, [when.hover]: 'var(--t-accent)' } },
    fontWeight: 600,
  },
  panes: {
    display: 'grid',
    gridTemplateColumns: { default: '45fr 55fr', [when.phone]: '1fr' },
    gap: '0.75rem',
    flex: 1,
    minHeight: 0,
    marginTop: '0.375rem',
  },
  box: {
    position: 'relative',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--t-line)',
    borderRadius: 7,
    padding: '0.75rem 0.5rem',
    minWidth: 0,
  },
  side: { paddingInline: '1rem', display: { default: 'block', [when.phone]: 'none' } },
  legend: {
    position: 'absolute',
    top: '-0.85em',
    insetInlineStart: '0.75rem',
    paddingInline: '0.375rem',
    color: 'var(--t-dim)',
    backgroundColor: 'var(--t-bg)',
    maxWidth: '80%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  focus: { borderColor: 'var(--t-accent)' },
  row: {
    display: 'grid',
    gridTemplateColumns: 'auto 1fr auto',
    gap: '0.75em',
    width: '100%',
    paddingInline: '0.625rem',
    paddingBlock: { default: '0.1875rem', [when.phone]: '0.3125rem' },
    borderRadius: 3,
    textAlign: 'start',
    backgroundColor: { default: 'transparent', ':hover': { default: null, [when.hover]: 'var(--t-hover)' } },
  },
  selected: {
    backgroundColor: { default: 'var(--t-select)', ':hover': { default: null, [when.hover]: 'var(--t-select)' } },
  },
  cut: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  none: { padding: '1rem 0.625rem', color: 'var(--t-dim)' },
  detail: { display: 'grid', gap: '0.625rem', justifyItems: 'start' },
  pill: { paddingInline: '0.625em', borderRadius: 3, color: 'var(--t-on)', fontWeight: 600 },
  input: { paddingBlock: '0.375rem', paddingInline: '0.75rem', whiteSpace: 'nowrap', overflow: 'hidden' },
  footer: { display: 'flex', justifyContent: 'space-between', gap: '1rem', paddingInline: '0.25rem', whiteSpace: 'nowrap' },
  count: { marginInlineEnd: '1em' },
  wide: { display: { default: 'inline', [when.phone]: 'none' } },
  over: {
    position: 'absolute',
    insetInline: { default: '12%', [when.phone]: '0.625rem' },
    top: '50%',
    transform: 'translateY(-50%)',
    display: 'grid',
    gap: '0.875rem',
    padding: { default: '1.25rem 1.5rem', [when.phone]: '1rem' },
    backgroundColor: 'var(--t-panel)',
    boxShadow: '0 1.5rem 4rem rgb(0 0 0 / 0.5)',
  },
  strong: { fontWeight: 620 },
  keys: { display: 'flex', flexWrap: 'wrap', gap: '0.25rem 0.375rem', marginInlineStart: '-0.625em', marginTop: '0.125rem' },
  last: { minHeight: '1.6em' },
  palette: {
    position: 'absolute',
    insetInline: { default: '22%', [when.phone]: '1rem' },
    top: '22%',
    padding: '0.5rem',
    backgroundColor: 'var(--t-panel)',
    boxShadow: '0 1.5rem 4rem rgb(0 0 0 / 0.5)',
  },
  ask: { padding: '0.25rem 0.625rem 0.625rem' },
  toast: {
    position: 'absolute',
    insetInlineEnd: '1.5rem',
    bottom: '3.25rem',
    padding: '0.375rem 0.875rem',
    backgroundColor: 'var(--t-panel)',
    borderColor: 'var(--t-accent)',
  },
  caret: {
    display: 'inline-block',
    width: '0.6em',
    height: '1.15em',
    verticalAlign: 'text-bottom',
    backgroundColor: 'var(--t-accent)',
    animationName: { default: blink, [when.calm]: 'none' },
    animationDuration: '1.1s',
    animationTimingFunction: 'step-end',
    animationIterationCount: 'infinite',
  },
  dim: { color: 'var(--t-dim)' },
  accent: { color: 'var(--t-accent)' },
});

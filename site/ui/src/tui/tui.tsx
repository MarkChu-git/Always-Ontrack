/**
 * The product's own screen, playable. Its views, groups, words and colours are
 * imported from src/tui, so it changes with the terminal app; the layout is a
 * copy of that app's. It plays by itself until somebody touches it.
 */
import { Logo } from '../logo';
import * as stylex from '@stylexjs/stylex';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import { TRIGGERS, humanizeStatus, type TaskStatus, type TuiTask } from '../../../../src/tui/tasks';
import {
  dueColor,
  dueLabel,
  groupTasks,
  matchesQuery,
  meets,
  splitTitle,
  statusLabel,
  VIEWS,
  viewOf,
  type ViewId,
} from '../../../../src/tui/view-model';
import { colours } from './colours';
import { Icon, StatusIcon, type IconName } from './icons';
import { KeyCap, Menu, reveal, search, type MenuItem } from './tui-menu';
import { TASKS, TODAY, type DemoTask } from './tui-tasks';
import { Upload, type Press } from './tui-upload';

/** The first task of a list. */
const TOP = { at: 0 } as const;
const UNITS = [...new Set(TASKS.map(({ unit }) => unit))].sort();

/** What it does while nobody is there: a key, and how long to look at what it did. */
const SCRIPT: [key: string, wait: number][] = [
  ['ArrowDown', 500],
  ['ArrowDown', 900],
  ['Enter', 2200],
  ['s', 1100],
  ['ArrowDown', 450],
  ['ArrowDown', 800],
  ['Enter', 2000],
  ['Escape', 1500],
  ['Ctrl K', 1200],
  ...[...'short'].map((letter): [string, number] => [letter, 120]),
  ['', 900],
  ['Enter', 2000],
  ['Escape', 900],
  ['2', 1700],
  ['1', 1200],
  ['reset', 1500],
];

interface Action {
  key: string;
  label: string;
  icon: IconName;
  run(): void;
}

interface TuiProps {
  root: RefObject<HTMLDivElement | null>;
  isPlaying: boolean;
  /** What the page around it looks like. */
  scheme: 'light' | 'dark';
  onTakeOver(): void;
}

export function Tui({ root, isPlaying, scheme, onTakeOver }: TuiProps) {
  /** Chosen in its menu. Without one it goes along with the page. */
  const [ownScheme, setOwnScheme] = useState<TuiProps['scheme']>();
  const isDark = (ownScheme ?? scheme) === 'dark';
  const [tasks, setTasks] = useState(TASKS);
  const [view, setView] = useState<ViewId>('active');
  const [unit, setUnit] = useState<string>();
  const [filter, setFilter] = useState('');
  const [isSearching, setSearching] = useState(false);
  /** The place is for when the task leaves the list: the next one is then in it. */
  const [selection, setSelection] = useState<{ id?: string; at: number }>(TOP);
  const [openId, setOpenId] = useState<string>();
  const [menu, setMenu] = useState<'commands' | 'status'>();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const [uploadId, setUploadId] = useState<string>();
  const [toast, setToast] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const uploadKeys = useRef<Press>(null);

  const groups = useMemo(
    () =>
      groupTasks(
        tasks.filter(
          (task) =>
            viewOf(view).has(task) && (!unit || task.unit === unit) && matchesQuery(task, filter),
        ),
      ),
    [tasks, view, unit, filter],
  );
  const listed = groups.flatMap((group) => group.tasks);
  const found = listed.findIndex(({ id }) => id === selection.id);
  const place = found < 0 ? Math.min(selection.at, listed.length - 1) : found;
  const selected = listed[place];
  // It stays with its task from the start, also when nobody has moved it.
  if (selected && (selected.id !== selection.id || place !== selection.at)) {
    setSelection({ id: selected.id, at: place });
  }
  const open = tasks.find(({ id }) => id === openId);
  const target = open ?? tasks.find(({ id }) => id === selected?.id);
  const uploading = tasks.find(({ id }) => id === uploadId);

  const show = (change: { view?: ViewId; unit?: string | undefined }) => {
    if (change.view) setView(change.view);
    if ('unit' in change) setUnit(change.unit);
    setOpenId(undefined);
    setSelection(TOP);
  };
  const select = (task: TuiTask) => setSelection({ id: task.id, at: place });
  const changeFilter = (text: string) => {
    setFilter(text);
    setSelection(TOP);
  };
  const openTask = (task: TuiTask) => {
    select(task);
    setOpenId(task.id);
    setSearching(false);
  };
  const step = (by: 1 | -1) => {
    const now = listed.findIndex(({ id }) => id === target?.id);
    // An open task that has left the list still has its place in it.
    const from = now >= 0 ? now : place - (by > 0 ? 1 : 0);
    const next = listed[Math.min(Math.max(from + by, 0), listed.length - 1)];
    if (!next) return;
    select(next);
    if (open) setOpenId(next.id);
  };
  const openMenu = (kind: 'commands' | 'status') => {
    setMenu(kind);
    setQuery('');
    // A status only staff can set is not in the list; most then go back to work.
    const now = TRIGGERS.find((status) => status === target?.statusRaw) ?? 'working_on_it';
    setAt(kind === 'status' ? TRIGGERS.indexOf(now) : 0);
  };
  const setStatus = (task: DemoTask, status: TaskStatus, change: Partial<DemoTask> = {}) => {
    setTasks((all) =>
      all.map((one) => (one.id === task.id ? { ...one, ...change, status, statusRaw: status } : one)),
    );
  };
  const reset = () => {
    setTasks(TASKS);
    show({ view: 'active', unit: undefined });
    setFilter('');
    setSearching(false);
    setMenu(undefined);
    setUploadId(undefined);
  };

  const save = (name: string) => setToast(`Saved ~/downloads/${name}`);
  const actions: Action[] = target
    ? [
        { key: 'u', label: 'Upload files', icon: 'upload', run: () => setUploadId(target.id) },
        {
          key: 'd',
          label: 'Task sheet',
          icon: 'download',
          run: () => save(`${target.unit}_${target.id}_task.pdf`),
        },
        {
          key: 'r',
          label: 'Resources',
          icon: 'folder',
          run: () => save(`${target.unit}-${target.id}-TaskResources.zip`),
        },
        ...(target.uploaded
          ? [
              {
                key: 'p',
                label: 'My submission',
                icon: 'file' as const,
                run: () => save(`${target.unit}_${target.id}_submission.pdf`),
              },
            ]
          : []),
      ]
    : [];

  const statusIcon = (status: TaskStatus, behind = colours.raised) => (
    <StatusIcon status={status} color={colours.status[status]} behind={behind} />
  );
  const menuItems = (): MenuItem[] => {
    if (!menu) return [];
    if (menu === 'status') {
      return TRIGGERS.map((status) => ({
        id: status,
        label: humanizeStatus(status),
        icon: statusIcon(status),
        isCurrent: status === target?.statusRaw,
        run: () => {
          if (target && target.statusRaw !== status) setStatus(target, status);
        },
      }));
    }
    return [
      ...(target
        ? [
            ...actions.map((action) => ({
              id: action.key,
              label: action.label,
              section: splitTitle(target.title).name,
              icon: <Icon name={action.icon} />,
              hotkey: action.key.toUpperCase(),
              run: action.run,
            })),
            {
              id: 'status',
              label: 'Change status',
              section: splitTitle(target.title).name,
              icon: statusIcon(target.status),
              hotkey: 'S',
              run: () => openMenu('status'),
            },
          ]
        : []),
      ...VIEWS.map(({ id, label }, index) => ({
        id: `view-${id}`,
        section: 'Views',
        label,
        icon: <Icon name={id} />,
        hotkey: String(index + 1),
        isCurrent: id === view,
        run: () => show({ view: id }),
      })),
      ...[undefined, ...UNITS].map((name) => ({
        id: `unit-${name ?? 'all'}`,
        section: 'Units',
        label: name ?? 'All units',
        icon: <Icon name="book" />,
        isCurrent: name === unit,
        run: () => show({ unit: name }),
      })),
      {
        id: 'refresh',
        section: 'Ontrack',
        label: 'Refresh',
        icon: <Icon name="refresh" />,
        run: reset,
      },
      {
        id: 'theme',
        section: 'Ontrack',
        label: isDark ? 'Light theme' : 'Dark theme',
        icon: <Icon name="theme" />,
        run: () => setOwnScheme(isDark ? 'light' : 'dark'),
      },
      ...tasks
        .filter(({ id }) => id !== target?.id)
        .map((task) => ({
          id: task.id,
          section: 'Tasks',
          label: splitTitle(task.title).name,
          detail: `${task.unit} ${splitTitle(task.title).code}`,
          icon: statusIcon(task.status),
          run: () => openTask(task),
        })),
    ];
  };
  const items = search(menuItems(), query);
  const run = (item: MenuItem | undefined) => {
    if (!item) return;
    setMenu(undefined);
    item.run();
  };

  const pressInMenu: Press = (key) => {
    if (key === 'Escape' || key === 'Ctrl K') setMenu(undefined);
    else if (key === 'Enter') run(items[at]);
    else if (key === 'ArrowDown') setAt((at + 1) % Math.max(items.length, 1));
    else if (key === 'ArrowUp') setAt((at - 1 + items.length) % Math.max(items.length, 1));
    else if (key.length === 1) {
      setQuery((now) => now + key);
      setAt(0);
    } else return false;
    return true;
  };
  // One place for the longest code, so that the icons after them stand in line.
  const codeWidth = `${0.5625 * Math.max(0, ...listed.map(({ title }) => splitTitle(title).code.length))}rem`;
  const press: Press = (pressed) => {
    if (pressed === 'reset') {
      reset();
      return true;
    }
    if (menu) return pressInMenu(pressed);
    if (uploading) return uploadKeys.current!(pressed);
    // Caps Lock changes nothing: the keys are shown in capitals.
    const key = pressed.length === 1 ? pressed.toLowerCase() : pressed;
    if (key === 'Ctrl K') openMenu('commands');
    else if (key === 'ArrowDown' || key === 'j') step(1);
    else if (key === 'ArrowUp' || key === 'k') step(-1);
    else if (key === 'Enter' && !open && selected) openTask(selected);
    else if (key === 'Escape') {
      if (open) setOpenId(undefined);
      else if (isSearching || filter) {
        setSearching(false);
        changeFilter('');
      } else if (unit) show({ unit: undefined });
      else return false;
    } else if (key === '/') {
      setOpenId(undefined);
      setSearching(true);
    } else if (key === 's' && target) openMenu('status');
    else if (/^[1-4]$/u.test(key)) show({ view: VIEWS[Number(key) - 1]!.id });
    else {
      const action = actions.find((one) => one.key === key);
      if (!action) return false;
      action.run();
    }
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

  useEffect(() => reveal(list.current, selected && `task-${selected.id}`), [selected, open]);

  const wasDrawn = useRef(false);
  useEffect(() => {
    // Coming into view is no reason to take the arrow keys from the page.
    const isFirst = !wasDrawn.current;
    wasDrawn.current = true;
    if (isPlaying || isFirst) return;
    if (isSearching && !menu) field.current?.focus({ preventScroll: true });
    // What had the focus may be gone, and the keys would go with it.
    else if (document.activeElement === document.body) root.current!.focus({ preventScroll: true });
  }, [root, isPlaying, isSearching, menu, uploading, open]);

  useEffect(() => {
    if (!isPlaying || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let index = 0;
    const next = () => {
      const [key, wait] = SCRIPT[index % SCRIPT.length]!;
      latest.current(key);
      index += 1;
      timer = setTimeout(next, wait);
    };
    const sight = new IntersectionObserver(
      ([entry]) => {
        clearTimeout(timer);
        if (entry!.isIntersecting) timer = setTimeout(next, 1600);
      },
      { threshold: 0.3 },
    );
    latest.current('reset');
    sight.observe(root.current!);
    return () => {
      clearTimeout(timer);
      sight.disconnect();
    };
  }, [root, isPlaying]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.altKey || event.key === 'Tab' || event.nativeEvent.isComposing) return;
    let { key } = event;
    if (event.ctrlKey) {
      if (key.toLowerCase() !== 'k') return;
      key = 'Ctrl K';
      // The page has a search of its own on this key.
      event.stopPropagation();
    }
    // Held down, it would confirm what it has just opened.
    if (key === 'Enter' && event.repeat) {
      event.preventDefault();
      return;
    }
    // A field takes its text, and a focused button Enter and space.
    if (event.target instanceof HTMLInputElement && key.length === 1) return;
    if (event.target instanceof HTMLButtonElement && (key === 'Enter' || key === ' ')) return;
    onTakeOver();
    if (press(key)) event.preventDefault();
  };

  const close = () => setOpenId(undefined);
  const position = listed.findIndex(({ id }) => id === openId);
  return (
    <div
      ref={root}
      role="application"
      aria-label="The ontrack terminal app, with sample tasks"
      aria-activedescendant={!open && !menu && selected ? `task-${selected.id}` : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onFocus={onTakeOver}
      onPointerDown={onTakeOver}
      {...withStyle(stylex.props(styles.screen), { ...VARIABLES, colorScheme: ownScheme })}
    >
      <div inert={menu !== undefined || uploading !== undefined} {...stylex.props(styles.columns)}>
        <div {...stylex.props(styles.side)}>
          <p {...stylex.props(styles.brand)}>
            <Logo width={20} height={11.6} />
            Ontrack
          </p>
          <div role="group" aria-label="Views" {...stylex.props(styles.items)}>
            {VIEWS.map(({ id, label, has }) => (
              <SideItem
                key={id}
                icon={id}
                label={label}
                count={tasks.filter((task) => has(task) && (!unit || task.unit === unit)).length}
                isSelected={id === view}
                onPress={() => show({ view: id })}
              />
            ))}
          </div>
          <div role="group" aria-label="Units" {...stylex.props(styles.items, styles.units)}>
            <p aria-hidden="true" {...stylex.props(styles.heading)}>
              Units
            </p>
            {UNITS.map((name) => (
              <SideItem
                key={name}
                label={name}
                count={tasks.filter((task) => viewOf(view).has(task) && task.unit === name).length}
                isSelected={name === unit}
                onPress={() => show({ unit: name === unit ? undefined : name })}
              />
            ))}
          </div>
          <p {...stylex.props(styles.user)}>alice.zhang</p>
        </div>

        <div {...stylex.props(styles.panel)}>
          <div {...stylex.props(styles.top)}>
            {unit && (
              <span {...stylex.props(styles.crumb, open && styles.passed)}>
                {open ? <Back label={unit} onPress={close} /> : unit}
                <Arrow />
              </span>
            )}
            {open ? <Back label={viewOf(view).label} onPress={close} /> : <span>{viewOf(view).label}</span>}
            {open ? (
              <>
                <Arrow />
                <span {...stylex.props(styles.grow)}>{splitTitle(open.title).code}</span>
                {position >= 0 && (
                  <span {...stylex.props(styles.detail, styles.wide)}>
                    {position + 1} / {listed.length}
                  </span>
                )}
                <span {...stylex.props(styles.steps)}>
                  <button type="button" aria-label="Next task" onClick={() => step(1)} {...stylex.props(styles.tool)}>
                    <Icon name="down" />
                    <KeyCap>J</KeyCap>
                  </button>
                  <button
                    type="button"
                    aria-label="Previous task"
                    onClick={() => step(-1)}
                    {...stylex.props(styles.tool)}
                  >
                    <Icon name="up" />
                    <KeyCap>K</KeyCap>
                  </button>
                </span>
              </>
            ) : (
              <>
                {isSearching || filter ? (
                  <input
                    ref={field}
                    aria-label="Search tasks"
                    placeholder="Search tasks"
                    autoComplete="off"
                    spellCheck={false}
                    value={filter}
                    onChange={(event) => changeFilter(event.target.value)}
                    {...stylex.props(styles.field)}
                  />
                ) : (
                  <>
                    <span {...stylex.props(styles.grow)} />
                    <button
                      type="button"
                      aria-label="Search tasks"
                      onClick={() => setSearching(true)}
                      {...stylex.props(styles.tool)}
                    >
                      <Icon name="search" />
                      <KeyCap>/</KeyCap>
                    </button>
                  </>
                )}
              </>
            )}
            <button
              type="button"
              aria-label="Commands, Ctrl K"
              aria-keyshortcuts="Control+K"
              onClick={() => openMenu('commands')}
              {...stylex.props(styles.tool)}
            >
              <KeyCap>Ctrl K</KeyCap>
            </button>
          </div>

          {open ? (
            <TaskPage
              key={open.id}
              task={open}
              before={open.after.map(([id, status]) => [tasks.find((one) => one.id === id)!, status])}
              icon={statusIcon(open.status, colours.panel)}
              actions={actions}
              onStatus={() => openMenu('status')}
              onOpen={openTask}
            />
          ) : (
            <div ref={list} {...stylex.props(styles.list)}>
              {groups.map((group) => (
                <section key={group.label} aria-label={group.label} {...stylex.props(styles.group)}>
                  <p {...stylex.props(styles.groupHead)}>
                    {statusIcon(group.status, colours.hover)}
                    {group.label}
                    <span {...stylex.props(styles.quiet)}>{group.tasks.length}</span>
                  </p>
                  {group.tasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      icon={statusIcon(task.status, task === selected ? colours.selection : colours.panel)}
                      isSelected={task === selected}
                      codeWidth={codeWidth}
                      showUnit={!unit}
                      onHover={() => !isPlaying && select(task)}
                      onOpen={() => openTask(task)}
                    />
                  ))}
                </section>
              ))}
              {listed.length === 0 && (
                <p {...stylex.props(styles.none)}>{filter ? 'No tasks match' : 'No tasks'}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {menu && (
        <Menu
          key={menu}
          items={items}
          placeholder={menu === 'status' ? 'Change status' : 'Search or run a command'}
          query={query}
          at={at}
          isFocused={!isPlaying && matchMedia('(hover: hover)').matches}
          onQuery={(next) => {
            setQuery(next);
            setAt(0);
          }}
          onAt={(next) => !isPlaying && setAt(next)}
          onRun={run}
          onClose={() => setMenu(undefined)}
        />
      )}
      {uploading && (
        <Upload
          key={uploading.id}
          task={uploading}
          isFocused={matchMedia('(hover: hover)').matches}
          keys={uploadKeys}
          onUploaded={(status) => setStatus(uploading, status, { uploaded: TODAY })}
          onClose={() => setUploadId(undefined)}
        />
      )}
      <p role={isPlaying ? undefined : 'status'} {...stylex.props(styles.toast, !toast && styles.gone)}>
        {toast}
      </p>
    </div>
  );
}

const withStyle = <T extends { style?: object }>(props: T, style: CSSProperties) => ({
  ...props,
  style: { ...props.style, ...style },
});

const VARIABLES = {
  '--t-bg': colours.bg,
  '--t-panel': colours.panel,
  '--t-raised': colours.raised,
  '--t-border': colours.border,
  '--t-edge': colours.edge,
  '--t-fg': colours.fg,
  '--t-soft': colours.soft,
  '--t-muted': colours.muted,
  '--t-faint': colours.faint,
  '--t-selection': colours.selection,
  '--t-hover': colours.hover,
  '--t-accent': colours.accent,
  '--t-primary': colours.primary,
  '--t-on-primary': colours.onPrimary,
  '--t-shade': colours.shade,
  '--t-urgent': colours.urgent,
} as CSSProperties;

interface BackProps {
  label: string;
  onPress(): void;
}
const Back = ({ label, onPress }: BackProps) => (
  <button type="button" onClick={onPress} {...stylex.props(styles.back)}>
    {label}
  </button>
);
const Arrow = () => (
  <span aria-hidden="true" {...stylex.props(styles.faint)}>
    ›
  </span>
);

interface SideItemProps {
  icon?: IconName;
  label: string;
  count: number;
  isSelected: boolean;
  onPress(): void;
}
const SideItem = ({ icon, label, count, isSelected, onPress }: SideItemProps) => (
  <button
    type="button"
    aria-pressed={isSelected}
    onClick={onPress}
    {...stylex.props(styles.row, styles.sideItem, isSelected && styles.selected)}
  >
    {icon && (
      <span {...stylex.props(styles.sideIcon, isSelected && styles.lit)}>
        <Icon name={icon} />
      </span>
    )}
    <span {...stylex.props(styles.grow)}>{label}</span>
    {count > 0 && <span {...stylex.props(styles.count)}>{count}</span>}
  </button>
);

interface TaskRowProps {
  task: TuiTask;
  icon: ReactNode;
  isSelected: boolean;
  codeWidth: string;
  showUnit: boolean;
  onHover(): void;
  onOpen(): void;
}
/** Reached with the arrow keys, as in the terminal, so Tab goes past the whole list. */
const TaskRow = ({ task, icon, isSelected, codeWidth, showUnit, onHover, onOpen }: TaskRowProps) => {
  const { code, name } = splitTitle(task.title);
  return (
    <button
      type="button"
      id={`task-${task.id}`}
      tabIndex={-1}
      onClick={onOpen}
      onPointerMove={onHover}
      {...stylex.props(styles.row, isSelected && styles.selected)}
    >
      <span {...stylex.props(styles.code, styles.wide)} style={{ width: codeWidth }}>
        {code}
      </span>
      {icon}
      <span {...stylex.props(styles.grow, task.status === 'complete' && styles.muted)}>{name}</span>
      {showUnit && <span {...stylex.props(styles.detail, styles.wide)}>{task.unit}</span>}
      <span {...stylex.props(styles.detail, styles.due)} style={{ color: dueColor(task, colours) }}>
        {dueLabel(task)}
      </span>
    </button>
  );
};

interface TaskPageProps {
  task: DemoTask;
  before: [task: TuiTask, status: string][];
  icon: ReactNode;
  actions: Action[];
  onStatus(): void;
  onOpen(task: TuiTask): void;
}
const TaskPage = ({ task, before, icon, actions, onStatus, onOpen }: TaskPageProps) => {
  const due = dueLabel(task);
  return (
    <div {...stylex.props(styles.page)}>
      <div {...stylex.props(styles.text)}>
        <p {...stylex.props(styles.title)}>{splitTitle(task.title).name}</p>
        <p {...stylex.props(styles.description)}>{task.description}</p>
        {task.uploadRequirements.length > 0 && (
          <div {...stylex.props(styles.lines)}>
            <p {...stylex.props(styles.muted)}>Needs</p>
            {task.uploadRequirements.map(({ key, name }) => (
              <p key={key}>{name}</p>
            ))}
          </div>
        )}
        {before.length > 0 && (
          <div {...stylex.props(styles.lines)}>
            <p {...stylex.props(styles.muted)}>Do first</p>
            {before.map(([one, status]) => (
              <button
                key={one.id}
                type="button"
                onClick={() => onOpen(one)}
                {...stylex.props(styles.row, styles.before)}
              >
                <StatusIcon status={one.status} color={colours.status[one.status]} behind={colours.panel} />
                <span {...stylex.props(styles.cut)}>{splitTitle(one.title).name}</span>
                {!meets(one, status) && (
                  <span {...stylex.props(styles.quiet, styles.grow)}>
                    Must be {humanizeStatus(status).toLowerCase()}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <div {...stylex.props(styles.actions)}>
          {actions.map((action, index) => (
            <button
              key={action.key}
              type="button"
              onClick={action.run}
              {...stylex.props(styles.button, index === 0 && styles.primary)}
            >
              {action.label}
              <KeyCap on={index === 0 ? 'primary' : 'grey'}>{action.key.toUpperCase()}</KeyCap>
            </button>
          ))}
        </div>
      </div>
      <div {...stylex.props(styles.facts)}>
        <button type="button" onClick={onStatus} {...stylex.props(styles.row, styles.fact)}>
          <span {...stylex.props(styles.name)}>Status</span>
          {icon}
          {statusLabel(task)}
        </button>
        <p {...stylex.props(styles.row, styles.fact)}>
          <span {...stylex.props(styles.name)}>Due</span>
          {task.due}
          {due !== task.due && <span style={{ color: dueColor(task, colours) }}>{due}</span>}
        </p>
        <p {...stylex.props(styles.row, styles.fact)}>
          <span {...stylex.props(styles.name)}>Unit</span>
          {task.unit}
        </p>
        <p {...stylex.props(styles.row, styles.fact)}>
          <span {...stylex.props(styles.name)}>Files</span>
          {task.uploaded ? `Uploaded ${task.uploaded}` : 'None yet'}
        </p>
      </div>
    </div>
  );
};

/** Below these widths the terminal app drops its sidebar, and puts a task's facts above its text. */
const narrow = '@container (max-width: 51rem)';
const small = '@container (max-width: 32.5rem)';
const hover = '@media (hover: hover)';

const line = { boxShadow: '0 -1px var(--t-border)' };
const edge = stylex.keyframes({ from: line, to: line });

const styles = stylex.create({
  screen: {
    position: 'relative',
    containerType: 'inline-size',
    height: '33rem',
    borderRadius: '0.75rem',
    overflow: 'hidden',
    // As in a terminal, a double click opens and does not select.
    userSelect: 'none',
    color: 'var(--t-fg)',
    backgroundColor: 'var(--t-bg)',
    fontSize: '0.84375rem',
    fontWeight: 500,
    lineHeight: 1.35,
    letterSpacing: '-0.006em',
    outlineOffset: { default: 0, ':focus-visible': -2 },
    transitionProperty: 'background-color, color',
    transitionDuration: '200ms',
  },
  columns: { display: 'flex', height: '100%' },
  side: {
    display: { default: 'flex', [narrow]: 'none' },
    flexDirection: 'column',
    flex: 'none',
    width: '13.5rem',
    padding: '0.875rem 0.625rem 0.75rem',
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5625rem',
    height: '1.75rem',
    marginBottom: '0.875rem',
    paddingInlineStart: '0.5625rem',
    fontWeight: 600,
  },
  items: { display: 'grid', gap: 1 },
  units: { marginTop: '1.375rem' },
  heading: {
    display: 'flex',
    alignItems: 'center',
    height: '1.5rem',
    paddingInlineStart: '0.5625rem',
    fontSize: '0.75rem',
    color: 'var(--t-muted)',
  },
  user: { marginTop: 'auto', paddingInlineStart: '0.5625rem', fontSize: '0.78125rem', color: 'var(--t-muted)' },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minWidth: 0,
    marginBlock: 8,
    marginInlineEnd: 8,
    marginInlineStart: { default: 0, [narrow]: 8 },
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--t-border)',
    backgroundColor: 'var(--t-panel)',
    overflow: 'hidden',
  },
  top: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5625rem',
    flex: 'none',
    height: '2.875rem',
    paddingInlineStart: '1.25rem',
    paddingInlineEnd: '0.75rem',
    fontWeight: 570,
    borderBlockEndWidth: 1,
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'var(--t-border)',
  },
  back: { color: 'var(--t-muted)' },
  crumb: { display: 'flex', gap: '0.5625rem' },
  passed: { display: { default: 'flex', [small]: 'none' } },
  steps: { display: { default: 'flex', [small]: 'none' } },
  field: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    outline: 'none',
    userSelect: 'text',
    fontWeight: 500,
    // Below 16px, Safari on a phone zooms into a field.
    fontSize: { default: 'inherit', '@media (hover: none)': '1rem' },
    caretColor: 'var(--t-accent)',
    '::placeholder': { color: 'var(--t-muted)', opacity: 1 },
  },
  tool: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4375rem',
    flex: 'none',
    height: '1.75rem',
    paddingInline: '0.375rem',
    borderRadius: 6,
    color: 'var(--t-muted)',
    backgroundColor: { default: 'transparent', ':hover': { default: null, [hover]: 'var(--t-hover)' } },
  },
  list: {
    flex: 1,
    overflowY: 'auto',
    padding: '0.5rem 0.5rem 1.125rem',
    scrollbarWidth: 'none',
  },
  group: { marginBottom: '0.625rem' },
  groupHead: {
    // Stays in sight while its tasks go by.
    position: 'sticky',
    top: 0,
    display: 'flex',
    alignItems: 'center',
    gap: '0.625rem',
    height: '2.125rem',
    marginBottom: 2,
    paddingInline: '0.75rem',
    borderRadius: 6,
    fontSize: '0.8125rem',
    fontWeight: 570,
    backgroundColor: 'var(--t-hover)',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.625rem',
    width: '100%',
    height: '2.375rem',
    paddingInline: '0.75rem',
    borderRadius: 6,
    textAlign: 'start',
    whiteSpace: 'nowrap',
    fontWeight: 540,
    outlineOffset: { default: null, ':focus-visible': -2 },
    backgroundColor: { default: 'transparent', ':hover': { default: null, [hover]: 'var(--t-hover)' } },
  },
  selected: {
    color: 'var(--t-fg)',
    backgroundColor: { default: 'var(--t-selection)', ':hover': { default: null, [hover]: 'var(--t-selection)' } },
  },
  sideItem: { color: 'var(--t-soft)', height: '1.75rem', paddingInline: '0.5625rem', fontSize: '0.8125rem' },
  sideIcon: { color: 'var(--t-muted)' },
  lit: { color: 'var(--t-fg)' },
  cut: { flex: '0 1 auto', overflow: 'hidden', textOverflow: 'ellipsis' },
  grow: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  faint: { color: 'var(--t-faint)', fontWeight: 500 },
  quiet: { color: 'var(--t-muted)', fontWeight: 500 },
  muted: { color: 'var(--t-muted)' },
  count: { fontSize: '0.75rem', fontWeight: 500, color: 'var(--t-muted)', fontVariantNumeric: 'tabular-nums' },
  detail: { flex: 'none', fontSize: '0.78125rem', fontWeight: 500, color: 'var(--t-muted)', fontVariantNumeric: 'tabular-nums' },
  code: { flex: 'none', fontSize: '0.8125rem', fontWeight: 500, color: 'var(--t-muted)' },
  due: { width: { default: '6.25rem', [small]: 'auto' }, textAlign: 'end' },
  wide: { display: { default: 'inline', [small]: 'none' } },
  none: { display: 'grid', placeItems: 'center', height: '100%', fontSize: '0.875rem', color: 'var(--t-muted)' },
  page: {
    display: 'flex',
    flexDirection: { default: 'row', [narrow]: 'column' },
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    scrollbarWidth: 'none',
    gap: { default: 0, [narrow]: '1.125rem' },
    padding: { default: 0, [narrow]: '1.75rem 1.25rem 0' },
  },
  text: {
    display: { default: 'flex', [narrow]: 'contents' },
    flexDirection: 'column',
    gap: '1.125rem',
    flex: 1,
    minWidth: 0,
    padding: '2.125rem 2.8125rem 0',
  },
  title: { order: -2, fontSize: '1.4375rem', fontWeight: 620, lineHeight: 1.2, letterSpacing: '-0.02em' },
  description: { fontSize: '0.90625rem', lineHeight: 1.5, color: 'var(--t-soft)', maxWidth: '38rem' },
  lines: { display: 'grid', gap: '0.3125rem' },
  before: {
    height: '1.875rem',
    width: 'calc(100% + 1.125rem)',
    marginInline: '-0.5625rem',
    paddingInline: '0.5625rem',
  },
  actions: {
    // In sight however far the page has scrolled.
    position: 'sticky',
    bottom: 0,
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.5rem',
    paddingBlock: '0.75rem',
    backgroundColor: 'var(--t-panel)',
    // A line above them, but only where the page has something to scroll.
    animationName: edge,
    animationTimeline: 'scroll()',
  },
  button: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4375rem',
    height: '1.75rem',
    paddingInlineStart: '0.625rem',
    paddingInlineEnd: '0.375rem',
    borderRadius: 6,
    fontSize: '0.8125rem',
    fontWeight: 560,
    whiteSpace: 'nowrap',
    backgroundColor: 'var(--t-selection)',
    boxShadow: 'inset 0 0 0 1px var(--t-edge)',
  },
  primary: { color: 'var(--t-on-primary)', backgroundColor: 'var(--t-primary)', boxShadow: 'none' },
  facts: {
    display: 'grid',
    alignContent: 'start',
    gap: 2,
    flex: 'none',
    order: { default: 0, [narrow]: -1 },
    width: { default: '18.5rem', [narrow]: 'auto' },
    marginInline: { default: 0, [narrow]: '-0.5625rem' },
    padding: { default: '1.125rem 0.75rem 0 1.125rem', [narrow]: 0 },
    borderInlineStartWidth: { default: 1, [narrow]: 0 },
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: 'var(--t-border)',
  },
  fact: { height: '2rem', paddingInline: '0.5625rem', fontSize: '0.8125rem' },
  name: { width: '3.9375rem', flex: 'none', color: 'var(--t-muted)', fontWeight: 500 },
  toast: {
    position: 'absolute',
    insetInlineEnd: '1.25rem',
    bottom: '1.25rem',
    padding: '0.5625rem 0.875rem',
    borderRadius: 8,
    fontSize: '0.8125rem',
    backgroundColor: 'var(--t-raised)',
    boxShadow: 'inset 0 0 0 1px var(--t-edge)',
  },
  gone: { visibility: 'hidden' },
});

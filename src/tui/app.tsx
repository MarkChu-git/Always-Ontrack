/** The task screens: what is open, what the keys do there, and what to draw. */
import { basename } from 'node:path';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Box, useTerminalColors } from '@zenbu-labs/pixel/core';
import {
  Book,
  ChevronDown,
  ChevronUp,
  Download,
  FileCheck,
  FolderDown,
  LogOut,
  RefreshCw,
  Search,
  SunMoon,
  Upload,
  X,
} from 'lucide';
import type { StudentStatusTrigger } from '../lib/types';
import { DEFAULT_TUI_AUTH, type TuiAuthActions } from './auth';
import { bucketStatus, type LoadState } from './data';
import { useDeliberate } from './deliberate';
import { Icon, Spinner, StatusIcon } from './icons';
import { useInput } from './keys';
import { LoginWizard } from './login';
import { Menu, type MenuItem } from './menu';
import { useQuit, useScreen } from './root';
import { SIDEBAR_WIDTH, Sidebar, VIEW_ICON } from './sidebar';
import { useStore, type Notice, type Services, type Store } from './store';
import { SubmitWizard } from './submit-wizard';
import { TaskList } from './task-list';
import { TaskPage, type TaskAction } from './task-page';
import { TRIGGERS, humanizeStatus, type TuiTask } from './tasks';
import { darkTheme, isLight, lightTheme } from './theme';
import {
  Button,
  Dialog,
  KeyCap,
  Label,
  TextField,
  ThemeProvider,
  useSelection,
  useTheme,
} from './ui';
import {
  VIEWS,
  compare,
  groupTasks,
  matchesQuery,
  printable,
  sessionNotice,
  splitTitle,
  viewOf,
  type ViewId,
} from './view-model';

/**
 * What lies above the page. The status menu holds its task: a refresh may
 * reorder the list underneath.
 */
type Overlay =
  | { readonly kind: 'commands' | 'sign-out' }
  | { readonly kind: 'status'; readonly task: TuiTask }
  | null;

export type AppProps = Partial<Services> & { readonly auth?: TuiAuthActions };

export function App({ auth = DEFAULT_TUI_AUTH, ...services }: AppProps) {
  const { background } = useTerminalColors();
  /** Until the student picks a theme, it follows the terminal. */
  const [chosen, setChosen] = useState<'dark' | 'light' | null>(null);
  const light = chosen === null ? background !== null && isLight(background) : chosen === 'light';
  return (
    <ThemeProvider value={light ? lightTheme : darkTheme}>
      <Screens
        services={{ ...services, auth }}
        onTheme={() => setChosen(light ? 'dark' : 'light')}
      />
    </ThemeProvider>
  );
}

function Screens({ services, onTheme }: { services: Services; onTheme: () => void }) {
  const theme = useTheme();
  const store = useStore(services);
  const { state } = store;
  /** Held here, so that neither a refresh nor the end of the session takes it away. */
  const [uploading, setUploading] = useState<TuiTask | null>(null);
  return (
    <Box style={{ width: '100%', height: '100%', background: theme.bg }}>
      {state.kind === 'auth_required' ? (
        <LoginWizard
          run={(hooks, request) => {
            // A load still on its way must not take the screen from the student.
            store.signedOut();
            return services.auth.login(hooks, request);
          }}
          onDiagnostic={store.report}
          onSignedIn={() => store.refresh()}
          onRefresh={() => void store.refresh()}
        />
      ) : state.kind === 'ready' ? (
        <Workspace
          store={store}
          state={state}
          uploading={uploading !== null}
          onUpload={setUploading}
          onTheme={onTheme}
        />
      ) : (
        <Waiting
          problem={state.kind === 'error' ? state.message : null}
          retry={() => void store.refresh()}
          retrying={store.refreshing}
          signIn={store.signedOut}
        />
      )}
      {uploading ? (
        <SubmitWizard
          task={uploading}
          submit={store.submit}
          loadStatus={() => store.extras.submissionStatus(uploading)}
          onAuthRequired={() => {
            setUploading(null);
            store.expired();
          }}
          onClose={(uploaded) => {
            setUploading(null);
            if (uploaded) store.submitted(uploading);
          }}
        />
      ) : null}
      <Toasts store={store} />
    </Box>
  );
}

function Waiting({
  problem,
  retry,
  retrying,
  signIn,
}: {
  problem: string | null;
  retry: () => void;
  retrying: boolean;
  signIn: () => void;
}) {
  const theme = useTheme();
  const quit = useQuit();
  const { x, y } = useScreen();
  const deliberate = useDeliberate(problem === null || retrying);
  useInput('page', {
    onKey(key) {
      if (key.name === 'q') quit();
      if (problem === null || retrying) return;
      if (key.name === 'enter' || key.text.toLowerCase() === 'r') retry();
      else if (key.text.toLowerCase() === 's') signIn();
    },
  });
  return (
    <Box
      style={{
        flexGrow: 1,
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: y(18),
        padding: { left: x(36), right: x(36) },
      }}
    >
      {problem === null || retrying ? (
        <Box style={{ gap: x(10), alignItems: 'center' }}>
          <Spinner color={theme.muted} track={theme.border} />
          <Label color={theme.muted}>Loading tasks</Label>
        </Box>
      ) : (
        <>
          <Label size={15} wrap style={{ maxWidth: x(560) }}>
            {problem}
          </Label>
          <Box style={{ flexWrap: 'wrap', justifyContent: 'center', gap: x(8), flexShrink: 0 }}>
            <Button label="Sign in" hotkey="S" onPress={() => deliberate.confirm(signIn)} />
            <Button
              label="Try again"
              hotkey="R"
              kind="primary"
              onPress={() => deliberate.confirm(retry)}
            />
          </Box>
        </>
      )}
    </Box>
  );
}

function Workspace({
  store,
  state,
  uploading,
  onUpload,
  onTheme,
}: {
  store: Store;
  state: Extract<LoadState, { kind: 'ready' }>;
  uploading: boolean;
  onUpload: (task: TuiTask) => void;
  onTheme: () => void;
}) {
  const theme = useTheme();
  const quit = useQuit();
  const { x, y, s, width, height, cells } = useScreen();
  const { tasks } = state;
  const [view, setView] = useState<ViewId>('active');
  const [unit, setUnit] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const covered = overlay !== null || uploading;
  // Not while something is open above the page: a session found to be over
  // would take the student away from it.
  const { refreshIfOld } = store;
  useEffect(() => {
    if (!covered) refreshIfOld();
  }, [now, covered, refreshIfOld]);

  const units = useMemo(
    () => [...new Set(tasks.map((task) => task.unit))].toSorted(compare),
    [tasks],
  );
  const groups = useMemo(
    () =>
      groupTasks(
        tasks.filter(
          (task) =>
            viewOf(view).has(task) &&
            (unit === null || task.unit === unit) &&
            matchesQuery(task, query),
        ),
      ),
    [tasks, view, unit, query],
  );
  const listed = useMemo(() => groups.flatMap((group) => group.tasks), [groups]);
  const { at: place, select } = useSelection(listed);
  const selected = listed[place];
  const open = openId === null ? undefined : tasks.find((task) => task.id === openId);
  const target = open ?? selected;

  const show = (next: ViewId) => {
    setView(next);
    setOpenId(null);
    select();
  };
  const showUnit = (next: string | null) => {
    setUnit(next);
    setOpenId(null);
    select();
  };
  const search = (text: string) => {
    setQuery(text);
    select();
  };
  const step = (by: number) => {
    const at = target ? listed.indexOf(target) : -1;
    // An open task that has left the list still has its place in it.
    const from = at >= 0 ? at : place - (by > 0 ? 1 : 0);
    const next = listed[Math.min(Math.max(from + by, 0), listed.length - 1)];
    if (!next) return;
    select(next.id);
    if (open) setOpenId(next.id);
  };
  const cycleView = (by: 1 | -1) => {
    const at = VIEWS.findIndex(({ id }) => id === view);
    show(VIEWS[(at + by + VIEWS.length) % VIEWS.length]!.id);
  };
  const openTask = (task: TuiTask) => {
    select(task.id);
    setOpenId(task.id);
    setSearching(false);
  };

  const submission = target ? store.submissions[target.id] : undefined;
  const hasPdf =
    submission !== undefined && submission !== 'unreadable' && submission.pdfState === 'ready';
  const actions: (TaskAction & { icon: typeof Upload; glyph: string })[] = target
    ? [
        {
          key: 'u',
          label: 'Upload files',
          icon: Upload,
          glyph: '↑',
          run: () => onUpload(target),
        },
        {
          key: 'd',
          label: 'Task sheet',
          icon: Download,
          glyph: '↓',
          run: () => void store.download('taskPdf', target),
        },
        {
          key: 'r',
          label: 'Resources',
          icon: FolderDown,
          glyph: '↓',
          run: () => void store.download('resources', target),
        },
        ...(hasPdf
          ? [
              {
                key: 'p',
                label: 'My submission',
                icon: FileCheck,
                glyph: '↓',
                run: () => void store.download('submissionPdf', target),
              },
            ]
          : []),
      ]
    : [];

  useInput('page', {
    onKey(key) {
      if (key.ctrl) {
        if (key.name === 'k') setOverlay({ kind: 'commands' });
        else if (key.name === 'r') void store.refresh();
        return;
      }
      switch (key.name) {
        case 'up':
          step(-1);
          return;
        case 'down':
          step(1);
          return;
        case 'enter':
          if (!open && selected) openTask(selected);
          return;
        case 'escape':
          if (open) setOpenId(null);
          else if (searching || query !== '') {
            setSearching(false);
            search('');
          } else if (unit !== null) showUnit(null);
          return;
        case 'tab':
          cycleView(key.shift ? -1 : 1);
          return;
      }
      if (searching) return;
      // Caps Lock changes nothing: the keys are shown in capitals.
      const letter = key.text.toLowerCase();
      const numbered = VIEWS[Number(letter) - 1];
      if (letter === 'j') step(1);
      else if (letter === 'k') step(-1);
      else if (letter === '/') {
        setOpenId(null);
        setSearching(true);
      } else if (letter === 's' && target) setOverlay({ kind: 'status', task: target });
      else if (letter === 'q' && !open) quit();
      else if (numbered) show(numbered.id);
      else actions.find((action) => action.key === letter)?.run();
    },
  });

  const statusItem = (task: TuiTask, trigger: StudentStatusTrigger): MenuItem => {
    const bucket = bucketStatus(trigger);
    return {
      id: trigger,
      label: humanizeStatus(trigger),
      icon: <StatusIcon status={bucket} color={theme.status[bucket]} behind={theme.raised} />,
      current: trigger === task.statusRaw,
      run: () => void store.changeStatus(task, trigger),
    };
  };
  const icon = (node: typeof Upload, glyph: string): ReactNode => (
    <Icon node={node} glyph={glyph} color={theme.muted} />
  );
  const commands = (): MenuItem[] => [
    ...(target
      ? [
          ...actions.map((action) => ({
            id: action.key,
            section: splitTitle(target.title).name,
            label: action.label,
            icon: icon(action.icon, action.glyph),
            hotkey: action.key.toUpperCase(),
            run: action.run,
          })),
          {
            id: 'status',
            section: splitTitle(target.title).name,
            label: 'Change status',
            icon: (
              <StatusIcon
                status={target.status}
                color={theme.status[target.status]}
                behind={theme.raised}
              />
            ),
            hotkey: 'S',
            run: () => setOverlay({ kind: 'status', task: target }),
          },
        ]
      : []),
    ...VIEWS.map(({ id, label }, index) => ({
      id: `view:${id}`,
      section: 'Views',
      label,
      icon: icon(VIEW_ICON[id].node, VIEW_ICON[id].glyph),
      hotkey: String(index + 1),
      current: id === view,
      run: () => show(id),
    })),
    ...(units.length > 1
      ? [null, ...units].map((name) => ({
          id: `unit:${name ?? ''}`,
          section: 'Units',
          label: name ?? 'All units',
          icon: icon(Book, '▪'),
          current: name === unit,
          run: () => showUnit(name),
        }))
      : []),
    {
      id: 'refresh',
      section: 'Ontrack',
      label: 'Refresh',
      icon: icon(RefreshCw, '↻'),
      hotkey: 'Ctrl R',
      run: () => void store.refresh(),
    },
    {
      id: 'theme',
      section: 'Ontrack',
      label: theme.name === 'dark' ? 'Light theme' : 'Dark theme',
      icon: icon(SunMoon, '◐'),
      run: onTheme,
    },
    {
      id: 'sign-out',
      section: 'Ontrack',
      label: 'Sign out',
      icon: icon(LogOut, '→'),
      run: () => setOverlay({ kind: 'sign-out' }),
    },
    {
      id: 'quit',
      section: 'Ontrack',
      label: 'Quit',
      icon: icon(X, '×'),
      hotkey: 'Q',
      run: quit,
    },
    ...tasks
      .filter((task) => task.id !== target?.id)
      .map((task) => ({
        id: task.id,
        section: 'Tasks',
        label: splitTitle(task.title).name,
        detail: `${task.unit} ${splitTitle(task.title).code}`.trim(),
        icon: (
          <StatusIcon
            status={task.status}
            color={theme.status[task.status]}
            behind={theme.raised}
          />
        ),
        run: () => openTask(task),
      })),
  ];

  const close = () => setOverlay(null);
  /** The task as it is now: a refresh may have changed it since the menu opened. */
  const newest = (task: TuiTask) => tasks.find((one) => one.id === task.id) ?? task;
  const at = open ? listed.indexOf(open) : -1;
  const roomy = width >= x(820);
  const narrow = width < x(420);
  const notice = sessionNotice(state.signInDueAt, now);
  return (
    <>
      {roomy ? (
        <Sidebar
          tasks={tasks}
          units={units}
          view={view}
          unit={unit}
          username={state.identity.username ?? ''}
          notice={notice}
          onView={show}
          onUnit={showUnit}
        />
      ) : null}
      <Box
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: 0,
          flexDirection: 'column',
          margin: { top: y(8), bottom: y(8), right: x(8), left: x(roomy ? 0 : 8) },
          background: theme.panel,
          cornerRadius: s(10),
          // The background sets the page apart where a border would cost whole lines.
          ...(cells ? {} : { border: { width: 1, color: theme.border } }),
          overflow: 'hidden',
        }}
      >
        <Box
          style={{
            height: height < y(420) ? y(36) : y(46),
            flexShrink: 0,
            alignItems: 'center',
            gap: x(9),
            padding: { left: x(20), right: x(12) },
            border: { bottom: [1, theme.border] },
          }}
        >
          {unit === null || (open && narrow) ? null : (
            <>
              <Crumb label={unit} onPress={open ? () => setOpenId(null) : undefined} />
              <Label color={theme.faint}>›</Label>
            </>
          )}
          <Crumb label={viewOf(view).label} onPress={open ? () => setOpenId(null) : undefined} />
          {open ? (
            <>
              <Label color={theme.faint}>›</Label>
              <Label weight={570} grow>
                {splitTitle(open.title).code || splitTitle(open.title).name}
              </Label>
              {at >= 0 && !narrow ? (
                <Label size={12.5} color={theme.muted}>{`${at + 1} / ${listed.length}`}</Label>
              ) : null}
              {narrow ? null : (
                <Box style={{ flexShrink: 0 }}>
                  <HeaderButton onPress={() => step(1)}>
                    <Icon node={ChevronDown} glyph="↓" color={theme.muted} />
                    <KeyCap>J</KeyCap>
                  </HeaderButton>
                  <HeaderButton onPress={() => step(-1)}>
                    <Icon node={ChevronUp} glyph="↑" color={theme.muted} />
                    <KeyCap>K</KeyCap>
                  </HeaderButton>
                </Box>
              )}
            </>
          ) : searching || query !== '' ? (
            <Box
              onClick={() => setSearching(true)}
              style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, padding: { left: x(9) } }}
            >
              <TextField
                value={query}
                focused={searching && !covered}
                placeholder="Search tasks"
                onChange={search}
              />
            </Box>
          ) : (
            <Box style={{ flexGrow: 1 }} />
          )}
          {notice && !roomy && !narrow && !open ? (
            <Label size={12.5} color={theme.soon}>
              {notice}
            </Label>
          ) : null}
          {store.refreshing ? <Spinner color={theme.muted} track={theme.border} size={14} /> : null}
          {open || searching || query !== '' ? null : (
            <HeaderButton onPress={() => setSearching(true)}>
              <Icon node={Search} glyph="⌕" color={theme.muted} />
              <KeyCap>/</KeyCap>
            </HeaderButton>
          )}
          <HeaderButton onPress={() => setOverlay({ kind: 'commands' })}>
            <KeyCap>Ctrl K</KeyCap>
          </HeaderButton>
        </Box>
        {open ? (
          <TaskPage
            key={open.id}
            task={open}
            tasks={tasks}
            submission={store.submissions[open.id]}
            prerequisites={store.prerequisites[open.id] ?? []}
            actions={actions}
            onStatus={() => setOverlay({ kind: 'status', task: open })}
            onOpen={openTask}
            readDetails={store.readDetails}
            watchPdf={store.watchPdf}
          />
        ) : listed.length > 0 ? (
          <TaskList
            groups={groups}
            query={query}
            selected={selected?.id}
            width={width - x(roomy ? SIDEBAR_WIDTH : 0)}
            showUnit={units.length > 1 && unit === null}
            onSelect={(task) => select(task.id)}
            onOpen={openTask}
          />
        ) : (
          <Box style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Label size={14} color={theme.muted}>
              {query === '' ? 'No tasks' : 'No tasks match'}
            </Label>
          </Box>
        )}
      </Box>
      {overlay?.kind === 'commands' ? (
        <Menu items={commands()} placeholder="Search or run a command" onClose={close} />
      ) : null}
      {overlay?.kind === 'status' ? (
        <Menu
          items={TRIGGERS.map((trigger) => statusItem(newest(overlay.task), trigger))}
          placeholder="Change status"
          initial={
            TRIGGERS.find((trigger) => trigger === overlay.task.statusRaw) ?? 'working_on_it'
          }
          onClose={close}
        />
      ) : null}
      {overlay?.kind === 'sign-out' ? (
        <Confirm
          question="Sign out of Ontrack?"
          answer="Sign out"
          onClose={close}
          onConfirm={() => void store.signOut()}
        />
      ) : null}
    </>
  );
}

/** A step on the way here. The last one is where the student is, and does nothing. */
function Crumb({ label, onPress }: { label: string; onPress?: () => void }) {
  const theme = useTheme();
  return (
    <Box onClick={onPress} style={{ flexShrink: 1, pointerShape: onPress ? 'pointer' : 'default' }}>
      <Label
        weight={570}
        color={onPress ? theme.muted : theme.fg}
        style={{ flexShrink: 1, ellipsis: true }}
      >
        {label}
      </Label>
    </Box>
  );
}

function HeaderButton({ children, onPress }: { children: ReactNode; onPress: () => void }) {
  const theme = useTheme();
  const { s, x, line } = useScreen();
  return (
    <Box
      onClick={onPress}
      style={{
        height: line(28),
        flexShrink: 0,
        gap: x(7),
        alignItems: 'center',
        padding: { left: x(6), right: x(6) },
        cornerRadius: s(6),
        hoverBackground: theme.hover,
        pointerShape: 'pointer',
      }}
    >
      {children}
    </Box>
  );
}

function Confirm({
  question,
  answer,
  onConfirm,
  onClose,
}: {
  question: string;
  answer: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { x, y } = useScreen();
  const { confirm } = useDeliberate(null);
  const agree = () =>
    confirm(() => {
      onClose();
      onConfirm();
    });
  useInput('dialog', {
    onKey(key) {
      if (key.name === 'escape') onClose();
      else if (key.name === 'enter') agree();
    },
  });
  return (
    <Dialog width={380} onClose={onClose}>
      <Box
        style={{
          flexDirection: 'column',
          gap: y(20),
          padding: { left: x(20), right: x(20), top: y(20), bottom: y(18) },
        }}
      >
        <Label size={15} weight={600}>
          {question}
        </Label>
        <Box style={{ gap: x(8), justifyContent: 'end' }}>
          <Button label="Cancel" hotkey="Esc" kind="quiet" onPress={onClose} />
          <Button label={answer} hotkey="↵" kind="primary" onPress={agree} />
        </Box>
      </Box>
    </Dialog>
  );
}

function Toasts({ store: { notice, warning } }: { store: Store }) {
  const { x, y, width } = useScreen();
  return (
    <Box
      style={{
        position: 'absolute',
        // In a narrow pane, above the buttons of an open task.
        inset: { right: x(20), bottom: y(width < x(860) ? 64 : 20) },
        zIndex: 20,
        flexDirection: 'column',
        alignItems: 'end',
        gap: y(8),
      }}
    >
      {warning ? <Toast text={warning} kind="problem" /> : null}
      {notice ? <Toast {...notice} /> : null}
    </Box>
  );
}

function Toast({ text, path, kind }: Notice) {
  const theme = useTheme();
  const { s, x, y, cells, width } = useScreen();
  return (
    <Box
      style={{
        maxWidth: Math.min(width - 2 * x(20), x(640)),
        alignItems: 'center',
        gap: x(9),
        padding: { left: x(14), right: x(14), top: y(9), bottom: y(9) },
        cornerRadius: s(8),
        // Without a border, only the colour sets it apart from a white page.
        background: cells ? theme.selection : theme.raised,
        ...(cells ? {} : { border: { width: 1, color: theme.edge } }),
      }}
    >
      {kind === 'busy' ? <Spinner color={theme.muted} track={theme.edge} /> : null}
      {path === undefined ? (
        <Label size={13} color={kind === 'problem' ? theme.urgent : theme.fg} wrap>
          {text}
        </Label>
      ) : (
        <Saved text={text} path={printable(path)} />
      )}
    </Box>
  );
}

/** The folder gives way when there is no room, so that the name of the file always shows. */
function Saved({ text, path }: { text: string; path: string }) {
  const start = text.length + 1;
  const end = start + Buffer.byteLength(path.slice(0, path.length - basename(path).length));
  return (
    <Label size={13} style={{ flexShrink: 1, ellipsis: { range: [start, end], at: 'start' } }}>
      {`${text} ${path}`}
    </Label>
  );
}

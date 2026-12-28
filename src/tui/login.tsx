/** Signing in: choose how, answer what Monash asks, and hand back the username. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Box, Text, type NodeHandle } from '@zenbu-labs/pixel/core';
import { AppWindow, Check, Copy, KeyRound, Link, type IconNode } from 'lucide';
import type { AuthDiagnosticSink } from '../lib/auth-diagnostic';
import type { SsoFallbackReason, SsoStep } from '../lib/auto-login';
import { LOGIN_METHOD_NUMBER, availableLoginMethods, type LoginMethod } from '../lib/login-method';
import {
  isLoginFailure,
  type LoginFailure,
  type LoginRequest,
  type LoginRunner,
  type MfaMethodOption,
  type PairingSessionInfo,
} from './auth';
import { useDeliberate } from './deliberate';
import { Icon, Spinner } from './icons';
import { useInput } from './keys';
import { useCopy, useQuit, useScreen } from './root';
import { Mark } from './sidebar';
import { Button, KeyCap, Label, SelectedMark, TextField, useTheme } from './ui';

interface Running {
  readonly kind: 'running';
  readonly method: LoginMethod;
  readonly step: SsoStep;
  readonly pairing: PairingSessionInfo | null;
  /** The numbers to look for in Okta Verify. */
  readonly numbers: readonly string[];
}

type Stage =
  | { readonly kind: 'choose'; readonly selected: LoginMethod }
  | { readonly kind: 'credentials'; readonly field: 'username' | 'password' }
  | Running
  | {
      readonly kind: 'mfa_select';
      readonly options: readonly MfaMethodOption[];
      readonly selected: number;
      readonly answer: (id: number) => void;
    }
  | {
      readonly kind: 'mfa_code';
      readonly label: string;
      readonly answer: (code: string) => void;
    }
  | { readonly kind: 'failed'; readonly method: LoginMethod; readonly failure: LoginFailure };

const METHOD: Record<LoginMethod, { label: string; icon: IconNode; glyph: string }> = {
  browser: { label: 'Continue in a browser', icon: AppWindow, glyph: '□' },
  pair: { label: 'Continue with a pairing link', icon: Link, glyph: '∞' },
  terminal: { label: 'Continue with a password', icon: KeyRound, glyph: '*' },
};

const PROBLEM: Record<SsoFallbackReason, string> = {
  captcha: 'Monash asked for a captcha',
  unsupported_mfa: 'This security method is not supported',
  selector_missing: 'The Monash sign-in page has changed',
  timeout: 'Sign-in timed out',
  browser_unavailable: 'The browser did not start',
  automation_error: 'Sign-in failed',
};

/** The heading says it all for the others. */
const EXPLAINED: readonly SsoFallbackReason[] = ['browser_unavailable', 'automation_error'];

const COLUMN = 340;
const MAX_DOTS = 32;

function progress({ method, step, pairing, numbers }: Running): string {
  if (step === 'completed') return 'Loading tasks';
  if (method === 'browser') return 'Waiting for the browser';
  if (method === 'pair') return pairing ? 'Open this link on any device' : 'Creating a link';
  if (step === 'mfa_code') return 'Checking the code';
  if (step !== 'mfa_wait') return 'Signing in';
  return numbers.length > 0
    ? 'Tap this number in Okta Verify'
    : 'Approve the request in Okta Verify';
}

/** A browser error can quote what was typed into the page. */
function withoutPassword(text: string, request: LoginRequest): string {
  if (request.method !== 'terminal') return text;
  const quoted = JSON.stringify(request.password).slice(1, -1);
  return text.replaceAll(quoted, '•••').replaceAll(request.password, '•••');
}

export function LoginWizard({
  run,
  pairingAvailable,
  onDiagnostic,
  onSignedIn,
  onRefresh,
}: {
  run: LoginRunner;
  pairingAvailable: boolean;
  onDiagnostic: AuthDiagnosticSink;
  /** A promise settles once the tasks were loaded, which takes this screen away. */
  onSignedIn: (username: string) => void | Promise<void>;
  /** Look for a session again: one from another terminal, or one a network error hid. */
  onRefresh: () => void;
}) {
  const theme = useTheme();
  const quit = useQuit();
  const { x, y } = useScreen();
  const methods = availableLoginMethods(pairingAvailable).map(({ id }) => id);
  const [stage, setStage] = useState<Stage>({ kind: 'choose', selected: methods[0]! });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const details = useRef<NodeHandle>(null);
  const deliberate = useDeliberate(stage.kind);

  /** The attempt under way. Aborting ends it, and nothing it still says reaches the screen. */
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);

  const start = async (request: LoginRequest) => {
    if (attempt.current) return;
    const mine = new AbortController();
    const { signal } = mine;
    attempt.current = mine;
    const { method } = request;
    const show = (change: Partial<Running>) =>
      setStage((now) => ({
        ...(now.kind === 'running'
          ? now
          : { kind: 'running', method, step: 'username', pairing: null, numbers: [] }),
        ...change,
      }));
    /** Put a question on screen. Its answer is null when the attempt is cancelled. */
    const ask = <T,>(question: (answer: (value: T) => void) => Stage) =>
      new Promise<T | null>((resolve) => {
        if (signal.aborted) return resolve(null);
        signal.addEventListener('abort', () => resolve(null), { once: true });
        setStage(question(resolve));
      });

    setPassword('');
    show({});
    try {
      const name = await run(
        {
          signal,
          onPairingSession: (pairing) => {
            if (!signal.aborted) show({ pairing });
          },
          onDiagnostic: (diagnostic) => {
            if (!signal.aborted) onDiagnostic(diagnostic);
          },
          onStep: (step) => {
            if (!signal.aborted) show({ step });
          },
          onMfaNumberChallenge: (numbers) => {
            if (!signal.aborted) show({ numbers });
          },
          chooseMfaMethod: (options) =>
            ask<number>((answer) => ({
              kind: 'mfa_select',
              options,
              selected: Math.max(
                0,
                options.findIndex((option) => option.recommended),
              ),
              answer: (id) => {
                show({ step: 'mfa_select' });
                answer(id);
              },
            })),
          requestMfaCode: (label) => {
            setCode('');
            return ask<string>((answer) => ({
              kind: 'mfa_code',
              label,
              answer: (value) => {
                show({ step: 'mfa_code' });
                answer(value);
              },
            }));
          },
        },
        request,
      );
      if (signal.aborted) return;
      show({ step: 'completed' });
      const loading = onSignedIn(name);
      if (!loading) return;
      await loading;
      throw new Error('OnTrack did not accept the new session.');
    } catch (error) {
      if (signal.aborted) return;
      const failure: LoginFailure = isLoginFailure(error)
        ? error
        : {
            reason: 'automation_error',
            message: error instanceof Error ? error.message : String(error),
          };
      cancel();
      setStage({
        kind: 'failed',
        method,
        failure: { ...failure, message: withoutPassword(failure.message, request) },
      });
    }
  };

  const cancel = () => {
    attempt.current?.abort();
    attempt.current = null;
  };
  const choose = (method: LoginMethod) => {
    if (method === 'terminal') setStage({ kind: 'credentials', field: 'username' });
    else void start({ method });
  };
  const submit = () => {
    const name = username.trim();
    if (name === '') setStage({ kind: 'credentials', field: 'username' });
    else if (password === '') setStage({ kind: 'credentials', field: 'password' });
    else void start({ method: 'terminal', username: name, password });
  };
  const retry = (method: LoginMethod) => {
    if (method === 'terminal') setStage({ kind: 'credentials', field: 'password' });
    else choose(method);
  };
  const back = () => {
    cancel();
    setPassword('');
    if (stage.kind === 'mfa_select' || stage.kind === 'mfa_code') retry('terminal');
    else if (stage.kind === 'running' && stage.method === 'terminal') retry('terminal');
    else if (stage.kind === 'running' || stage.kind === 'failed') {
      setStage({ kind: 'choose', selected: stage.method });
    } else if (stage.kind === 'credentials') setStage({ kind: 'choose', selected: 'terminal' });
    else onRefresh();
  };
  /** A second click on what started this lands where Back or Cancel now is. */
  const leave = () => deliberate.confirm(back);
  const sendCode = () => {
    if (stage.kind === 'mfa_code' && code.trim() !== '') stage.answer(code.trim());
  };

  useInput('page', {
    onKey(key) {
      // A focused field passes this on instead of leaving it to the app.
      if (key.ctrl && key.name === 'c') return quit();
      if (key.name === 'escape') return back();
      const by = key.name === 'up' || (key.name === 'tab' && key.shift) ? -1 : 1;
      const moves = key.name === 'up' || key.name === 'down' || key.name === 'tab';
      const enter = key.name === 'enter';
      // Caps Lock changes nothing: the keys are shown in capitals.
      const letter = key.text.toLowerCase();
      if (!enter) deliberate.seen();
      switch (stage.kind) {
        case 'choose': {
          const numbered = methods.find((id) => LOGIN_METHOD_NUMBER[id] === key.text);
          if (letter === 'q') quit();
          else if (key.ctrl && key.name === 'r') onRefresh();
          else if (enter) choose(stage.selected);
          else if (numbered) choose(numbered);
          else if (moves) {
            const next = methods.indexOf(stage.selected) + by + methods.length;
            setStage({ kind: 'choose', selected: methods[next % methods.length]! });
          }
          return;
        }
        case 'credentials':
          if (moves) {
            const field = stage.field === 'username' ? 'password' : 'username';
            setStage({ kind: 'credentials', field });
          } else if (enter) {
            if (stage.field === 'password') submit();
            else if (username.trim() !== '') setStage({ kind: 'credentials', field: 'password' });
          } else if (stage.field === 'password') {
            if (key.name === 'backspace') setPassword((now) => [...now].slice(0, -1).join(''));
            else setPassword((now) => now + key.text);
          }
          return;
        case 'mfa_select': {
          const { options, selected, answer } = stage;
          const option = enter
            ? options[selected]
            : options.find(({ id }) => String(id) === key.text);
          if (option) deliberate.confirm(() => answer(option.id));
          else if (moves && options.length > 0) {
            setStage({ ...stage, selected: (selected + by + options.length) % options.length });
          }
          return;
        }
        case 'mfa_code':
          if (enter) sendCode();
          return;
        case 'failed':
          if (enter || letter === 'r') deliberate.confirm(() => retry(stage.method));
          else if (moves) details.current?.scrollBy(by * y(54));
          return;
        case 'running':
          return;
      }
    },
    onPaste(text) {
      if (stage.kind === 'mfa_code') setCode((now) => now + text);
      else if (stage.kind === 'credentials') {
        (stage.field === 'username' ? setUsername : setPassword)((now) => now + text);
      }
    },
  });

  switch (stage.kind) {
    case 'choose':
      return (
        <Page title="Sign in to Ontrack">
          {methods.map((id) => (
            <Choice
              key={id}
              icon={METHOD[id].icon}
              glyph={METHOD[id].glyph}
              label={METHOD[id].label}
              hotkey={LOGIN_METHOD_NUMBER[id]}
              selected={id === stage.selected}
              onHover={() => setStage({ kind: 'choose', selected: id })}
              onPress={() => deliberate.confirm(() => choose(id))}
            />
          ))}
        </Page>
      );
    case 'credentials':
      return (
        <Page title="Sign in to Ontrack" leave="Back" onLeave={leave}>
          <Field
            focused={stage.field === 'username'}
            onFocus={() => setStage({ kind: 'credentials', field: 'username' })}
          >
            <TextField
              focused={stage.field === 'username'}
              value={username}
              placeholder="Monash username"
              onChange={setUsername}
            />
          </Field>
          <Field
            focused={stage.field === 'password'}
            onFocus={() => setStage({ kind: 'credentials', field: 'password' })}
          >
            <Secret value={password} placeholder="Password" focused={stage.field === 'password'} />
          </Field>
          <Choice selected label="Sign in" hotkey="↵" onPress={submit} />
        </Page>
      );
    case 'running':
      return (
        <Page busy title={progress(stage)} leave="Cancel" onLeave={leave}>
          {stage.pairing && stage.step !== 'completed' ? <Pairing {...stage.pairing} /> : null}
          {stage.step === 'mfa_wait' && stage.numbers.length > 0 ? (
            <Label size={44} weight={600} style={{ margin: { bottom: y(8) } }}>
              {stage.numbers.join('  ')}
            </Label>
          ) : null}
        </Page>
      );
    case 'mfa_select':
      return (
        <Page title="Verify it’s you" leave="Cancel" onLeave={leave}>
          {stage.options.map((option, index) => (
            <Choice
              key={option.id}
              label={option.label}
              hotkey={String(option.id)}
              selected={index === stage.selected}
              onHover={() => setStage({ ...stage, selected: index })}
              onPress={() => deliberate.confirm(() => stage.answer(option.id))}
            />
          ))}
        </Page>
      );
    case 'mfa_code':
      return (
        <Page title={stage.label} leave="Cancel" onLeave={leave}>
          <Field focused>
            <TextField focused value={code} placeholder="Code" onChange={setCode} />
          </Field>
          <Choice selected label="Continue" hotkey="↵" onPress={sendCode} />
        </Page>
      );
    case 'failed':
      return (
        <Page title={PROBLEM[stage.failure.reason]} leave="Back" onLeave={leave}>
          {EXPLAINED.includes(stage.failure.reason) ? (
            <Box
              ref={details}
              style={{
                width: '100%',
                maxHeight: y(180),
                flexShrink: 1,
                overflow: 'scroll',
                margin: { bottom: y(10) },
                padding: { left: x(4), right: x(4) },
              }}
            >
              <Label color={theme.muted} wrap>
                {stage.failure.message}
              </Label>
            </Box>
          ) : null}
          <Choice
            selected
            label="Try again"
            hotkey="R"
            onPress={() => deliberate.confirm(() => retry(stage.method))}
          />
        </Page>
      );
  }
}

function Page({
  title,
  busy = false,
  children,
  leave,
  onLeave,
}: {
  title: string;
  busy?: boolean;
  children: ReactNode;
  leave?: string;
  onLeave?: () => void;
}) {
  const theme = useTheme();
  const { x, y, width } = useScreen();
  return (
    <Box
      style={{
        width: '100%',
        height: '100%',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: { top: y(18), bottom: y(18) },
      }}
    >
      <Box
        style={{
          width: Math.min(x(COLUMN), width - 2 * x(18)),
          maxHeight: '100%',
          flexDirection: 'column',
          alignItems: 'center',
          gap: y(10),
        }}
      >
        <Mark size={44} />
        <Box
          style={{
            alignItems: 'center',
            gap: x(10),
            flexShrink: 0,
            margin: { top: y(12), bottom: y(18) },
          }}
        >
          {busy ? <Spinner color={theme.muted} track={theme.edge} size={16} /> : null}
          <Label size={18} weight={600} wrap>
            {title}
          </Label>
        </Box>
        {children}
        {leave && onLeave ? (
          <Button label={leave} hotkey="Esc" kind="quiet" onPress={onLeave} />
        ) : null}
      </Box>
    </Box>
  );
}

/** One full-width button. The selected one is filled: it is what Enter does. */
function Choice({
  label,
  hotkey,
  icon,
  glyph = '',
  selected,
  onHover,
  onPress,
}: {
  label: string;
  hotkey: string;
  icon?: IconNode;
  glyph?: string;
  selected: boolean;
  onHover?: () => void;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { s, x, line, cells } = useScreen();
  const color = selected ? theme.onPrimary : theme.fg;
  return (
    <Box
      onMouseEnter={onHover}
      onClick={onPress}
      style={{
        width: '100%',
        height: line(44),
        flexShrink: 0,
        alignItems: 'center',
        gap: x(10),
        padding: { left: x(16), right: x(14) },
        cornerRadius: s(8),
        pointerShape: 'pointer',
        background: selected ? theme.primary : theme.raised,
        ...(cells ? {} : { border: { width: 1, color: selected ? theme.primary : theme.edge } }),
      }}
    >
      {selected ? <SelectedMark color={color} /> : null}
      {icon ? <Icon node={icon} glyph={glyph} color={color} size={16} /> : null}
      <Label size={14} weight={560} color={color} grow>
        {label}
      </Label>
      <KeyCap onPrimary={selected}>{hotkey}</KeyCap>
    </Box>
  );
}

function Field({
  focused,
  onFocus,
  children,
}: {
  focused: boolean;
  onFocus?: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const { s, x, line, cells } = useScreen();
  return (
    <Box
      onMouseDown={onFocus}
      style={{
        width: '100%',
        height: line(44),
        flexShrink: 0,
        alignItems: 'center',
        padding: { left: x(16), right: x(14) },
        cornerRadius: s(8),
        background: cells ? theme.selection : theme.panel,
        pointerShape: 'text',
        ...(cells ? {} : { border: { width: 1, color: focused ? theme.accent : theme.edge } }),
      }}
    >
      {children}
    </Box>
  );
}

/** A password as dots. Pixel's own field would show it, so the page takes the keys. */
function Secret({
  value,
  placeholder,
  focused,
}: {
  value: string;
  placeholder: string;
  focused: boolean;
}) {
  const theme = useTheme();
  const { s, cells, cell } = useScreen();
  return (
    <Box style={{ alignItems: 'center' }}>
      {value === '' ? null : (
        <Label size={14}>{'•'.repeat(Math.min([...value].length, MAX_DOTS))}</Label>
      )}
      {focused ? (
        <Box
          style={{
            width: cells ? cell.width : s(1.5),
            height: cells ? cell.height : s(17),
            background: theme.accent,
          }}
        />
      ) : null}
      {value === '' ? <Label color={theme.muted}>{placeholder}</Label> : null}
    </Box>
  );
}

const COPIED_MS = 2000;

/** The link and the code, each copied by its key or a click. */
function Pairing({ pairingUrl, displayCode }: PairingSessionInfo) {
  const toClipboard = useCopy();
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = (text: string) => {
    toClipboard(text);
    setCopied(text);
  };
  useInput('page', {
    onKey(key) {
      const letter = key.text.toLowerCase();
      if (letter === 'l' || key.name === 'enter') copy(pairingUrl);
      else if (letter === 'c') copy(displayCode);
    },
  });
  return (
    <>
      <Copyable
        text={pairingUrl}
        hotkey="L"
        size={12.5}
        copied={copied === pairingUrl}
        onCopy={() => copy(pairingUrl)}
      />
      <Copyable
        text={displayCode}
        hotkey="C"
        size={20}
        copied={copied === displayCode}
        onCopy={() => copy(displayCode)}
      />
    </>
  );
}

function Copyable({
  text,
  hotkey,
  size,
  copied,
  onCopy,
}: {
  text: string;
  hotkey: string;
  size: number;
  copied: boolean;
  onCopy: () => void;
}) {
  const theme = useTheme();
  const { s, x, y, cells } = useScreen();
  return (
    <Box
      onClick={onCopy}
      style={{
        width: '100%',
        flexShrink: 0,
        alignItems: 'center',
        gap: x(12),
        padding: { left: x(16), right: x(14), top: y(12), bottom: y(12) },
        cornerRadius: s(8),
        background: theme.raised,
        hoverBackground: theme.selection,
        pointerShape: 'pointer',
        ...(cells ? {} : { border: { width: 1, color: theme.edge } }),
      }}
    >
      <Text
        style={{
          flexGrow: 1,
          flexShrink: 1,
          wrap: true,
          fontFamily: 'monospace',
          fontSize: s(size),
          color: theme.fg,
        }}
      >
        {text}
      </Text>
      <Icon
        node={copied ? Check : Copy}
        glyph={copied ? '✓' : '⧉'}
        color={copied ? theme.status.ready_for_feedback : theme.muted}
      />
      <KeyCap>{hotkey}</KeyCap>
    </Box>
  );
}

/**
 * This-machine browser capture vs terminal username/password. Interactive login
 * asks; flags and non-TTY callers skip the prompt and get this machine.
 */
export type LoginMethod = 'browser' | 'terminal';

export const LOGIN_METHOD_NUMBER: Record<LoginMethod, '1' | '2'> = {
  browser: '1',
  terminal: '2',
};

export const LOGIN_METHOD_CHOICES: readonly {
  id: LoginMethod;
  title: string;
  summary: string;
  recommended?: boolean;
}[] = [
  {
    id: 'browser',
    title: 'This machine',
    summary: 'Open a browser here. Renews silently for about a week.',
    recommended: true,
  },
  {
    id: 'terminal',
    title: 'Terminal',
    summary: 'Type username and password here. Hidden browser fills Okta.',
  },
];

/** Map a typed answer to a method; null means ask again. */
export function parseLoginMethodChoice(raw: string): LoginMethod | null {
  //@ verify
  //@ ensures raw === '1' ==> \result === 'browser'
  //@ ensures raw === '2' ==> \result === 'terminal'
  //@ ensures raw === '' ==> \result === null
  const trimmed = raw.trim().toLowerCase();
  if (
    trimmed === '1' ||
    trimmed === 'b' ||
    trimmed === 'browser' ||
    trimmed === 'auto' ||
    trimmed === 'this'
  ) {
    return 'browser';
  }
  if (
    trimmed === '2' ||
    trimmed === 't' ||
    trimmed === 'terminal' ||
    trimmed === 'sso' ||
    trimmed === 'guided'
  ) {
    return 'terminal';
  }
  return null;
}

/**
 * Whether an interactive terminal should ask how to sign in.
 * Explicit headless/CI must not block on stdin (e2e sets ONTRACK_HEADLESS).
 * An SSH TTY still asks.
 */
export function shouldPromptLoginMethod(
  env: NodeJS.ProcessEnv = process.env,
  streams: {
    stdin: Pick<NodeJS.ReadStream, 'isTTY'>;
    stdout: Pick<NodeJS.WriteStream, 'isTTY'>;
  } = { stdin: process.stdin, stdout: process.stdout },
): boolean {
  if (env.ONTRACK_HEADLESS === '1' || env.ONTRACK_HEADLESS === 'true') {
    return false;
  }
  if (env.CI && env.CI !== 'false') {
    return false;
  }
  return Boolean(streams.stdin.isTTY && streams.stdout.isTTY);
}

/** The two flags that force a method. */
export interface LoginMethodFlags {
  auto: boolean;
  sso: boolean;
}

/** A forced method, or `'choose'` when the caller should ask (or apply its default). */
export type LoginMethodDecision = 'browser' | 'terminal' | 'choose';

export function resolveLoginMethod(options: LoginMethodFlags): LoginMethodDecision {
  //@ verify
  //@ ensures options.sso ==> \result === 'terminal'
  //@ ensures (\result === 'browser') === (options.auto && !options.sso)
  //@ ensures (\result === 'choose') === (!options.sso && !options.auto)
  if (options.sso) {
    return 'terminal';
  }
  if (options.auto) {
    return 'browser';
  }
  return 'choose';
}

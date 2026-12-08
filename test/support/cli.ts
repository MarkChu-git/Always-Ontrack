/**
 * Shared CLI runner for tests.
 *
 * Default: call the real command dispatcher (`runCli` from `src/cli.ts`) inside
 * the test process, which costs about a millisecond instead of a ~100 ms
 * `bun src/cli.ts` spawn. `ONTRACK_TEST_CLI=subprocess bun test` sends every
 * call through the real entry point instead, so the two paths can be compared.
 * `test/logout.test.ts`, `test/discovery-cli.test.ts` and `test/cli-entry.test.ts`
 * still spawn the real entry point, so the shipped executable stays covered.
 */
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import * as os from 'node:os';
import { resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { format } from 'node:util';
import { mock } from 'bun:test';

export interface CliResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface CliRunOptions {
  /**
   * Replaces HOME: the session store falls back to it and the browser-state
   * and SSO-profile stores live under it. Required, so a test can never reach
   * the operator's real stores.
   */
  home: string;
  /** XDG_CONFIG_HOME; defaults to `home`. */
  xdgConfigHome?: string;
  /** Extra environment, layered over the test process environment. */
  env?: Record<string, string>;
  /** Piped to the CLI, then closed; without it stdin is at EOF from the start. */
  stdin?: string;
  onStdout?: (chunk: string) => void;
  /** Deliver SIGINT once stdout holds a full line (streaming commands). */
  interruptAfterFirstLine?: boolean;
  /** Give up on a CLI that blocks, e.g. on a prompt that never gets an answer. */
  timeoutMs?: number;
}

const CLI_ENTRY = resolve(import.meta.dir, '../../src/cli.ts');
const RECORD_PATH = process.env.ONTRACK_TEST_CLI_RECORD;

export const CLI_TEST_MODE: 'in-process' | 'subprocess' =
  process.env.ONTRACK_TEST_CLI === 'subprocess' ? 'subprocess' : 'in-process';

function cliEnv(options: CliRunOptions): Record<string, string | undefined> {
  return {
    ...process.env,
    // A loopback address that refuses connections: a test that forgets to
    // point the CLI at its mock fails fast instead of reaching production.
    ONTRACK_BASE_URL: 'http://127.0.0.1:9/api',
    HOME: options.home,
    XDG_CONFIG_HOME: options.xdgConfigHome ?? options.home,
    NO_COLOR: '1',
    ...options.env,
  };
}

function record(mode: string, args: readonly string[], result: CliResult): void {
  if (RECORD_PATH) {
    appendFileSync(RECORD_PATH, `${JSON.stringify({ mode, args, ...result })}\n`);
  }
}

/** Spawn the real `src/cli.ts` entry point. */
export function runCliSubprocess(
  args: readonly string[],
  options: CliRunOptions,
): Promise<CliResult> {
  return new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, [CLI_ENTRY, ...args], {
      cwd: process.cwd(),
      env: cliEnv(options),
      stdio: [options.stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    if (options.stdin !== undefined) {
      child.stdin?.end(options.stdin);
    }
    const killTimer =
      options.timeoutMs === undefined
        ? undefined
        : setTimeout(() => child.kill('SIGKILL'), options.timeoutMs);
    let stdout = '';
    let stderr = '';
    let interrupted = false;
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
      options.onStdout?.(chunk);
      if (options.interruptAfterFirstLine && !interrupted && stdout.includes('\n')) {
        interrupted = true;
        child.kill('SIGINT');
      }
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.once('error', (error) => {
      clearTimeout(killTimer);
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(killTimer);
      const result = { stdout, stderr, exitCode: code ?? 1 };
      record('subprocess', args, result);
      resolveResult(result);
    });
  });
}

// shortcut: the dispatcher and its libraries read process-wide state directly
// (console, process.stdout/stderr/stdin, process.env, process.exitCode,
// os.homedir, SIGINT), so the in-process runner swaps those for the duration
// of one call instead of threading an io object through ~140 call sites.
// Limits: one CLI call at a time (calls are queued); anything the test itself
// prints or reads from process.env while a call is in flight sees the swapped
// values; a call that outlives its `timeoutMs` keeps running detached.
let activeHome: string | undefined;
const realHomedir = os.homedir;
// Bun's os.homedir() does not follow process.env.HOME, so the module is mocked
// once. Outside a CLI call it defers to the real implementation.
mock.module('node:os', () => ({
  ...os,
  homedir: () => activeHome ?? realHomedir(),
}));

let queue: Promise<unknown> = Promise.resolve();

async function runInProcess(args: readonly string[], options: CliRunOptions): Promise<CliResult> {
  const { runCli: dispatch } = await import('../../src/cli.ts');
  let stdout = '';
  let stderr = '';
  let interrupted = false;
  const writeStdout = (chunk: string): void => {
    stdout += chunk;
    options.onStdout?.(chunk);
    if (options.interruptAfterFirstLine && !interrupted && stdout.includes('\n')) {
      interrupted = true;
      // Asynchronous like a real signal: the write that triggered it returns first.
      setImmediate(() => process.emit('SIGINT'));
    }
  };
  const writeStderr = (chunk: string): void => {
    stderr += chunk;
  };
  const toText = (chunk: unknown): string =>
    typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8');
  const streamWrite =
    (sink: (chunk: string) => void) =>
    (chunk: unknown, encodingOrCallback?: unknown, callback?: unknown): boolean => {
      sink(toText(chunk));
      const done = typeof encodingOrCallback === 'function' ? encodingOrCallback : callback;
      if (typeof done === 'function') {
        queueMicrotask(() => (done as () => void)());
      }
      return true;
    };

  const stdin = Object.assign(new PassThrough(), { isTTY: false });
  stdin.end(options.stdin ?? '');

  const saved = {
    log: console.log,
    error: console.error,
    clear: console.clear,
    stdoutWrite: process.stdout.write,
    stderrWrite: process.stderr.write,
    stdoutIsTTY: process.stdout.isTTY,
    stdin: Object.getOwnPropertyDescriptor(process, 'stdin'),
    env: { ...process.env },
    exitCode: process.exitCode,
  };
  const nextEnv = cliEnv(options);
  for (const key of Object.keys(process.env)) {
    if (nextEnv[key] === undefined) {
      delete process.env[key];
    }
  }
  for (const [key, value] of Object.entries(nextEnv)) {
    if (value !== undefined) {
      process.env[key] = value;
    }
  }
  console.log = (...values: unknown[]) => writeStdout(`${format(...values)}\n`);
  console.error = (...values: unknown[]) => writeStderr(`${format(...values)}\n`);
  console.clear = () => {};
  process.stdout.write = streamWrite(writeStdout) as typeof process.stdout.write;
  process.stderr.write = streamWrite(writeStderr) as typeof process.stderr.write;
  process.stdout.isTTY = false;
  Object.defineProperty(process, 'stdin', { value: stdin, configurable: true, writable: true });
  process.exitCode = 0;
  activeHome = options.home;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const run = dispatch(args);
    if (options.timeoutMs === undefined) {
      await run;
    } else {
      await Promise.race([
        run,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new Error(`CLI still running after ${options.timeoutMs} ms: ${args.join(' ')}`),
              ),
            options.timeoutMs,
          );
        }),
      ]);
    }
    const exitCode = Number(process.exitCode ?? 0);
    return { stdout, stderr, exitCode };
  } finally {
    clearTimeout(timer);
    activeHome = undefined;
    process.exitCode = saved.exitCode ?? 0;
    if (saved.stdin) {
      Object.defineProperty(process, 'stdin', saved.stdin);
    }
    process.stdout.isTTY = saved.stdoutIsTTY;
    process.stdout.write = saved.stdoutWrite;
    process.stderr.write = saved.stderrWrite;
    console.log = saved.log;
    console.error = saved.error;
    console.clear = saved.clear;
    for (const key of Object.keys(process.env)) {
      if (!(key in saved.env)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, saved.env);
  }
}

/** Run one CLI command and collect stdout, stderr and the exit code. */
export function runCli(args: readonly string[], options: CliRunOptions): Promise<CliResult> {
  if (CLI_TEST_MODE === 'subprocess') {
    return runCliSubprocess(args, options);
  }
  const result = queue.then(() => runInProcess(args, options));
  queue = result.catch(() => {});
  return result.then((value) => {
    record('in-process', args, value);
    return value;
  });
}

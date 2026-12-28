/**
 * Start a copy of the compiled executable the way a user would: outside the
 * checkout, with no PATH, session or network. Covers the Agent output and the
 * TUI, whose drawing engine has to load from inside the executable. Windows has
 * no engine, so there the numbered launcher has to open instead.
 */
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { NATIVE_CLI_PATH } from './build-native.ts';
import { smokeCli } from './smoke-dist.ts';
import { verifyTui } from './verify-package.ts';

const home = await mkdtemp(join(tmpdir(), 'ontrack-native-smoke-'));
const executable = join(home, basename(NATIVE_CLI_PATH));
try {
  await copyFile(NATIVE_CLI_PATH, executable);
  const passed = await smokeCli([executable], home, home);
  await verifyTui([executable], home, home);
  console.log(`Smoke-tested the native CLI: ${[...passed, 'tui'].join(', ')}.`);
} finally {
  // Windows keeps an executable locked for a moment after it exits.
  await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

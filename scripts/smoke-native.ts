/**
 * Start the compiled executable the way a user would: outside the checkout,
 * offline, with no session. Covers the Agent output and the TUI, whose native
 * renderer has to load from inside the executable.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NATIVE_CLI_PATH } from './build-native.ts';
import { smokeCli } from './smoke-dist.ts';
import { verifyTui } from './verify-package.ts';

const home = await mkdtemp(join(tmpdir(), 'ontrack-native-smoke-'));
try {
  const passed = await smokeCli([NATIVE_CLI_PATH], home);
  await verifyTui([NATIVE_CLI_PATH], home, home);
  console.log(`Smoke-tested the native CLI: ${[...passed, 'tui'].join(', ')}.`);
} finally {
  await rm(home, { recursive: true, force: true });
}

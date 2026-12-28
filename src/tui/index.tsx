#!/usr/bin/env bun
import type { ReactNode } from 'react';
import { App } from './app';
import { loadBinding, openEngine } from './engine';
import { mount, type Mounted } from './root';
import { finishWrites } from './writes';

/**
 * Run the TUI until the student leaves it. False where it cannot be shown.
 * Rejects if it crashed, with the terminal already back to normal.
 */
export async function runTui(app: ReactNode = <App />): Promise<boolean> {
  // A dumb terminal cannot move its cursor, so there is no screen to draw.
  const binding = process.env.TERM === 'dumb' ? null : loadBinding();
  if (!binding) return false;
  let mounted: Mounted;
  try {
    const engine = await openEngine(binding);
    if (!engine) return true;
    mounted = mount(app, engine);
  } catch {
    return false;
  }
  const crashed = Promise.withResolvers<never>();
  // React hands an error thrown while drawing to the process as an uncaught one.
  const crash = (error: unknown) => {
    crashed.reject(error);
    mounted.stop();
  };
  process.on('uncaughtException', crash);
  process.on('unhandledRejection', crash);
  try {
    await Promise.race([mounted.done, crashed.promise]);
    return true;
  } finally {
    process.off('uncaughtException', crash);
    process.off('unhandledRejection', crash);
    await finishWrites((line) => console.error(line));
  }
}

if (import.meta.main) {
  if (!(await runTui())) {
    console.error('The TUI cannot be shown here.');
    process.exitCode = 1;
  }
  process.exit();
}

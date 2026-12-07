/**
 * Sign-out against a renewal in flight (formal/tla/SessionRenewal.tla,
 * finding F-2): once sign-out returns, no credential is stored.
 */
import { afterEach, beforeEach, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setBrowserSessionStatePathForTests } from '../src/lib/auto-login.js';
import { loadSession, saveSession, withSessionRefreshLock } from '../src/lib/session.js';
import { signOutEverywhere } from '../src/lib/sign-out.js';
import type { SessionData } from '../src/lib/types.js';

const originalConfigHome = process.env.XDG_CONFIG_HOME;
let root = '';

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ontrack-sign-out-race-'));
  process.env.XDG_CONFIG_HOME = root;
  setBrowserSessionStatePathForTests(join(root, 'browser-state.json'));
});

afterEach(async () => {
  setBrowserSessionStatePathForTests(undefined);
  if (originalConfigHome === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = originalConfigHome;
  await rm(root, { recursive: true, force: true });
});

const session = (authToken: string): SessionData => ({
  // Nothing listens on port 9, so the remote sign-out fails at once.
  baseUrl: 'http://127.0.0.1:9/api',
  username: 'student1',
  authToken,
  savedAt: '2026-03-11T00:00:00.000Z',
  user: { id: 1, username: 'student1', role: 'student' },
});

test('sign-out waits for a renewal in flight, so the renewed session does not outlive it', async () => {
  await saveSession(session('old-token'));
  let renewalHoldsLock!: () => void;
  const lockHeld = new Promise<void>((resolve) => {
    renewalHoldsLock = resolve;
  });
  let finishRenewal!: () => void;
  const responseArrived = new Promise<void>((resolve) => {
    finishRenewal = resolve;
  });
  const renewal = withSessionRefreshLock(async () => {
    renewalHoldsLock();
    await responseArrived;
    await saveSession(session('renewed-token'));
  });
  await lockHeld;

  const signOut = signOutEverywhere(() => undefined);
  // Give sign-out time to reach, and wait at, the lock.
  await new Promise((resolve) => setTimeout(resolve, 150));
  finishRenewal();
  await renewal;
  assert.deepEqual(await signOut, { remoteSignOutFailed: true });

  assert.equal(await loadSession(), null);
});

test('sign-out clears local credentials even when the refresh lock cannot be had', async () => {
  await saveSession(session('old-token'));
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let lockHeld!: () => void;
  const acquired = new Promise<void>((resolve) => {
    lockHeld = resolve;
  });
  const stuck = withSessionRefreshLock(async () => {
    lockHeld();
    await held;
  });
  await acquired;

  await signOutEverywhere(() => undefined, { timeoutMs: 60, pollIntervalMs: 5 });
  assert.equal(await loadSession(), null);

  release();
  await stuck;
});

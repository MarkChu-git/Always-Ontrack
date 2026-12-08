/**
 * Shared sign-out orchestration used by both `ontrack logout` and the TUI:
 * remote sign-out is attempted first but never blocks local cleanup — the
 * local session file and any stored browser session state are always cleared.
 */
import { clearAllBrowserSessionState, readStoredRefreshCookie } from './auto-login.js';
import {
  reportAuthDiagnosticToStderr,
  type AuthDiagnosticSink,
} from './auth-diagnostic.js';
import { createAuthenticatedApi } from './project-catalogue.js';
import {
  clearSession,
  loadSession,
  withSessionRefreshLock,
  type SessionRefreshLockOptions,
} from './session.js';

export interface SignOutResult {
  /** True when the remote sign-out call failed (local state was still cleared). */
  remoteSignOutFailed: boolean;
}

/** The stored refresh cookie for this origin; unreadable state must not block sign-out. */
function storedRefreshCookie(baseUrl: string): ReturnType<typeof readStoredRefreshCookie> {
  try {
    return readStoredRefreshCookie({ targetOrigin: new URL(baseUrl).origin });
  } catch {
    return null;
  }
}

export async function signOutEverywhere(
  reportDiagnostic: AuthDiagnosticSink = reportAuthDiagnosticToStderr,
  lockOptions: SessionRefreshLockOptions = {},
): Promise<SignOutResult> {
  const session = await loadSession();
  let remoteSignOutFailed = false;
  if (session) {
    try {
      await createAuthenticatedApi(session, reportDiagnostic).signOut(
        session,
        storedRefreshCookie(session.baseUrl),
      );
    } catch {
      remoteSignOutFailed = true;
    }
  }
  const clearLocal = async (): Promise<void> => {
    await Promise.all([
      clearSession(),
      Promise.resolve().then(() => clearAllBrowserSessionState()),
    ]);
  };
  // A renewal in flight in another process saves its session when it
  // finishes, which would undo a clear that ran meanwhile; wait for it
  // (formal/tla, finding F-2). The remote call above stays outside the lock:
  // its own 401 retry takes the same lock. A lock that cannot be had never
  // blocks local cleanup.
  let locked = false;
  try {
    await withSessionRefreshLock(() => {
      locked = true;
      return clearLocal();
    }, lockOptions);
  } catch (error) {
    if (locked) throw error;
    await clearLocal();
  }
  return { remoteSignOutFailed };
}

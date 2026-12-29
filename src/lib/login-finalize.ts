/**
 * Shared "captured credentials → persisted session" finalization.
 *
 * Extracted from src/cli.ts so the CLI login command and the TUI login wizard
 * persist sessions through one identical path: credentials that are already
 * live API tokens become lifecycle-aware records directly, pending one-time
 * login tokens go through the observed `/auth` exchange, and any observed
 * refresh cookie is persisted best-effort.
 *
 * Which of the two a credential is decides whether login works at all: `POST
 * /auth` only accepts a pending one-time login token and answers 419 for an
 * active access token, so replaying a live token there throws away a working
 * credential. Every browser capture path reports which contract its token has.
 */
import type { OnTrackApiClient } from './api.js';
import { classifyAuthFailure, createSessionFromAccessToken } from './auth.js';
import { persistRefreshCookie, type LoginCredentials } from './auto-login.js';
import { saveSession } from './session.js';
import type {
  CredentialContract,
  CredentialSource,
  RefreshCookieMaterial,
  SessionData,
  SignInResponse,
} from './types.js';
import {
  persistRefreshCookieBestEffort,
  reportAuthDiagnosticToStderr,
  type AuthDiagnosticSink,
} from './auth-diagnostic.js';

/**
 * Read-only route used to ask OnTrack whether a credential is already a live
 * API token. Every account that can sign in can read its own project list.
 */
const CREDENTIAL_VERIFICATION_ROUTE = '/api/projects';

/** Raised when OnTrack refuses the live token a saved browser session held. */
export class StoredBrowserCredentialRejectedError extends Error {
  constructor() {
    super('OnTrack rejected the credential held by the saved browser session.');
    this.name = 'StoredBrowserCredentialRejectedError';
  }
}

function persistCapturedRefreshCookie(
  cookie: RefreshCookieMaterial | undefined,
  baseUrl: string,
  reportDiagnostic: AuthDiagnosticSink,
): void {
  if (!cookie) return;
  persistRefreshCookieBestEffort(
    () => persistRefreshCookie(cookie, { targetOrigin: new URL(baseUrl).origin }),
    reportDiagnostic,
  );
}

/** Convert a credential captured from the verified access-token response into a session. */
export function sessionFromAccessTokenCapture(
  baseUrl: string,
  captured: LoginCredentials,
  savedAt: string,
): SessionData {
  if (captured.contract !== 'access-token' || !captured.expiresAt) {
    throw new Error('The observed access-token response is missing its required expiry.');
  }
  return createSessionFromAccessToken(
    baseUrl,
    captured.username,
    {
      auth_token: captured.authToken,
      auth_token_expiry: captured.expiresAt,
      user: { username: captured.username },
    },
    savedAt,
  );
}

/**
 * Exchange a legacy captured credential through the observed `/auth` contract
 * and persist any refresh cookie the server issues for the persistent session.
 */
export async function signInAndPersistRefreshCookie(
  api: OnTrackApiClient,
  payload: { auth_token: string; username: string; remember: boolean },
  reportDiagnostic: AuthDiagnosticSink = reportAuthDiagnosticToStderr,
  signal?: AbortSignal,
): Promise<SignInResponse> {
  const result = await api.signInWithCookieCapture(payload);
  signal?.throwIfAborted();
  persistCapturedRefreshCookie(result.refreshCookie ?? undefined, api.base, reportDiagnostic);
  return result.response;
}

/** Material captured from any SSO/browser login path, ready to persist. */
export interface CapturedLoginMaterial {
  authToken: string;
  username: string;
  expiresAt?: string;
  contract?: CredentialContract;
  refreshCookie?: RefreshCookieMaterial;
  /**
   * Provenance recorded on the legacy-exchange session variant. The
   * access-token variant always records 'access-token' itself.
   */
  source: CredentialSource;
}

/** Persist a credential that is already a live API token, with no exchange. */
function sessionFromLiveCredential(
  baseUrl: string,
  captured: CapturedLoginMaterial,
  savedAt: string,
): SessionData {
  return {
    baseUrl,
    username: captured.username,
    authToken: captured.authToken,
    user: { username: captured.username },
    savedAt,
    // Absent when the browser side did not forward the token's expiry; callers
    // then fall back to server validation instead of a local lifecycle check.
    expiresAt: captured.expiresAt,
    source: captured.source,
    refreshedAt: savedAt,
  };
}

/** Exchange a pending one-time login token for an API session. */
async function sessionFromExchange(
  api: OnTrackApiClient,
  captured: CapturedLoginMaterial,
  savedAt: string,
  reportDiagnostic: AuthDiagnosticSink,
  signal?: AbortSignal,
): Promise<SessionData> {
  const response = await signInAndPersistRefreshCookie(
    api,
    {
      auth_token: captured.authToken,
      username: captured.username,
      remember: true,
    },
    reportDiagnostic,
    signal,
  );
  return {
    baseUrl: api.base,
    username: captured.username,
    authToken: response.auth_token,
    user: response.user,
    savedAt,
    expiresAt:
      response.auth_token_expiry ??
      (response.auth_token === captured.authToken ? captured.expiresAt : undefined),
    source: captured.source,
    refreshedAt: savedAt,
  };
}

/**
 * Ask OnTrack whether a credential already works as an API token. Only a
 * definite 401/419 counts as a rejection: a 403 for restricted roles, a 5xx, or
 * a transport failure leave the question open, and reading a rejection into any
 * of those would send a working token back through `POST /auth`.
 */
async function verifyLiveCredential(
  api: OnTrackApiClient,
  candidate: SessionData,
): Promise<'accepted' | 'rejected' | 'unverified'> {
  try {
    const probe = await api.probeGet(candidate, CREDENTIAL_VERIFICATION_ROUTE);
    if (probe.ok) {
      return 'accepted';
    }
    return classifyAuthFailure(probe.status) === 'other' ? 'unverified' : 'rejected';
  } catch {
    return 'unverified';
  }
}

/**
 * Persist a credential the stored-browser-session probe read back out of a
 * page. Only the sign_in landing URL's one-time login token is pending, and
 * only it goes through the `/auth` exchange. Everything else a page holds — its
 * storage, its cookies, the headers its requests carry — is its live API token,
 * which `POST /auth` answers with 419, so it is kept as it is once one
 * authenticated read leaves no definite rejection.
 */
export async function finalizeStoredBrowserCapture(
  api: OnTrackApiClient,
  captured: LoginCredentials,
  reportDiagnostic: AuthDiagnosticSink = reportAuthDiagnosticToStderr,
): Promise<SessionData> {
  const savedAt = new Date().toISOString();
  const material: CapturedLoginMaterial = {
    authToken: captured.authToken,
    username: captured.username,
    expiresAt: captured.expiresAt,
    source: 'browser-sso',
  };
  let session: SessionData;
  if (captured.contract === 'legacy-auth') {
    session = await sessionFromExchange(api, material, savedAt, reportDiagnostic);
  } else {
    session = sessionFromLiveCredential(api.base, material, savedAt);
    if ((await verifyLiveCredential(api, session)) === 'rejected') {
      throw new StoredBrowserCredentialRejectedError();
    }
  }
  await saveSession(session);
  return session;
}

/**
 * Persist a captured login as the local session. The browser-context capture
 * paths (auto/guided SSO) never re-exchange over HTTP, so their observed
 * refresh cookie is persisted explicitly here; the exchange path already
 * persisted its own Set-Cookie pair inside signInAndPersistRefreshCookie.
 *
 * A `signal` aborted at any point before the session is written means that
 * neither it nor a refresh cookie is.
 */
export async function finalizeCapturedLogin(
  api: OnTrackApiClient,
  captured: CapturedLoginMaterial,
  reportDiagnostic: AuthDiagnosticSink = reportAuthDiagnosticToStderr,
  signal?: AbortSignal,
): Promise<SessionData> {
  signal?.throwIfAborted();
  const savedAt = new Date().toISOString();
  const session =
    captured.contract === 'access-token'
      ? sessionFromAccessTokenCapture(
          api.base,
          {
            authToken: captured.authToken,
            username: captured.username,
            expiresAt: captured.expiresAt,
            source: 'auth_response',
            contract: captured.contract,
          },
          savedAt,
        )
      : await sessionFromExchange(api, captured, savedAt, reportDiagnostic, signal);

  signal?.throwIfAborted();
  // Persist session for subsequent CLI/TUI commands.
  await saveSession(session);

  persistCapturedRefreshCookie(captured.refreshCookie, api.base, reportDiagnostic);

  return session;
}

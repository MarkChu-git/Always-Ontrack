/**
 * BUG-037 (#41) and BUG-017 (#79): the stored browser state is the only copy
 * of the week-long refresh cookie. A probe that finds nothing must put it
 * back untouched, and must not start a browser for a state no page can read a
 * credential from. See test/regressions/LEDGER.md.
 */
import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  captureCredentialsFromStoredBrowserSession,
  setBrowserSessionStatePathForTests,
} from '../../src/lib/auto-login.js';
import { fc, fcConfig } from '../support/fc.js';

const HOST = 'ontrack.infotech.monash.edu';
const ORIGIN = `https://${HOST}`;

const cookie = (name: string, value: string, path = '/') => ({
  name,
  value,
  domain: HOST,
  path,
  expires: -1,
  httpOnly: true,
  secure: true,
  sameSite: 'Lax' as const,
});

const value = fc.stringMatching(/^[A-Za-z0-9_-]{4,16}$/);

/** Every mix of what doubtfire-web 11 and its predecessors left in a browser. */
const storedState = fc
  .record({
    refreshPair: fc.option(value, { nil: undefined }),
    storageToken: fc.option(value, { nil: undefined }),
    tokenCookie: fc.option(value, { nil: undefined }),
    rememberFlag: fc.boolean(),
    unrelated: fc.array(value, { maxLength: 2 }),
  })
  .filter((parts) =>
    Object.values(parts).some((part) => (Array.isArray(part) ? part.length > 0 : Boolean(part))),
  )
  .map((parts) => ({
    holdsPageCredential: parts.storageToken !== undefined || parts.tokenCookie !== undefined,
    state: {
      cookies: [
        ...(parts.refreshPair
          ? [
              cookie('refresh_token', parts.refreshPair, '/api/auth'),
              cookie('username', 'student1', '/api/auth'),
            ]
          : []),
        ...(parts.tokenCookie
          ? [cookie('auth_token', parts.tokenCookie), cookie('username', 'student1')]
          : []),
        ...parts.unrelated.map((text, index) => cookie(`pref_${index}`, text)),
      ],
      origins: [
        {
          origin: ORIGIN,
          localStorage: [
            ...(parts.rememberFlag
              ? [{ name: 'remember_doubtfire_credentials_token', value: 'true' }]
              : []),
            ...(parts.storageToken
              ? [
                  { name: 'doubtfire_credentials_token', value: parts.storageToken },
                  { name: 'doubtfire_user', value: JSON.stringify({ username: 'student1' }) },
                ]
              : []),
          ],
        },
      ],
    },
  }));

type Failure =
  | 'finds-nothing'
  | 'launch-throws'
  | 'context-throws'
  | 'page-throws'
  | 'navigation-throws';

test('BUG-037/BUG-017 a probe that captures nothing restores the state byte for byte, and launches only for a page credential', async () => {
  await fc.assert(
    fc.asyncProperty(
      storedState,
      fc.constantFrom<Failure>(
        'finds-nothing',
        'launch-throws',
        'context-throws',
        'page-throws',
        'navigation-throws',
      ),
      async ({ state, holdsPageCredential }, failure) => {
        const root = await mkdtemp(join(homedir(), '.ontrack-regress-state-'));
        const storagePath = join(root, 'browser-state.json');
        setBrowserSessionStatePathForTests(storagePath);
        try {
          const before = JSON.stringify(state);
          await writeFile(storagePath, before, 'utf8');
          let launches = 0;
          const page = {
            on: () => page,
            url: () => 'about:blank',
            goto: async () => {
              if (failure === 'navigation-throws')
                throw new Error('net::ERR_INTERNET_DISCONNECTED');
              return null;
            },
            evaluate: async () => null,
          };
          const context = {
            newPage: async () => {
              if (failure === 'page-throws') throw new Error('Target closed');
              return page;
            },
            cookies: async () => [],
            storageState: async () => ({ cookies: [], origins: [] }),
            close: async () => undefined,
          };
          const outcome = await captureCredentialsFromStoredBrowserSession({
            ssoUrl: 'https://identity.example/sso',
            apiBaseUrl: `${ORIGIN}/api`,
            timeoutMs: 25,
            headless: true,
            systemBrowserProfileReuseEnabled: () => false,
            browserAdapter: {
              launch: async () => {
                launches += 1;
                if (failure === 'launch-throws') throw new Error('browser executable missing');
                return {
                  newContext: async () => {
                    if (failure === 'context-throws') throw new Error('context refused');
                    return context;
                  },
                  close: async () => undefined,
                };
              },
            } as never,
          }).then(
            (credentials) => ({ credentials }),
            (error: unknown) => ({ error }),
          );

          assert.ok(
            !('credentials' in outcome) || outcome.credentials === null,
            'a fake page handed back a credential',
          );
          assert.equal(launches > 0, holdsPageCredential, `browser launches: ${launches}`);
          // #41: one transient failure used to retire the file, and the refresh cookie with it.
          assert.equal(await readFile(storagePath, 'utf8'), before);
        } finally {
          setBrowserSessionStatePathForTests(undefined);
          await rm(root, { recursive: true, force: true });
        }
      },
    ),
    fcConfig({ scale: 0.4 }),
  );
});

import { afterEach, describe, expect, test } from 'bun:test';
import type { AuthDiagnostic } from '../src/lib/auth-diagnostic';
import { App } from '../src/tui/app';
import type { LoginHooks, LoginRequest } from '../src/tui/auth';
import { SETTLE_MS } from '../src/tui/deliberate';
import { LoginWizard } from '../src/tui/login';
import { drive, type Driver } from './support/tui-driver';
import { sampleServices } from './support/tui-fixtures';

const MFA = [
  { id: 1, label: 'Okta Verify push' },
  { id: 2, label: 'Google Authenticator', recommended: true },
];
const PAIRING = {
  pairingUrl: 'https://pair.example/#c=abcdefgh&k=key',
  displayCode: 'ABCD-EFGH-IJKL-MNOP',
};

/** One call of the sign-in service, for a test to finish as it likes. */
interface Attempt {
  readonly request: LoginRequest;
  readonly hooks: Required<LoginHooks>;
  readonly succeed: (username: string) => void;
  readonly fail: (error: unknown) => void;
}

/** Until the student has seen what appeared, and may confirm it. */
const read = () => Bun.sleep(SETTLE_MS + 50);

/** With a space and a letter beyond ASCII, as a student may well have. */
const PASSPHRASE = 'made up för tests';

let open: Driver | undefined;
afterEach(() => open?.stop());

async function start({
  pairingAvailable = true,
  loaded,
  renderer,
}: {
  pairingAvailable?: boolean;
  loaded?: Promise<void>;
  renderer?: 'kitty' | 'cells';
} = {}) {
  let refreshed = 0;
  const attempts: Attempt[] = [];
  const signedIn: string[] = [];
  const diagnostics: AuthDiagnostic[] = [];
  const tui = drive(
    <LoginWizard
      pairingAvailable={pairingAvailable}
      run={(hooks, request) => {
        const { promise, resolve, reject } = Promise.withResolvers<string>();
        attempts.push({
          request,
          hooks: hooks as Required<LoginHooks>,
          succeed: resolve,
          fail: reject,
        });
        return promise;
      }}
      onDiagnostic={(diagnostic) => diagnostics.push(diagnostic)}
      onSignedIn={(username) => {
        signedIn.push(username);
        return loaded;
      }}
      onRefresh={() => (refreshed += 1)}
    />,
    { renderer },
  );
  open = tui;
  await tui.see('Sign in to Ontrack');
  return { tui, attempts, signedIn, diagnostics, refreshes: () => refreshed };
}

/** Everything the screen was ever told to draw, which a password must not be in. */
function record(tui: Driver): () => string {
  const { applyOps } = tui.engine;
  let drawn = '';
  tui.engine.applyOps = (json) => {
    drawn += json;
    applyOps.call(tui.engine, json);
  };
  return () => drawn;
}

async function signInByPassword(session: Awaited<ReturnType<typeof start>>): Promise<Attempt> {
  const { tui, attempts } = session;
  await tui.press('3');
  await tui.type('abcd0001');
  await tui.press('enter');
  await tui.type('hunter2');
  await tui.press('enter');
  expect(attempts).toHaveLength(1);
  return attempts[0]!;
}

describe('choosing how', () => {
  test('enter takes the browser on this machine', async () => {
    const { tui, attempts } = await start();
    expect(tui.text()).toStartWith('Sign in to Ontrack\nContinue in a browser');
    await tui.press('enter');
    expect(attempts.map(({ request }) => request)).toEqual([{ method: 'browser' }]);
    expect(tui.text()).toContain('Waiting for the browser');
  });

  test('the arrows go round the methods', async () => {
    const { tui, attempts } = await start();
    await tui.press('up', 'up', 'enter');
    expect(attempts[0]!.request).toEqual({ method: 'pair' });
    await tui.press('escape', 'down', 'down', 'enter');
    expect(attempts[1]!.request).toEqual({ method: 'browser' });
  });

  test('a click and a number choose at once', async () => {
    const { tui, attempts } = await start();
    await read();
    await tui.click('Continue with a pairing link');
    await tui.press('escape', '1');
    expect(attempts.map(({ request }) => request.method)).toEqual(['pair', 'browser']);
  });

  test('without a relay there is no pairing, and the numbers stay', async () => {
    const { tui, attempts } = await start({ pairingAvailable: false });
    expect(tui.text()).not.toContain('pairing');
    await tui.press('2');
    expect(attempts).toHaveLength(0);
    await tui.press('down', 'enter');
    expect(tui.text()).toContain('Password');
  });

  test('a double click does not cancel what it started', async () => {
    const { tui, attempts } = await start();
    await read();
    await tui.click('Continue with a pairing link');
    // Cancel has appeared under the pointer.
    await tui.click('Cancel');
    expect(tui.text()).toContain('Creating a link');
    expect(attempts[0]!.hooks.signal.aborted).toBe(false);
    await tui.press('escape');
    expect(tui.text()).toContain('Continue with a pairing link');
    expect(attempts[0]!.hooks.signal.aborted).toBe(true);
  });

  test('a double click on Cancel does not start another sign-in', async () => {
    const { tui, attempts } = await start();
    await tui.press('1');
    await read();
    await tui.click('Cancel');
    await tui.click('Continue with a pairing link');
    expect(attempts).toHaveLength(1);
    expect(tui.text()).toContain('Sign in to Ontrack');
  });

  test('looks for a session again on Escape and Ctrl+R', async () => {
    const { tui, refreshes } = await start();
    await tui.press('escape', 'ctrl+r');
    expect(refreshes()).toBe(2);
  });

  test('without graphics, the choice Enter takes has a mark', async () => {
    const { tui } = await start({ renderer: 'cells' });
    expect(tui.text()).toContain('▌\nContinue in a browser');
    await tui.press('down');
    expect(tui.text()).toContain('▌\nContinue with a pairing link');
  });

  test.each(['q', 'Q'])('%s and ctrl+c leave', async (letter) => {
    const first = await start();
    await first.tui.press('escape');
    expect(first.tui.engine.stopped).toBe(false);
    await first.tui.press(letter);
    expect(first.tui.engine.stopped).toBe(true);
    await first.tui.done;

    const second = await start();
    await second.tui.press('ctrl+c');
    await second.tui.done;
  });
});

describe('pairing', () => {
  test('shows the link and the code, and copies either', async () => {
    const { tui, attempts, signedIn } = await start();
    await tui.press('2');
    expect(tui.text()).toContain('Creating a link');
    attempts[0]!.hooks.onPairingSession(PAIRING);
    await tui.see('Open this link on any device');
    expect(tui.text()).toContain(PAIRING.pairingUrl);
    expect(tui.text()).toContain(PAIRING.displayCode);

    const drawn = record(tui);
    const copied = () => [...drawn().matchAll(/"op":"setClipboard","text":"([^"]*)"/gu)];
    await tui.press('l', 'c', 'enter');
    await tui.click(PAIRING.displayCode);
    // The keys are shown in capitals, and with Caps Lock that is what arrives.
    await tui.press('L', 'C');
    expect(copied().map(([, text]) => text)).toEqual([
      PAIRING.pairingUrl,
      PAIRING.displayCode,
      PAIRING.pairingUrl,
      PAIRING.displayCode,
      PAIRING.pairingUrl,
      PAIRING.displayCode,
    ]);

    attempts[0]!.succeed('alice');
    await tui.see('Loading tasks');
    expect(tui.text()).not.toContain(PAIRING.pairingUrl);
    expect(signedIn).toEqual(['alice']);
  });
});

describe('username and password', () => {
  test('moves between the fields with every key and with the mouse', async () => {
    const { tui, attempts } = await start();
    await tui.press('3', 'enter');
    await tui.type('ab');
    await tui.press('tab');
    await tui.type('x');
    await tui.press('shift+tab');
    await tui.type('cd');
    await tui.press('down');
    await tui.type('y');
    await tui.press('up');
    await tui.type('ef');
    const password = tui.engine.visible().find(({ text }) => text === '••')!;
    tui.engine.emit({
      type: 'mouseDown',
      targets: [password.id, password.parent!.id, password.parent!.parent!.id],
    });
    await tui.settle();
    await tui.type('zz');
    await tui.press('backspace', 'enter');
    expect(attempts[0]!.request).toEqual({
      method: 'terminal',
      username: 'abcdef',
      password: 'xyz',
    });
  });

  test('draws the password as dots only, and pastes into both fields', async () => {
    const { tui, attempts } = await start();
    const drawn = record(tui);
    await tui.press('3');
    await tui.paste(' abcd0001\n');
    await tui.press('enter');
    await tui.type('made');
    await tui.paste(' up \u001B[31mför tests\r\n');
    expect(tui.text()).toContain('•'.repeat(PASSPHRASE.length));
    await tui.press('enter');
    expect(attempts[0]!.request).toEqual({
      method: 'terminal',
      username: 'abcd0001',
      password: PASSPHRASE,
    });
    expect(drawn()).not.toContain('made');
    expect(drawn()).not.toContain('för');
  });

  test('a long password stays inside its field', async () => {
    const { tui } = await start();
    await tui.press('3', 'tab');
    await tui.paste('x'.repeat(80));
    expect(tui.text()).toContain('•'.repeat(32));
    expect(tui.text()).not.toContain('•'.repeat(33));
  });

  test('a missing part is asked for instead of sent', async () => {
    const { tui, attempts } = await start();
    await tui.press('3');
    await tui.click('Sign in');
    await tui.press('down');
    await tui.type('pw');
    await tui.press('enter');
    await tui.type('abcd0001');
    await tui.press('enter');
    expect(attempts).toHaveLength(0);
    await tui.click('Sign in');
    expect(attempts[0]!.request).toEqual({
      method: 'terminal',
      username: 'abcd0001',
      password: 'pw',
    });
  });

  test('sends once, however often it is confirmed', async () => {
    const session = await start();
    await signInByPassword(session);
    await session.tui.press('enter', 'enter', 'r', '1');
    expect(session.attempts).toHaveLength(1);
  });

  test('ctrl+c leaves from inside a field', async () => {
    const { tui } = await start();
    await tui.press('3', 'a', 'ctrl+c');
    await tui.done;
  });

  test('escape goes back, keeps the username and forgets the password', async () => {
    const { tui, attempts } = await start();
    await tui.press('3');
    await tui.type('abcd0001');
    await tui.press('tab', 'p', 'w', 'escape');
    expect(tui.text()).toContain('Continue in a browser');
    await tui.press('enter');
    expect(tui.text()).toContain('abcd0001');
    expect(tui.text()).not.toContain('•');
    await tui.press('tab', 'enter');
    expect(attempts).toHaveLength(0);
  });
});

describe('verification', () => {
  test('starts on the recommended method and shows the number to tap', async () => {
    const session = await start();
    const { tui } = session;
    const { hooks } = await signInByPassword(session);
    hooks.onStep('username');
    hooks.onStep('password');
    await tui.settle();
    expect(tui.text()).toContain('Signing in');
    const answer = hooks.chooseMfaMethod(MFA);
    await tui.see('Verify it’s you');
    // Still pressed from the password: nobody has seen this question yet.
    await tui.press('enter');
    expect(tui.text()).toContain('Verify it’s you');
    await read();
    await tui.press('enter');
    expect(await answer).toBe(2);
    hooks.onStep('mfa_wait');
    await tui.see('Approve the request in Okta Verify');
    hooks.onMfaNumberChallenge(['42']);
    await tui.see('Tap this number in Okta Verify');
    expect(tui.text()).toContain('\n42\n');
  });

  test.each([
    ['the arrows', (tui: Driver) => tui.press('down', 'enter')],
    ['its number', (tui: Driver) => tui.press('9', '1')],
    ['a click', (tui: Driver) => read().then(() => tui.click('Okta Verify push'))],
  ])('%s chooses another method', async (_, act) => {
    const session = await start();
    const { hooks } = await signInByPassword(session);
    const answer = hooks.chooseMfaMethod(MFA);
    await session.tui.see('Okta Verify push');
    await act(session.tui);
    expect(await answer).toBe(1);
    await session.tui.see('Signing in');
  });

  test('asks for a code, and not for an empty one', async () => {
    const session = await start();
    const { tui } = session;
    const { hooks } = await signInByPassword(session);
    const answer = hooks.requestMfaCode('Google Authenticator');
    await tui.see('Google Authenticator');
    await tui.press('enter');
    await tui.type('123');
    await tui.paste('456 ');
    expect(tui.text()).toContain('123456');
    await tui.click('Continue');
    expect(await answer).toBe('123456');
    await tui.see('Checking the code');

    const again = hooks.requestMfaCode('Google Authenticator');
    await tui.see('Continue');
    expect(tui.text()).not.toContain('123456');
    await tui.type('7');
    await tui.press('enter');
    expect(await again).toBe('7');
  });
});

describe('cancelling', () => {
  test.each([
    ['choice', (hooks: Required<LoginHooks>) => hooks.chooseMfaMethod(MFA), 'Verify it’s you'],
    ['code', (hooks: Required<LoginHooks>) => hooks.requestMfaCode('SMS code'), 'SMS code'],
  ])('answers an open %s with null and stops the attempt', async (_, ask, title) => {
    const session = await start();
    const { tui, attempts, signedIn, diagnostics } = session;
    const attempt = await signInByPassword(session);
    const answer = ask(attempt.hooks);
    await tui.see(title);
    await tui.press('escape');
    expect(await answer).toBeNull();
    expect(tui.text()).toContain('abcd0001');
    const screen = tui.text();

    // Whatever the attempt still says, the screen does not change.
    expect(attempt.hooks.signal.aborted).toBe(true);
    attempt.hooks.onStep('mfa_wait');
    attempt.hooks.onPairingSession(PAIRING);
    attempt.hooks.onMfaNumberChallenge(['42']);
    attempt.hooks.onDiagnostic({ code: 'refresh_cookie_persistence_failed', message: 'late' });
    expect(await attempt.hooks.chooseMfaMethod(MFA)).toBeNull();
    expect(await attempt.hooks.requestMfaCode('SMS code')).toBeNull();
    attempt.succeed('alice');
    await tui.settle();
    expect(tui.text()).toBe(screen);
    expect(signedIn).toEqual([]);
    expect(diagnostics).toEqual([]);

    // The cursor is in the empty password field.
    await tui.type(PASSPHRASE);
    await tui.press('enter');
    expect(attempts[1]!.request).toMatchObject({ username: 'abcd0001', password: PASSPHRASE });
  });

  test('a late failure does not disturb the next attempt', async () => {
    const { tui, attempts, signedIn } = await start();
    await tui.press('1');
    await read();
    await tui.click('Cancel');
    expect(tui.text()).toContain('Continue in a browser');
    await tui.press('2');
    attempts[0]!.fail(new Error('window closed'));
    attempts[1]!.hooks.onPairingSession(PAIRING);
    await tui.see(PAIRING.displayCode);
    expect(tui.text()).not.toContain('window closed');
    attempts[1]!.succeed('alice');
    await tui.see('Loading tasks');
    expect(signedIn).toEqual(['alice']);
  });

  test('leaving answers with null and ignores the result', async () => {
    const session = await start();
    const { tui, signedIn } = session;
    const attempt = await signInByPassword(session);
    const answer = attempt.hooks.requestMfaCode('SMS code');
    await tui.see('SMS code');
    tui.stop();
    expect(await answer).toBeNull();
    attempt.succeed('alice');
    await tui.settle();
    expect(signedIn).toEqual([]);
  });
});

describe('failing', () => {
  test('a wrong password returns to its field with nothing in it', async () => {
    const session = await start();
    const { tui, attempts, signedIn } = session;
    const attempt = await signInByPassword(session);
    attempt.fail({ reason: 'timeout', message: 'Okta did not accept the sign-in.' });
    await tui.see('Sign-in timed out');
    await tui.press('r');
    expect(tui.text()).toContain('abcd0001');
    expect(tui.text()).not.toContain('•');
    await tui.type(PASSPHRASE);
    await tui.press('enter');
    expect(attempts[1]!.request).toMatchObject({ username: 'abcd0001', password: PASSPHRASE });
    attempts[1]!.succeed('abcd0001');
    await tui.settle();
    expect(signedIn).toEqual(['abcd0001']);
  });

  test('an error that quotes the password is shown without it', async () => {
    const { tui, attempts } = await start();
    await tui.press('3');
    await tui.type('abcd0001');
    await tui.press('tab');
    await tui.paste('pa"ss');
    const drawn = record(tui);
    await tui.press('enter');
    attempts[0]!.fail(new Error('locator.fill("pa\\"ss") failed: pa"ss'));
    await tui.see('Sign-in failed');
    expect(tui.text()).toContain('locator.fill("•••") failed: •••');
    expect(drawn()).not.toContain('ss"');
    expect(drawn()).not.toMatch(/pa\W+ss/u);
  });

  test.each(['r', 'R'])('%s tries again', async (letter) => {
    const { tui, attempts } = await start();
    await tui.press('1');
    attempts[0]!.fail('odd');
    await tui.see('odd');
    await tui.press(letter);
    expect(attempts).toHaveLength(2);
  });

  test('an impatient Enter does not take a failure away unread', async () => {
    const { tui, attempts } = await start();
    await tui.press('1');
    attempts[0]!.fail('odd');
    await tui.see('odd');
    await tui.press('enter');
    expect(tui.text()).toContain('odd');
    expect(attempts).toHaveLength(1);
  });

  test('retrying the browser starts it again, and escape picks another way', async () => {
    const { tui, attempts } = await start();
    await tui.press('1');
    attempts[0]!.fail('odd');
    await tui.see('odd');
    await tui.press('down', 'up');
    await tui.click('Try again');
    expect(attempts).toHaveLength(2);
    attempts[1]!.fail({ reason: 'browser_unavailable', message: 'Install Chromium.' });
    await tui.see('The browser did not start');
    await tui.press('escape');
    expect(tui.text()).toContain('Sign in to Ontrack');
    expect(tui.text()).not.toContain('Install Chromium.');
  });

  test('a session OnTrack still refuses is a failure, not an endless wait', async () => {
    const loading = Promise.withResolvers<void>();
    const { tui, attempts } = await start({ loaded: loading.promise });
    await tui.press('1');
    attempts[0]!.succeed('alice');
    await tui.see('Loading tasks');
    loading.resolve();
    await tui.see('OnTrack did not accept the new session.');
  });
});

test('diagnostics reach the app while signing in', async () => {
  const { tui, attempts, diagnostics } = await start();
  const notice = { code: 'refresh_cookie_persistence_failed', message: 'kept briefly' } as const;
  await tui.press('1');
  attempts[0]!.hooks.onDiagnostic(notice);
  expect(diagnostics).toEqual([notice]);
});

test('signing in opens the tasks', async () => {
  const { load, auth } = sampleServices();
  let signedIn = false;
  const tui = drive(
    <App
      {...sampleServices({
        load: async () => (signedIn ? load!() : { kind: 'auth_required' }),
        auth: {
          ...auth,
          login: async () => {
            signedIn = true;
            return 'alice.zhang';
          },
        },
      })}
    />,
  );
  open = tui;
  await tui.see('Sign in to Ontrack');
  await tui.press('enter');
  await tui.see('Dynamic programming report');
});

// Test cases for rules.yml (run with `semgrep --test`). Not compiled and not shipped.
declare const Bun: any;
declare const https: any;
declare const spawn: any;
declare const api: any;
// Any assignment is refused, so the case needs no literal that turns checking off.
declare const tlsSetting: string;
declare const session: { authToken: string; username: string; refreshToken: string };

// ruleid: no-bun-spawn-sync
Bun.spawnSync(['git', 'status']);
// ok: no-bun-spawn-sync
Bun.spawn(['git', 'status']);

// ruleid: no-disabled-tls-verification
new https.Agent({ keepAlive: true, rejectUnauthorized: false });
// ruleid: no-disabled-tls-verification
process.env.NODE_TLS_REJECT_UNAUTHORIZED = tlsSetting;
// ok: no-disabled-tls-verification
new https.Agent({ keepAlive: true, rejectUnauthorized: true });
// ruleid: no-shell-commands
import { exec } from 'node:child_process';
import * as childProcess from 'node:child_process';

// ruleid: no-dynamic-code
eval('1 + 1');
// ruleid: no-dynamic-code
new Function('return 1');
// ok: no-dynamic-code
JSON.parse('1');

// ruleid: no-shell-commands
childProcess.exec('open ' + session.username);
// ruleid: no-shell-commands
spawn('open', [], { shell: true });
// ok: no-shell-commands
spawn('open', ['https://example.com'], { stdio: 'ignore' });
// ok: no-shell-commands
/^a/.exec('abc');

// ruleid: no-credential-in-output
console.log('token', session.authToken);
// ruleid: no-credential-in-output
console.error(`refresh ${session.refreshToken}`);
// ruleid: no-credential-in-output
process.stderr.write(`token ${session.authToken}\n`);
// ok: no-credential-in-output
console.log('signed in as', session.username);

// ruleid: fetch-only-through-the-client
await fetch('https://example.com');
// ok: fetch-only-through-the-client
await api.fetchSomething();

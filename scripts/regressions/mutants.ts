/**
 * Proof that each regression property can fail: every mutant below puts one
 * fixed bug back into the source, and the named property file must then fail.
 * A property that still passes on its bug is reported and the run exits 1.
 *
 *   bun scripts/regressions/mutants.ts [BUG-id ...]
 *
 * Mutants are applied to the working tree one at a time and always restored.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface Mutant {
  /** Ledger id the mutant reintroduces. */
  bug: string;
  file: string;
  /** Exact text of the fix; it must occur exactly once. */
  find: string;
  replace: string;
  /** Property file that must fail with the mutant applied. */
  test: string;
}

const T = 'test/regressions';

export const MUTANTS: Mutant[] = [
  {
    bug: 'BUG-013',
    file: 'src/lib/utils.ts',
    find: 'await Promise.race([rl.question(question), lastLine, closed])',
    replace: 'await Promise.race([rl.question(question), lastLine])',
    test: `${T}/prompt.property.test.ts`,
  },
  {
    bug: 'BUG-014',
    file: 'src/lib/utils.ts',
    find: '  if (!streams.stdin.readable) {\n    throw inputClosed();\n  }\n',
    replace: '',
    test: `${T}/prompt.property.test.ts`,
  },
  {
    bug: 'BUG-015',
    file: 'src/lib/utils.ts',
    find: 'await Promise.race([rl.question(question), lastLine, closed])',
    replace: 'await Promise.race([rl.question(question), closed])',
    test: `${T}/prompt.property.test.ts`,
  },
  {
    bug: 'BUG-016',
    file: 'src/lib/utils.ts',
    find: "  streams.stdin.once('close', onClosed);\n",
    replace: '',
    test: `${T}/prompt.property.test.ts`,
  },
  {
    bug: 'BUG-018',
    file: 'src/lib/login-finalize.ts',
    find: "  if (captured.contract === 'legacy-auth') {\n    session = await sessionFromExchange(api, material, savedAt, reportDiagnostic);",
    replace:
      "  if (captured.contract !== 'access-token') {\n    session = await sessionFromExchange(api, material, savedAt, reportDiagnostic);",
    test: `${T}/login-finalize.property.test.ts`,
  },
  {
    bug: 'BUG-017',
    file: 'src/lib/auto-login.ts',
    find: 'if (!stateHoldsPageCredential(claim.contextOptions.storageState, targetOrigin)) {',
    replace: 'if (false) {',
    test: `${T}/stored-browser-state.property.test.ts`,
  },
  {
    bug: 'BUG-020',
    file: 'src/lib/auth-broker.ts',
    find: '...(renewal?.until ? { renewableUntil: renewal.until } : {}),',
    replace: '',
    test: `${T}/auth-broker.property.test.ts`,
  },
  {
    bug: 'BUG-037',
    file: 'src/lib/auto-login.ts',
    find: '      // preserved by the exclusive write inside the restore.\n      restoreClaimedBrowserSessionState(claim);\n',
    replace: '      // preserved by the exclusive write inside the restore.\n',
    test: `${T}/stored-browser-state.property.test.ts`,
  },
  {
    bug: 'BUG-038',
    file: 'src/lib/auth-broker.ts',
    find: 'persistCapturedRefreshCookie(dependencies, renewed?.refreshCookie ?? null, baseUrl);',
    replace: '',
    test: `${T}/auth-broker.property.test.ts`,
  },
  {
    bug: 'BUG-042',
    file: 'src/lib/login-finalize.ts',
    find: "    return classifyAuthFailure(probe.status) === 'other' ? 'unverified' : 'rejected';",
    replace: "    return 'rejected';",
    test: `${T}/login-finalize.property.test.ts`,
  },
  {
    bug: 'BUG-043',
    file: 'src/lib/login-finalize.ts',
    find: '      throw new StoredBrowserCredentialRejectedError();',
    replace: '      session = await sessionFromExchange(api, material, savedAt, reportDiagnostic);',
    test: `${T}/login-finalize.property.test.ts`,
  },
  {
    bug: 'BUG-019',
    file: 'src/lib/auth-broker.ts',
    find: '  if (!dependencies.readStoredRefreshCookie(targetBaseUrl)) return null;\n  try {\n    return await dependencies.withRefreshLock(async () => {\n      const renewed = await renewFromStoredCookie(targetBaseUrl, dependencies);',
    replace:
      '  try {\n    return await dependencies.withRefreshLock(async () => {\n      const renewed = await renewFromStoredCookie(targetBaseUrl, dependencies);',
    test: `${T}/auth-broker.property.test.ts`,
  },
  {
    bug: 'BUG-054',
    file: 'src/lib/auth-broker.ts',
    find: 'persistCapturedRefreshCookie(dependencies, captured.refreshCookie ?? null, baseUrl);',
    replace: '',
    test: `${T}/auth-broker.property.test.ts`,
  },
  {
    bug: 'BUG-055',
    file: 'src/lib/auto-login.ts',
    find: 'return normalized === targetHostname || targetHostname.endsWith(`.${normalized}`);',
    replace: 'return normalized === targetHostname;',
    test: `${T}/refresh-cookie-scope.property.test.ts`,
  },
  {
    bug: 'BUG-055b',
    file: 'src/lib/auto-login.ts',
    find: 'return normalized === targetHostname || targetHostname.endsWith(`.${normalized}`);',
    replace: 'return normalized === targetHostname || targetHostname.endsWith(normalized);',
    test: `${T}/refresh-cookie-scope.property.test.ts`,
  },
  {
    bug: 'BUG-060',
    file: 'src/lib/api.ts',
    find: '      range.start !== received ||\n',
    replace: '',
    test: `${T}/api-downloads.property.test.ts`,
  },
  {
    bug: 'BUG-060b',
    file: 'src/lib/api.ts',
    find: '  while (received < firstRange.total) {',
    replace: '  while (false) {',
    test: `${T}/api-downloads.property.test.ts`,
  },
  {
    bug: 'BUG-061',
    file: 'src/lib/api.ts',
    find: '(?:FileNotFound|AwaitingProcessing)\\.pdf["\']?',
    replace: 'FileNotFound\\.(?:pdf|zip)["\']?',
    test: `${T}/api-downloads.property.test.ts`,
  },
  {
    bug: 'BUG-062',
    file: 'src/lib/api.ts',
    find: 'body: JSON.stringify({ extensions: extensionWeeks }),',
    replace: 'body: JSON.stringify({ extensions: { weeks: extensionWeeks } }),',
    test: `${T}/api-downloads.property.test.ts`,
  },
  {
    bug: 'BUG-063',
    file: 'src/lib/api.ts',
    find: "  if (extension === '.pdf') {",
    replace: "  if (extension === '.never') {",
    test: `${T}/api-downloads.property.test.ts`,
  },
  {
    bug: 'BUG-070',
    file: 'src/lib/api.ts',
    find: '        ...(refreshCookie ? { Cookie: refreshCookieHeader(refreshCookie) } : {}),\n',
    replace: '',
    test: `${T}/upstream-drift.property.test.ts`,
  },
  {
    bug: 'BUG-071',
    file: 'src/lib/submission-upload.ts',
    find: "return portfolioOnly === true && trigger !== 'need_help';",
    replace: 'return portfolioOnly === true;',
    test: `${T}/upstream-drift.property.test.ts`,
  },
  {
    bug: 'BUG-072',
    file: 'src/tui/data.ts',
    find: '    if (active !== undefined) return active;\n',
    replace: '',
    test: `${T}/upstream-drift.property.test.ts`,
  },
  {
    bug: 'BUG-073',
    file: 'src/lib/api.ts',
    find: '      : rejectHtmlPage(await readTextResponse(response));',
    replace: '      : await readTextResponse(response);',
    test: `${T}/upstream-drift.property.test.ts`,
  },
  {
    bug: 'BUG-074',
    file: 'src/lib/api.ts',
    find: "    return typeof body === 'object' && body !== null && !Array.isArray(body)\n      ? (body as AuthMethodResponse)\n      : {};",
    replace: '    return body as AuthMethodResponse;',
    test: `${T}/upstream-drift.property.test.ts`,
  },
  {
    bug: 'BUG-082',
    file: 'src/lib/api.ts',
    find: ': { ...init, keepalive: false };',
    replace: ': init;',
    test: 'test/chaos/transport-faults.test.ts',
  },
  {
    bug: 'BUG-083',
    file: 'src/lib/api.ts',
    find: ': new OnTrackTransportError(error);',
    replace: ': new InvalidJsonResponseError(error);',
    test: 'test/chaos/transport-faults.test.ts',
  },
  {
    bug: 'BUG-081',
    file: '.github/workflows/typescript-portability.yml',
    find: 'run: bun install --frozen-lockfile --ignore-scripts',
    replace:
      'run: bun install --frozen-lockfile --ignore-scripts && node dist/cli.js auth-method --help',
    test: `${T}/workflows.property.test.ts`,
  },
  {
    bug: 'BUG-080',
    file: '.github/workflows/release.yml',
    find: 'npm publish "./artifacts/$TARBALL"',
    replace: 'npm publish "artifacts/$TARBALL"',
    test: `${T}/workflows.property.test.ts`,
  },
];

function main(): void {
  const root = join(import.meta.dir, '..', '..');
  const only = new Set(process.argv.slice(2));
  const chosen = MUTANTS.filter((mutant) => only.size === 0 || only.has(mutant.bug));
  const survivors: string[] = [];
  for (const mutant of chosen) {
    const path = join(root, mutant.file);
    const original = readFileSync(path, 'utf8');
    const occurrences = original.split(mutant.find).length - 1;
    if (occurrences !== 1) {
      console.log(
        `STALE    ${mutant.bug}  the fix text occurs ${occurrences} times in ${mutant.file}`,
      );
      survivors.push(mutant.bug);
      continue;
    }
    const restore = (): void => writeFileSync(path, original);
    process.once('SIGINT', restore);
    try {
      writeFileSync(
        path,
        original.replace(mutant.find, () => mutant.replace),
      );
      const run = spawnSync('bun', ['test', mutant.test], {
        cwd: root,
        encoding: 'utf8',
        timeout: 180_000,
      });
      const killed = run.status !== 0;
      console.log(
        `${killed ? 'KILLED  ' : 'SURVIVED'} ${mutant.bug}  ${mutant.file} -> ${mutant.test}`,
      );
      if (!killed) survivors.push(mutant.bug);
    } finally {
      restore();
      process.removeListener('SIGINT', restore);
    }
  }
  console.log(`\n${chosen.length - survivors.length}/${chosen.length} mutants killed`);
  if (survivors.length > 0) {
    console.log(`Not killed: ${survivors.join(', ')}`);
    process.exitCode = 1;
  }
}

if (import.meta.main) main();

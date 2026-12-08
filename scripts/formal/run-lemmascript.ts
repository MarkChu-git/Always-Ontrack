/**
 * Verify the `//@`-annotated TypeScript with LemmaScript (Dafny backend), then
 * prove the specifications can fail: each mutant changes one line of verified
 * source, and verification must then be refused.
 *
 *   bun scripts/formal/run-lemmascript.ts [--no-mutants]
 *
 * Needs `dafny` (4.11) on PATH. LSC overrides the pinned `lsc` command.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// The newest release older than the repository's seven-day minimum release age.
const LEMMASCRIPT_VERSION = '0.6.16';
const root = join(import.meta.dir, '..', '..');
const lsc = process.env.LSC?.split(' ') ?? [
  'npx',
  '--yes',
  '-p',
  `lemmascript@${LEMMASCRIPT_VERSION}`,
  'lsc',
];

const FILES = [
  'src/lib/command-input.ts',
  'src/lib/login-method.ts',
  'src/lib/session.ts',
  'src/lib/submission-lifecycle.ts',
  'src/lib/utils.ts',
];

const MUTANTS: { name: string; file: string; find: string; replace: string }[] = [
  {
    name: 'a refresh lock goes stale one millisecond early',
    file: 'src/lib/session.ts',
    find: 'return nowMs - mtimeMs <= staleMs;',
    replace: 'return nowMs - mtimeMs < staleMs;',
  },
  {
    name: 'the lock heartbeat is half the lease, not a third',
    file: 'src/lib/session.ts',
    find: 'return Math.max(1, Math.floor(staleMs / 3));',
    replace: 'return Math.max(1, Math.floor(staleMs / 2));',
  },
  {
    name: '--sso no longer forces the terminal method',
    file: 'src/lib/login-method.ts',
    find: "  if (options.sso) {\n    return 'terminal';",
    replace: "  if (options.sso && !options.auto) {\n    return 'terminal';",
  },
  {
    name: 'a submission can be dispatched twice',
    file: 'src/lib/submission-lifecycle.ts',
    find: "      attempt,\n      'uploading',\n      event.at,\n      'request_dispatched',",
    replace: "      attempt,\n      'prepared',\n      event.at,\n      'request_dispatched',",
  },
  {
    name: 'a single dash counts as a flag',
    file: 'src/lib/utils.ts',
    find: "return arg.startsWith('--');",
    replace: "return arg.startsWith('-');",
  },
];

function check(
  file: string,
  command: 'check' | 'regen' = 'check',
): { ok: boolean; summary: string } {
  const run = spawnSync(lsc[0]!, [...lsc.slice(1), command, '--backend=dafny', file], {
    cwd: root,
    encoding: 'utf8',
    timeout: 600_000,
  });
  const output = `${run.stdout}${run.stderr}`;
  const summary =
    /Dafny program verifier finished with .*/.exec(output)?.[0] ??
    `no verdict: ${output.trim().split('\n').at(-1) ?? ''}`;
  return { ok: run.status === 0 && /, 0 errors/.test(summary), summary };
}

let failures = 0;
let verified = 0;
for (const file of FILES) {
  const { ok, summary } = check(file);
  verified += Number(/with (\d+) verified/.exec(summary)?.[1] ?? 0);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}  ${summary}`);
  if (!ok) failures += 1;
}
console.log(`lemmascript: ${verified} verification conditions across ${FILES.length} files`);

if (!process.argv.includes('--no-mutants')) {
  for (const mutant of MUTANTS) {
    const proof = join(root, 'formal/lemmascript/proofs', mutant.file.replace(/\.ts$/, '.dfy'));
    const touched = [join(root, mutant.file), proof, `${proof}.gen`].filter((path) =>
      existsSync(path),
    );
    const saved = touched.map((path) => [path, readFileSync(path, 'utf8')] as const);
    const source = saved[0]![1];
    if (source.split(mutant.find).length !== 2) {
      console.log(`STALE    ${mutant.name}: the mutated line is not in ${mutant.file}`);
      failures += 1;
      continue;
    }
    try {
      writeFileSync(
        touched[0]!,
        source.replace(mutant.find, () => mutant.replace),
      );
      // Regenerate the Dafny from the mutated source first, so the verdict is
      // the prover's and not the "proof file is out of date" check.
      check(mutant.file, 'regen');
      const { ok, summary } = check(mutant.file);
      console.log(`${ok ? 'SURVIVED' : 'KILLED  '} ${mutant.name}  (${summary})`);
      if (ok) failures += 1;
    } finally {
      for (const [path, text] of saved) writeFileSync(path, text);
    }
  }
}

console.log(`lemmascript: ${failures} failure(s)`);
process.exitCode = failures === 0 ? 0 : 1;

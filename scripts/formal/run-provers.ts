/**
 * Check the Lean 4 and F* proofs, then prove they can fail: each mutant
 * changes one line of a model, and the prover must then refuse the file.
 *
 *   bun scripts/formal/run-provers.ts [lean|fstar] [--no-mutants]
 *
 * Needs `lean` (4.36) and `fstar.exe` (2026.03.24) on PATH; LEAN and FSTAR
 * override the commands.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const root = join(import.meta.dir, '..', '..');

interface Mutant {
  name: string;
  file: string;
  find: string;
  replace: string;
}

interface Prover {
  command: string[];
  files: string[];
  /** Text that would let a proof pass without being one. */
  escapeHatch: RegExp;
  mutants: Mutant[];
}

const PROVERS: Record<string, Prover> = {
  lean: {
    command: (process.env.LEAN ?? 'lean').split(' '),
    files: [
      'formal/lean/SubmissionLifecycle.lean',
      'formal/lean/RangedDownload.lean',
      'formal/lean/IsoDate.lean',
    ],
    escapeHatch: /\b(sorry|admit|axiom|native_decide)\b/,
    mutants: [
      {
        name: 'an unknown upload outcome may be dispatched again',
        file: 'formal/lean/SubmissionLifecycle.lean',
        find: '  | uploading, uploadOutcomeUnknown => some unknown\n',
        replace:
          '  | uploading, uploadOutcomeUnknown => some unknown\n  | unknown, uploadStarted => some uploading\n',
      },
      {
        name: 'a cancelled attempt may still be dispatched',
        file: 'formal/lean/SubmissionLifecycle.lean',
        find: '  | prepared, cancel => some cancelled\n',
        replace: '  | prepared, cancel => some prepared\n',
      },
      {
        name: 'the client resumes one byte too far',
        file: 'formal/lean/RangedDownload.lean',
        find: 'chunk ++ reassemble cap content fuel (received + chunk.length)',
        replace: 'chunk ++ reassemble cap content fuel (received + chunk.length + 1)',
      },
      {
        name: 'a later digit decides although an earlier one differs',
        file: 'formal/lean/IsoDate.lean',
        find: '  | a :: as, b :: bs => a < b ∨ (a = b ∧ lexLt as bs)',
        replace: '  | a :: as, b :: bs => a < b ∨ lexLt as bs',
      },
    ],
  },
  fstar: {
    command: (process.env.FSTAR ?? 'fstar.exe').split(' '),
    files: ['formal/fstar/CookieHeader.fst', 'formal/fstar/CredentialExchange.fst'],
    escapeHatch: /\b(admit|assume|magic)\b/,
    mutants: [
      {
        name: 'a semicolon in a stored value reaches the header',
        file: 'formal/fstar/CookieHeader.fst',
        find: 'let breaks_framing (c: nat) : bool = c = semicolon || c = cr || c = lf',
        replace: 'let breaks_framing (c: nat) : bool = c = cr || c = lf',
      },
      {
        name: 'the username is sent without stripping',
        file: 'formal/fstar/CookieHeader.fst',
        find: '  prefix @ strip token @ separator @ strip user',
        replace: '  prefix @ strip token @ separator @ user',
      },
      {
        name: 'a 403 counts as a rejection',
        file: 'formal/fstar/CredentialExchange.fst',
        find: 'let definite_rejection (status: nat) : bool = status = 401 || status = 419',
        replace:
          'let definite_rejection (status: nat) : bool = status = 401 || status = 419 || status = 403',
      },
      {
        name: 'a rejected minted token falls back to the exchange',
        file: 'formal/fstar/CredentialExchange.fst',
        find: '    else if c = AccessToken then Refused\n',
        replace: '',
      },
    ],
  },
};

function accepts(command: string[], path: string): boolean {
  const run = spawnSync(command[0]!, [...command.slice(1), basename(path)], {
    cwd: join(path, '..'),
    encoding: 'utf8',
    timeout: 600_000,
  });
  // Lean prints errors but F* and Lean both exit non-zero on a failed proof.
  return (
    run.status === 0 && !/\berror\b/i.test(`${run.stdout}${run.stderr}`.replace(/0 errors?/g, ''))
  );
}

const wanted = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const withMutants = !process.argv.includes('--no-mutants');
let failures = 0;

for (const [name, prover] of Object.entries(PROVERS)) {
  if (wanted.length > 0 && !wanted.includes(name)) continue;
  for (const file of prover.files) {
    const text = readFileSync(join(root, file), 'utf8');
    const code = text.replace(/\/-[\s\S]*?-\/|\(\*[\s\S]*?\*\)|--.*$/gm, '');
    const hatch = prover.escapeHatch.exec(code)?.[0];
    const ok = hatch === undefined && accepts(prover.command, join(root, file));
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}${hatch ? `  (uses ${hatch})` : ''}`);
    if (!ok) failures += 1;
  }
  if (!withMutants) continue;
  for (const mutant of prover.mutants) {
    const text = readFileSync(join(root, mutant.file), 'utf8');
    if (text.split(mutant.find).length !== 2) {
      console.log(`STALE    ${mutant.name}: the mutated line is not in ${mutant.file}`);
      failures += 1;
      continue;
    }
    // Mutants are checked in a scratch copy; the committed proofs are never touched.
    const scratch = mkdtempSync(join(tmpdir(), `ontrack-${name}-mutant-`));
    try {
      const copy = join(scratch, basename(mutant.file));
      writeFileSync(
        copy,
        text.replace(mutant.find, () => mutant.replace),
      );
      const survived = accepts(prover.command, copy);
      console.log(`${survived ? 'SURVIVED' : 'KILLED  '} ${mutant.name}  (${mutant.file})`);
      if (survived) failures += 1;
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
}

console.log(`provers: ${failures} failure(s)`);
process.exitCode = failures === 0 ? 0 : 1;

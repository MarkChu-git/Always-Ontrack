/**
 * Every package that ships to a user (the production dependency closure, and
 * what the TUI bundle contains) must carry a licence from the allowlist. A new
 * dependency under any other licence fails here until someone decides about it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const ALLOWED_LICENSES: readonly string[] = [
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  'Unlicense',
];

/**
 * Development dependencies that ship all the same, inside `dist/tui/index.js`.
 * `scripts/build-tui.ts` refuses a bundle with any other package in it.
 */
export const BUNDLED_PACKAGES: readonly string[] = ['@zenbu-labs/pixel', 'lucide', 'react'];

interface Manifest {
  name?: string;
  version?: string;
  license?: unknown;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

export interface LicenseFinding {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  readonly directory: string;
}

export function readManifest(directory: string): Manifest {
  return JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')) as Manifest;
}

/** Node resolution: the nearest `node_modules/<name>` walking up from `from`. */
function locate(name: string, from: string): string | undefined {
  let current = from;
  for (;;) {
    const candidate = join(current, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

/** True when an SPDX expression can be satisfied with allowed licences only. */
export function isAllowedLicense(
  expression: string,
  allowed: readonly string[] = ALLOWED_LICENSES,
): boolean {
  const text = expression.trim().replace(/^\((.*)\)$/u, '$1');
  if (text === '') return false;
  return text
    .split(/\s+OR\s+/u)
    .some((choice) => choice.split(/\s+AND\s+/u).every((part) => allowed.includes(part.trim())));
}

interface Wanted {
  readonly name: string;
  readonly from: string;
  readonly optional: boolean;
}

/** What `from` depends on. An optional dependency for another platform is not installed here. */
function dependenciesOf(from: string): Wanted[] {
  const { dependencies = {}, optionalDependencies = {} } = readManifest(from);
  return [
    ...Object.keys(dependencies).map((name) => ({ name, from, optional: false })),
    ...Object.keys(optionalDependencies).map((name) => ({ name, from, optional: true })),
  ];
}

/** Every package reachable from `wanted`, with the licence it declares. */
function closure(wanted: readonly Wanted[]): LicenseFinding[] {
  const seen = new Map<string, LicenseFinding>();
  const queue = [...wanted];
  while (queue.length > 0) {
    const { name, from, optional } = queue.pop()!;
    const directory = locate(name, from);
    if (!directory) {
      if (optional) continue;
      throw new Error(`Production dependency ${name} is not installed (needed from ${from}).`);
    }
    if (seen.has(directory)) continue;
    const manifest = readManifest(directory);
    seen.set(directory, {
      name: manifest.name ?? name,
      version: manifest.version ?? 'unknown',
      license: typeof manifest.license === 'string' ? manifest.license : 'UNDECLARED',
      directory,
    });
    queue.push(...dependenciesOf(directory));
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The packages that can be inside the TUI bundle. */
export function bundledLicenses(root: string): LicenseFinding[] {
  return closure(BUNDLED_PACKAGES.map((name) => ({ name, from: root, optional: false })));
}

/** Everything that ships: what an installation brings, and what the TUI bundle contains. */
export function collectProductionLicenses(
  root: string,
  bundled: readonly string[] = BUNDLED_PACKAGES,
): LicenseFinding[] {
  return closure([
    ...dependenciesOf(root),
    ...bundled.map((name) => ({ name, from: root, optional: false })),
  ]);
}

if (import.meta.main) {
  const findings = collectProductionLicenses(resolve(import.meta.dir, '../..'));
  const refused = findings.filter((finding) => !isAllowedLicense(finding.license));
  const counts = new Map<string, number>();
  for (const finding of findings)
    counts.set(finding.license, (counts.get(finding.license) ?? 0) + 1);
  console.log(
    `${findings.length} production packages: ${[...counts].map(([license, count]) => `${license} ×${count}`).join(', ')}`,
  );
  if (refused.length > 0) {
    for (const finding of refused) {
      console.error(
        `Licence not on the allowlist: ${finding.name}@${finding.version} (${finding.license})`,
      );
    }
    process.exit(1);
  }
}

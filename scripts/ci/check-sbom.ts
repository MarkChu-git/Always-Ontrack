/**
 * A bill of materials that leaves out what ships is worse than none. Require
 * every package in the production dependency closure to appear in the
 * CycloneDX document, at the installed version.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { collectProductionLicenses } from './check-licenses.js';

interface Component {
  readonly name?: unknown;
  readonly version?: unknown;
  readonly group?: unknown;
}

/** `name@version` of every component, with a scoped package's group folded into its name. */
export function sbomComponents(document: unknown): Set<string> {
  const body = document as { bomFormat?: unknown; components?: unknown };
  if (body?.bomFormat !== 'CycloneDX' || !Array.isArray(body.components)) {
    throw new Error('Not a CycloneDX document with a components list.');
  }
  const found = new Set<string>();
  for (const component of body.components as Component[]) {
    if (typeof component.name !== 'string' || typeof component.version !== 'string') continue;
    const name =
      typeof component.group === 'string' &&
      component.group !== '' &&
      !component.name.startsWith('@')
        ? `${component.group}/${component.name}`
        : component.name;
    found.add(`${name}@${component.version}`);
  }
  return found;
}

/** Production packages the document does not list. */
export function missingFromSbom(
  document: unknown,
  expected: readonly { readonly name: string; readonly version: string }[],
): string[] {
  const found = sbomComponents(document);
  return expected.map((item) => `${item.name}@${item.version}`).filter((id) => !found.has(id));
}

if (import.meta.main) {
  const path = process.argv[2];
  if (!path) {
    console.error('usage: check-sbom.ts <cyclonedx.json>');
    process.exit(2);
  }
  const expected = collectProductionLicenses(resolve(import.meta.dir, '../..'));
  const missing = missingFromSbom(JSON.parse(readFileSync(path, 'utf8')), expected);
  console.log(`${expected.length} production packages expected in the bill of materials.`);
  if (missing.length > 0) {
    for (const id of missing) console.error(`Missing from the bill of materials: ${id}`);
    process.exit(1);
  }
}

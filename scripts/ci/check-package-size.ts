/**
 * The packed tarball must stay under a byte budget. Every byte is downloaded
 * on each `bunx ontrack-cli`, so growth should be a decision, not an accident.
 * Raise the budget in the same change that needs it.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * 363 kB with the Pixel TUI, up from 252 kB at 2.5.0: `dist/tui/index.js` holds
 * Pixel and React, where OpenTUI and React used to be installed next to it.
 * The budget leaves about a tenth of headroom.
 */
export const MAX_PACKED_BYTES = 400_000;

export function checkPackedSize(
  directory: string,
  maxBytes: number = MAX_PACKED_BYTES,
): { readonly file: string; readonly bytes: number; readonly ok: boolean } {
  const tarballs = readdirSync(directory).filter((name) => name.endsWith('.tgz'));
  if (tarballs.length !== 1) {
    throw new Error(`Expected exactly one .tgz in ${directory}, found ${tarballs.length}.`);
  }
  const file = tarballs[0]!;
  const bytes = statSync(join(directory, file)).size;
  return { file, bytes, ok: bytes <= maxBytes };
}

if (import.meta.main) {
  // Where the package job writes the tarball (PACKAGE_OUTPUT_DIR in ci.yml).
  const directory = resolve(import.meta.dir, '../..', 'artifacts');
  const result = checkPackedSize(directory);
  console.log(`${result.file}: ${result.bytes} bytes (budget ${MAX_PACKED_BYTES}).`);
  if (!result.ok) {
    console.error('The packed tarball is over its budget.');
    process.exit(1);
  }
}

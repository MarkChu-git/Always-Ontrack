/**
 * BUG-080..081: release-pipeline fixes, held for every workflow file and every
 * line in it rather than the one line that broke. The #85 and #87 fixes are
 * pinned in test/workflow-security.test.ts. See test/regressions/LEDGER.md.
 */
import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const WORKFLOWS = join(import.meta.dir, '..', '..', '.github', 'workflows');
const lines = readdirSync(WORKFLOWS)
  .filter((name) => /\.ya?ml$/.test(name))
  .flatMap((name) =>
    readFileSync(join(WORKFLOWS, name), 'utf8')
      .split('\n')
      .map((text, index) => ({ where: `${name}:${index + 1}`, text })),
  );

test('BUG-080 every npm publish names its tarball as a path npm cannot read as a git shorthand', () => {
  const publishes = lines.filter(({ text }) => /\bnpm publish\b/.test(text) && !/^\s*#/.test(text));
  assert.ok(
    publishes.length > 0,
    'the release workflow no longer publishes; update this regression',
  );
  for (const { where, text } of publishes) {
    // #46: `artifacts/<pkg>.tgz` parsed as github:artifacts/<pkg>.tgz and failed with exit 128.
    const target = /\bnpm publish\s+(?:--\S+\s+)*"?([^\s"]+)/.exec(text)?.[1];
    assert.ok(target, `${where}: npm publish without an explicit tarball`);
    assert.match(
      target,
      /^(?:\.\.?\/|\/|\$\{?(?:GITHUB_WORKSPACE|RUNNER_TEMP)\b)/,
      `${where}: ${target}`,
    );
  }
});

test('BUG-081 no workflow step can reach the production OnTrack API', () => {
  for (const { where, text } of lines) {
    if (/^\s*#/.test(text)) continue;
    // #52: `auth-method --help` executed the command; a WAF rate limit failed the release.
    assert.doesNotMatch(text, /\bauth-method\b/, where);
    assert.doesNotMatch(text, /ontrack\.infotech\.monash\.edu/i, where);
  }
});

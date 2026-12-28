import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'bun:test';

import { dirtyPaths } from '../scripts/ci/check-clean-tree.js';
import { anchorsOf, findBrokenLinks, headingAnchor } from '../scripts/ci/check-doc-links.js';
import {
  ALLOWED_LICENSES,
  collectProductionLicenses,
  isAllowedLicense,
} from '../scripts/ci/check-licenses.js';
import { MAX_PACKED_BYTES, checkPackedSize } from '../scripts/ci/check-package-size.js';
import { diffTrees, hashTree } from '../scripts/ci/check-reproducible-build.js';
import { missingFromSbom, sbomComponents } from '../scripts/ci/check-sbom.js';

async function withTemp<T>(run: (root: string) => Promise<T>): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), 'ontrack-ci-checks-'));
  try {
    return await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function writePackage(directory: string, manifest: object): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'package.json'), JSON.stringify(manifest));
}

/** The walk over a made-up project, without where each package was found. */
function licensesOf(root: string, bundled: readonly string[] = []) {
  return collectProductionLicenses(root, bundled).map(({ name, version, license }) => ({
    name,
    version,
    license,
  }));
}

test('a licence expression is allowed only when one of its choices is fully allowed', () => {
  assert.equal(isAllowedLicense('MIT'), true);
  assert.equal(isAllowedLicense('(MIT OR GPL-3.0-only)'), true);
  assert.equal(isAllowedLicense('MIT AND GPL-3.0-only'), false);
  assert.equal(isAllowedLicense('GPL-3.0-only'), false);
  assert.equal(isAllowedLicense('UNDECLARED'), false);
  assert.equal(isAllowedLicense(''), false);
  for (const license of ALLOWED_LICENSES) assert.equal(isAllowedLicense(license), true, license);
});

test('the licence walk covers transitive production packages and skips development ones', async () => {
  await withTemp(async (root) => {
    await writePackage(root, {
      dependencies: { direct: '1.0.0' },
      devDependencies: { tooling: '1.0.0' },
    });
    await writePackage(join(root, 'node_modules/direct'), {
      name: 'direct',
      version: '1.0.0',
      license: 'MIT',
      dependencies: { nested: '2.0.0' },
      optionalDependencies: { 'other-platform': '1.0.0' },
    });
    await writePackage(join(root, 'node_modules/direct/node_modules/nested'), {
      name: 'nested',
      version: '2.0.0',
      license: 'GPL-3.0-only',
    });
    await writePackage(join(root, 'node_modules/tooling'), {
      name: 'tooling',
      version: '1.0.0',
      license: 'GPL-3.0-only',
    });

    assert.deepEqual(licensesOf(root), [
      { name: 'direct', version: '1.0.0', license: 'MIT' },
      { name: 'nested', version: '2.0.0', license: 'GPL-3.0-only' },
    ]);
  });
});

test('the licence walk covers optional packages and what the TUI bundle contains', async () => {
  await withTemp(async (root) => {
    await writePackage(root, {
      optionalDependencies: { engine: '1.0.0', 'engine-for-elsewhere': '1.0.0' },
      devDependencies: { drawing: '1.0.0' },
    });
    for (const [name, manifest] of [
      ['engine', { license: 'MIT' }],
      ['drawing', { license: 'ISC', dependencies: { inner: '1.0.0' } }],
      ['inner', { license: 'MIT' }],
    ] as const) {
      await writePackage(join(root, 'node_modules', name), { name, version: '1.0.0', ...manifest });
    }
    assert.deepEqual(
      licensesOf(root, ['drawing']).map(({ name }) => name),
      ['drawing', 'engine', 'inner'],
    );
  });
});

test('a missing required production package is an error, a missing optional one is not', async () => {
  await withTemp(async (root) => {
    await writePackage(root, { dependencies: { absent: '1.0.0' } });
    assert.throws(() => licensesOf(root), /absent is not installed/);
  });
});

test('a package without a licence string is reported as undeclared', async () => {
  await withTemp(async (root) => {
    await writePackage(root, { dependencies: { legacy: '1.0.0' } });
    await writePackage(join(root, 'node_modules/legacy'), {
      name: 'legacy',
      version: '1.0.0',
      license: { type: 'MIT' },
    });
    assert.deepEqual(licensesOf(root), [
      { name: 'legacy', version: '1.0.0', license: 'UNDECLARED' },
    ]);
  });
});

test('every production package of this repository carries an allowed licence', () => {
  const findings = collectProductionLicenses(join(import.meta.dir, '..'));
  assert.ok(findings.length >= 5, String(findings.length));
  assert.deepEqual(
    findings.filter((finding) => !isAllowedLicense(finding.license)),
    [],
  );
});

test('heading anchors follow GitHub: lower case, punctuation dropped, repeats numbered', () => {
  assert.equal(headingAnchor('Agent usage: `call` & stream'), 'agent-usage-call--stream');
  assert.equal(headingAnchor('中文 标题'), '中文-标题');
  assert.deepEqual(
    [...anchorsOf('# Setup\n\n## Setup\n\n```\n# not a heading\n```\n<a id="custom"></a>\n')],
    ['setup', 'setup-1', 'custom'],
  );
});

test('the link check reports missing files and headings and ignores the web and code', async () => {
  await withTemp(async (root) => {
    await mkdir(join(root, 'docs'));
    await writeFile(join(root, 'docs/guide.md'), '# Guide\n\n## Install it\n');
    await writeFile(
      join(root, 'README.md'),
      [
        '[ok](docs/guide.md) [ok](docs/guide.md#install-it) [ok](#top) [web](https://example.com/x)',
        '[gone](docs/missing.md)',
        '[bad anchor](docs/guide.md#nope)',
        '`[in code](docs/nowhere.md)`',
        '```',
        '[fenced](docs/nowhere.md)',
        '```',
        '<img src="docs/logo.png">',
        '[outside](../escape.md)',
        '# Top',
      ].join('\n'),
    );
    assert.deepEqual(findBrokenLinks(root, ['README.md', 'docs/guide.md']), [
      { file: 'README.md', line: 2, target: 'docs/missing.md', reason: 'no such file' },
      { file: 'README.md', line: 3, target: 'docs/guide.md#nope', reason: 'no such heading' },
      { file: 'README.md', line: 8, target: 'docs/logo.png', reason: 'no such file' },
      { file: 'README.md', line: 9, target: '../escape.md', reason: 'no such file' },
    ]);
  });
});

test('two trees differ exactly where a file changed, appeared or vanished', async () => {
  await withTemp(async (root) => {
    for (const side of ['a', 'b']) {
      await mkdir(join(root, side, 'lib'), { recursive: true });
      await writeFile(join(root, side, 'cli.js'), 'same');
      await writeFile(join(root, side, 'lib/x.js'), side);
    }
    await writeFile(join(root, 'a/only-a.js'), '');
    const first = hashTree(join(root, 'a'));
    assert.deepEqual([...first.keys()], ['cli.js', join('lib', 'x.js'), 'only-a.js']);
    assert.deepEqual(diffTrees(first, hashTree(join(root, 'b'))), [
      join('lib', 'x.js'),
      'only-a.js',
    ]);
    assert.deepEqual(diffTrees(first, hashTree(join(root, 'a'))), []);
  });
});

test('the packed size check needs exactly one tarball and compares it with the budget', async () => {
  await withTemp(async (root) => {
    assert.throws(() => checkPackedSize(root), /found 0/);
    await writeFile(join(root, 'ontrack-cli-1.0.0.tgz'), 'x'.repeat(10));
    assert.deepEqual(checkPackedSize(root, 10), {
      file: 'ontrack-cli-1.0.0.tgz',
      bytes: 10,
      ok: true,
    });
    assert.equal(checkPackedSize(root, 9).ok, false);
    assert.equal(checkPackedSize(root).ok, true);
    await writeFile(join(root, 'second.tgz'), '');
    assert.throws(() => checkPackedSize(root), /found 2/);
  });
  assert.ok(MAX_PACKED_BYTES <= 400_000);
});

test('a changed checkout lists each path that git reports', () => {
  assert.deepEqual(dirtyPaths(''), []);
  assert.deepEqual(dirtyPaths(' M src/cli.ts\n?? new file.txt\n'), ['src/cli.ts', 'new file.txt']);
});

test('a bill of materials must list every production package at its installed version', () => {
  const document = {
    bomFormat: 'CycloneDX',
    components: [
      { name: 'zod', version: '4.6.7' },
      { group: '@zenbu-labs', name: 'pixel', version: '0.5.0' },
      { name: '@zenbu-labs/pixel-native-linux-x64', version: '0.5.0' },
      { name: 'unversioned' },
    ],
  };
  assert.deepEqual(
    [...sbomComponents(document)],
    ['zod@4.6.7', '@zenbu-labs/pixel@0.5.0', '@zenbu-labs/pixel-native-linux-x64@0.5.0'],
  );
  assert.deepEqual(
    missingFromSbom(document, [
      { name: 'zod', version: '4.6.7' },
      { name: '@zenbu-labs/pixel', version: '0.5.0' },
      { name: 'zod', version: '4.0.0' },
      { name: 'react', version: '19.3.0' },
    ]),
    ['zod@4.0.0', 'react@19.3.0'],
  );
  assert.throws(() => sbomComponents({ components: [] }), /Not a CycloneDX document/);
  assert.throws(() => sbomComponents({ bomFormat: 'CycloneDX' }), /Not a CycloneDX document/);
});

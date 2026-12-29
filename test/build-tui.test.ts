import { expect, test } from 'bun:test';
import { bundleTui, licenseNotice, packagesIn } from '../scripts/build-tui.ts';

test('packages are named once, by the innermost node_modules they came from', () => {
  expect(
    packagesIn([
      'src/tui/app.tsx',
      'node_modules/lucide/dist/a.js',
      'node_modules/lucide/dist/b.js',
      'node_modules\\@zenbu-labs\\pixel\\dist\\core.js',
      'node_modules/@zenbu-labs/pixel/node_modules/scheduler/index.js',
    ]),
  ).toEqual(['@zenbu-labs/pixel', 'lucide', 'scheduler']);
});

test('a bundled package without a licence text stops the build', async () => {
  const packages = [{ name: 'nameless', directory: '/nowhere/nameless' }];
  expect(licenseNotice(packages)).rejects.toThrow('ENOENT');
});

test('the bundle carries its licences and leaves out what an installation brings', async () => {
  const bundle = await bundleTui();
  for (const owner of [
    'Copyright 2026 Zenbu Labs, Inc.',
    'Lucide Icons and Contributors',
    'Meta Platforms, Inc.',
  ]) {
    expect(bundle).toContain(owner);
  }
  // An import of React would need it installed next to the bundle.
  expect(bundle).not.toMatch(/(?:from|require\w*\() ?"react/u);
  for (const platform of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64']) {
    expect(bundle).toContain(`__require("@zenbu-labs/pixel-native-${platform}/pixel.node")`);
  }
  // React's development build writes warnings to the terminal the TUI is drawing on.
  expect(bundle).not.toContain('.development.js');
  expect(bundle).not.toContain(process.cwd());
});

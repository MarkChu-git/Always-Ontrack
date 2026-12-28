import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { nativeBuildCommand, nativeBuildEnvironment } from '../scripts/build-native.ts';

test('the native build ignores module paths and runtime flags of the build machine', () => {
  const source = {
    PATH: '/bin',
    NODE_PATH: '/opt/modules',
    NODE_OPTIONS: '--require /opt/preload.js',
    BUN_OPTIONS: '--smol',
  };
  assert.deepEqual(nativeBuildEnvironment(source), { PATH: '/bin' });
  assert.equal(source.NODE_PATH, '/opt/modules');
});

test('the native build leaves out the Vite toolchain and the engines of other platforms', () => {
  assert.deepEqual(nativeBuildCommand('dist/cli.js', 'native/ontrack', 'linux-x64').slice(1), [
    'compile',
    '--external',
    'vite',
    '--external',
    'jiti',
    '--external',
    '@zenbu-labs/pixel-native-darwin-arm64',
    '--external',
    '@zenbu-labs/pixel-native-darwin-x64',
    '--external',
    '@zenbu-labs/pixel-native-linux-arm64',
    '--outfile',
    'native/ontrack',
    'dist/cli.js',
  ]);
});

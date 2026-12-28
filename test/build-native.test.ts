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

test('the native build compiles ahead of time and leaves the Vite toolchain out', () => {
  assert.deepEqual(nativeBuildCommand('dist/cli.js', 'native/ontrack').slice(1), [
    'compile',
    '--external',
    'vite',
    '--external',
    'jiti',
    '--outfile',
    'native/ontrack',
    'dist/cli.js',
  ]);
});

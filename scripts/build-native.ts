/**
 * Compile the built CLI (`dist/cli.js`) ahead of time into one executable that
 * runs without Bun or node_modules: `native/ontrack` (`ontrack.exe` on Windows).
 *
 * `bun compile` builds only for the machine it runs on, so each platform needs
 * its own build. The output stays out of `dist/`, which npm publishes.
 */
import { mkdir, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { readManifest } from './ci/check-licenses.ts';

export const NATIVE_CLI_PATH = resolve(
  import.meta.dir,
  '../native',
  process.platform === 'win32' ? 'ontrack.exe' : 'ontrack',
);

/**
 * Optional requires inside playwright-core's component-testing code. The CLI
 * never reaches them, and bundling them adds the whole Vite toolchain.
 */
const UNUSED_PACKAGES = ['vite', 'jiti'] as const;

/** The TUI's drawing engine for other platforms. This machine's own goes inside. */
function otherEngines(platform: string): string[] {
  const { optionalDependencies = {} } = readManifest(resolve(import.meta.dir, '..'));
  return Object.keys(optionalDependencies).filter((name) => !name.endsWith(platform));
}

/** Variables that can add this machine's modules or runtime flags to the build. */
const AMBIENT_VARIABLES = ['NODE_PATH', 'NODE_OPTIONS', 'BUN_OPTIONS'] as const;

export function nativeBuildCommand(
  entry: string,
  outfile: string,
  platform = `${process.platform}-${process.arch}`,
): string[] {
  return [
    process.execPath,
    'compile',
    ...[...UNUSED_PACKAGES, ...otherEngines(platform)].flatMap((name) => ['--external', name]),
    '--outfile',
    outfile,
    entry,
  ];
}

export function nativeBuildEnvironment(
  source: Readonly<Record<string, string | undefined>>,
): Record<string, string | undefined> {
  const env = { ...source };
  for (const name of AMBIENT_VARIABLES) delete env[name];
  return env;
}

if (import.meta.main) {
  await mkdir(dirname(NATIVE_CLI_PATH), { recursive: true });
  const child = Bun.spawn(
    nativeBuildCommand(resolve(import.meta.dir, '../dist/cli.js'), NATIVE_CLI_PATH),
    { env: nativeBuildEnvironment(process.env), stdout: 'pipe', stderr: 'pipe' },
  );
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  // The compiler warns about optional dependencies of dependencies on every
  // build, so its report is only worth reading when it fails or on request.
  if (exitCode !== 0 || process.argv.includes('--verbose')) console.error(stdout + stderr);
  if (exitCode !== 0) process.exit(exitCode);
  const megabytes = (await stat(NATIVE_CLI_PATH)).size / 1_000_000;
  console.log(`Compiled ${NATIVE_CLI_PATH} (${megabytes.toFixed(0)} MB).`);
}

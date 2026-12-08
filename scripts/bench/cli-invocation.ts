/**
 * Cost of one CLI invocation in tests: in-process harness vs a real subprocess.
 * Run: bun scripts/bench/cli-invocation.ts   (prints median and range per side)
 * Both sides run the same offline command and must return the same output.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCli, runCliSubprocess, type CliResult } from '../../test/support/cli.js';

const ARGS = ['capabilities', '--output', 'agent-json'];
const ROUNDS = 7;
const CALLS = 20;

const home = await mkdtemp(join(tmpdir(), 'ontrack-bench-'));
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]!;

async function round(run: () => Promise<CliResult>, expected: string): Promise<number> {
  const started = performance.now();
  for (let call = 0; call < CALLS; call += 1) {
    const result = await run();
    if (
      result.exitCode !== 0 ||
      result.stdout.replace(/"request_id":\s*"[^"]+"/, '') !== expected
    ) {
      throw new Error(`unexpected CLI result (exit ${result.exitCode})`);
    }
  }
  return (performance.now() - started) / CALLS;
}

try {
  const reference = await runCliSubprocess(ARGS, { home });
  const expected = reference.stdout.replace(/"request_id":\s*"[^"]+"/, '');
  await runCli(ARGS, { home }); // load the module graph once, outside the timed region
  const inProcess: number[] = [];
  const subprocess: number[] = [];
  for (let index = 0; index < ROUNDS; index += 1) {
    // Alternate the sides so drift and noise fall on both.
    inProcess.push(await round(() => runCli(ARGS, { home }), expected));
    subprocess.push(await round(() => runCliSubprocess(ARGS, { home }), expected));
  }
  const report = (label: string, values: number[]): string =>
    `${label}: median ${median(values).toFixed(2)} ms/call, range ${Math.min(...values).toFixed(2)}-${Math.max(...values).toFixed(2)} (${ROUNDS} rounds x ${CALLS} calls, 0 errors)`;
  console.log(report('in-process', inProcess));
  console.log(report('subprocess', subprocess));
  console.log(`ratio: ${(median(subprocess) / median(inProcess)).toFixed(0)}x`);
} finally {
  await rm(home, { recursive: true, force: true });
}

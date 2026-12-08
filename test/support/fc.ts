import fc from 'fast-check';

/** One seed for every property, so a failure reproduces from the test name alone. */
export const FC_SEED = Number(process.env.FC_SEED ?? 20261207);

const BASE_RUNS = Math.max(1, Number(process.env.FC_NUM_RUNS ?? 100));

/** Runs for a property; `scale` < 1 keeps I/O-heavy properties inside the time budget. */
export function fcRuns(scale = 1): number {
  return Math.max(1, Math.ceil(BASE_RUNS * scale));
}

/** Shared fast-check parameters: fixed seed, FC_NUM_RUNS (default 100) scaled per property. */
export function fcConfig<T>(
  overrides: fc.Parameters<T> & { scale?: number } = {},
): fc.Parameters<T> {
  const { scale, ...parameters } = overrides;
  return { seed: FC_SEED, numRuns: fcRuns(scale), ...parameters };
}

export { fc };

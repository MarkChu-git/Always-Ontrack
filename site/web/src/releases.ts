import type { Release } from '@site/ui/lib/releases';
import { fetchReleases } from '@site/ui/lib/releases';
import { createServerFn } from '@tanstack/react-start';

import built from './releases.json';

/** Cloudflare keeps GitHub's answer for ten minutes, for every visitor of a region. */
const CACHED = { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 600, '300-599': 0 } } };

/** Everything published on GitHub up to now, or what was there at the last build. */
export const getReleases = createServerFn().handler(async (): Promise<Release[]> => {
  try {
    return await fetchReleases(process.env['RELEASES_TOKEN'], {
      ...(CACHED as RequestInit),
      signal: AbortSignal.timeout(2500),
    });
  } catch (error) {
    console.warn('releases:', error);
    return built as Release[];
  }
});

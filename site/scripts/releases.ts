/**
 * Keeps today's releases with the build, for visitors who come when GitHub does
 * not answer. A build that cannot read them fails.
 */
import { fetchReleases } from '../ui/src/lib/releases.ts';

const releases = await fetchReleases(process.env['RELEASES_TOKEN']);
await Bun.write(new URL('../web/src/releases.json', import.meta.url), JSON.stringify(releases));
console.log(`${releases.length} releases, the last is ${releases[0]!.version}`);

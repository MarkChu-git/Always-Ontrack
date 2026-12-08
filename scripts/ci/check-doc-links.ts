/**
 * Every relative link in the tracked Markdown files must point at a file that
 * exists, and a `#fragment` into a Markdown file must match one of its
 * headings. Links to the web are not fetched: that would make CI depend on
 * other people's servers.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export interface BrokenLink {
  readonly file: string;
  readonly line: number;
  readonly target: string;
  readonly reason: string;
}

/** GitHub's heading anchor: lower case, punctuation dropped, spaces to hyphens. */
export function headingAnchor(heading: string): string {
  // Inline HTML is dropped whole. Removing one tag can join the pieces of
  // another, so repeat until nothing is left to remove.
  let text = heading.trim().toLowerCase();
  for (let previous = ''; previous !== text;) {
    previous = text;
    text = text.replace(/<[^>]+>/gu, '');
  }
  return text
    .replace(/[`*_]/gu, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/gu, '-');
}

function withoutCode(markdown: string): string[] {
  let fenced = false;
  return markdown.split('\n').map((line) => {
    if (/^\s*(```|~~~)/u.test(line)) {
      fenced = !fenced;
      return '';
    }
    return fenced ? '' : line.replace(/`[^`]*`/gu, '');
  });
}

export function anchorsOf(markdown: string): Set<string> {
  const anchors = new Set<string>();
  const used = new Map<string, number>();
  for (const line of withoutCode(markdown)) {
    const heading = /^#{1,6}\s+(.*?)\s*#*$/u.exec(line);
    if (heading) {
      const base = headingAnchor(heading[1]!);
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      anchors.add(count === 0 ? base : `${base}-${count}`);
    }
    for (const explicit of line.matchAll(/<a\s+(?:name|id)="([^"]+)"/gu)) anchors.add(explicit[1]!);
  }
  return anchors;
}

export function findBrokenLinks(root: string, files: readonly string[]): BrokenLink[] {
  const broken: BrokenLink[] = [];
  for (const file of files) {
    const lines = withoutCode(readFileSync(join(root, file), 'utf8'));
    lines.forEach((line, index) => {
      const targets = [
        ...[...line.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/gu)].map(
          (found) => found[1]!,
        ),
        ...[...line.matchAll(/(?:src|href)="([^"]+)"/gu)].map((found) => found[1]!),
      ];
      for (const target of targets) {
        if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu.test(target)) continue;
        const [path = '', fragment] = target.split('#', 2);
        const resolved =
          path === '' ? join(root, file) : resolve(root, dirname(file), decodeURIComponent(path));
        const report = (reason: string): void => {
          broken.push({ file, line: index + 1, target, reason });
        };
        if (!resolved.startsWith(root) || !existsSync(resolved)) {
          report('no such file');
          continue;
        }
        if (fragment && statSync(resolved).isFile() && resolved.endsWith('.md')) {
          const anchors = anchorsOf(readFileSync(resolved, 'utf8'));
          if (!anchors.has(decodeURIComponent(fragment).toLowerCase())) report('no such heading');
        }
      }
    });
  }
  return broken;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, '../..');
  const listed = Bun.spawn(['git', 'ls-files', '-z', '*.md'], { cwd: root, stdout: 'pipe' });
  const files = (await new Response(listed.stdout).text()).split('\0').filter(Boolean);
  await listed.exited;
  const broken = findBrokenLinks(root, files);
  console.log(`${files.length} Markdown files checked.`);
  for (const link of broken) {
    console.error(`${link.file}:${link.line}: ${link.target} (${link.reason})`);
  }
  if (broken.length > 0) process.exit(1);
}

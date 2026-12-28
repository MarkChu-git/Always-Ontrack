/** The guides in docs/, as pages. They are written once, in the repository. */
import { read } from '@site/ui/lib/repo';
import { GUIDES, REPO_URL, type Guide } from '@site/ui/lib/site';

/** Sections of the README that make the first page. */
const START = ['Installation', 'Quick start', 'Use it with your coding agent', 'Environment variables'];

export function sections(markdown: string, names: readonly string[]): string {
  const parts = markdown.split(/^(?=## )/mu);
  return names
    .map((name) => {
      const part = parts.find((one) => one.startsWith(`## ${name}\n`));
      if (!part) throw new Error(`README.md: no section "${name}"`);
      return part.trim();
    })
    .join('\n\n');
}

/** Links between the files become links between the pages; the rest go to GitHub. */
export function relink(markdown: string, source: string): string {
  const folder = source.includes('/') ? source.replace(/[^/]+$/u, '') : '';
  let fenced = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (/^\s*(?:```|~~~)/u.test(line)) fenced = !fenced;
      if (fenced) return line;
      return line.replace(
        /\]\((?!https?:|#|mailto:)([^)\s#]+)(#[^)\s]*)?\)/gu,
        (_, path: string, hash = '') => {
          const file = new URL(path, `file:///${folder}`).pathname.slice(1);
          const page = GUIDES.find((guide) => guide.source === file && guide.slug !== 'start');
          return page ? `](/docs/${page.slug}/${hash})` : `](${REPO_URL}/blob/master/${file}${hash})`;
        },
      );
    })
    .join('\n');
}

export function guideMarkdown(guide: Guide): string {
  const raw = read(guide.source);
  const text =
    guide.slug === 'start'
      ? // The folded table is the whole of its section here.
        sections(raw, START).replace(/^<\/?details>\n?|^<summary>.*<\/summary>\n?/gmu, '')
      : // The page has the title, and a way back of its own.
        raw.replace(/^# .+\n+(?:[←<].+\n+)?/u, '');
  return relink(text, guide.source);
}

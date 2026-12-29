/**
 * The changelog is the list of GitHub Releases. The site reads it when a page is
 * asked for, so a published release is there within minutes and nobody edits a
 * page after one.
 *
 * Generated notes list every pull request. Readers get the ones that change what
 * they use: `feat:` and `fix:`, without those about how the project is built. A
 * handwritten "## Highlights" or "## Breaking…" section is shown as well.
 */
import { REPO } from './site.ts';

export interface Change {
  kind: 'new' | 'fixed';
  text: string;
  pull: string | null;
}
export interface Paragraph {
  heading: boolean;
  text: string;
}
export interface Release {
  version: string;
  date: string;
  url: string;
  changes: Change[];
  /** What somebody wrote for readers, by paragraph. The first may be a heading. */
  lead: Paragraph[];
}
export interface GitHubRelease {
  tag_name: string;
  published_at: string | null;
  html_url: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
}

const INTERNAL_SCOPE = /^(?:ci|cd|deps(?:-dev)?|release|test|tests|docs|build|site|formal)$/iu;
const INTERNAL_TEXT =
  /\b(?:CI|CI\/CD|poster|TLA\+?|Lean(?: \d)?|LemmaScript|invariants?|release jobs|bun audit|coverage)\b|F\*/u;

export function parseChange(line: string): Change | null {
  const match =
    /^[*-]\s+(feat|fix)(?:\(([^)]+)\))?!?:\s+(.+?)(?:\s+by\s+@\S+\s+in\s+(https:\/\/\S+))?$/u.exec(
      line.trim(),
    );
  if (!match) return null;
  const [, type, scope, raw, pull] = match;
  if ((scope && INTERNAL_SCOPE.test(scope)) || INTERNAL_TEXT.test(raw!)) return null;
  const text = raw!
    .replace(/\s*\((?:phase \d+|#\d+)\)/gu, '')
    .replace(/,?\s*v\d+\.\d+\.\d+$/u, '')
    .replace(/(\d) %/gu, '$1%')
    .trim();
  return {
    kind: type === 'feat' ? 'new' : 'fixed',
    text: text.charAt(0).toUpperCase() + text.slice(1),
    pull: pull ?? null,
  };
}

/** The sections written for readers. The generated list, code and the rest stay on GitHub. */
export function parseLead(body: string): Paragraph[] {
  return body
    .split(/^(?=## )/mu)
    .filter((section) => /^## (?:Highlights|Breaking)\b/iu.test(section))
    .flatMap((section) => section.replace(/^```[\s\S]*?^```$/gmu, '').split(/\n{2,}/u))
    .map((paragraph) => ({
      heading: paragraph.startsWith('## '),
      text: paragraph.replace(/^## |\*\*/gu, '').replace(/\s*\n\s*/gu, ' ').trim().replace(/:$/u, '.'),
    }))
    .filter(({ heading, text }) => text && !(heading && text === 'Highlights'));
}

export function parseRelease(release: GitHubRelease): Release {
  const body = (release.body ?? '').replace(/\r\n/gu, '\n');
  return {
    version: release.tag_name.replace(/^v/u, ''),
    date: (release.published_at ?? '').slice(0, 10),
    url: release.html_url,
    changes: body
      .split('\n')
      .map(parseChange)
      .filter((change) => change !== null)
      .toSorted((a, b) => Number(b.kind === 'new') - Number(a.kind === 'new')),
    lead: parseLead(body),
  };
}

/** What a release brought, in a few lines. Without a `feat:` or `fix:`, what somebody wrote about it. */
export const inShort = ({ changes, lead }: Release): string[] =>
  (changes.length > 0 ? changes : lead.filter(({ heading }) => !heading)).slice(0, 3).map(({ text }) => text);

/** Newest first. Throws when GitHub does not answer: an empty changelog must never be shown as one. */
export async function fetchReleases(token?: string, init?: RequestInit): Promise<Release[]> {
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'always-ontrack-site',
      ...(token && { authorization: `Bearer ${token}` }),
    },
  });
  if (!response.ok) throw new Error(`GitHub Releases answered ${response.status}`);
  const all = ((await response.json()) as GitHubRelease[])
    .filter((release) => !release.draft && !release.prerelease)
    .map(parseRelease);
  if (all.length === 0) throw new Error('GitHub lists no release');
  return all;
}

export const longDate = (date: string): string =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

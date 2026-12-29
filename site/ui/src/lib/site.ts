export const NAME = 'Always Ontrack';
/** Where the site is. The Worker answers at this name, and links that need all of an address start with it. */
export const HOST = 'ontrack.hanyang.app';
/** What every page lies on, in light and in dark. */
export const PAPER = { light: '#fcfcfd', dark: '#08090a' };
export const SITE_URL = `https://${HOST}`;
export const REPO = 'MarkChu-git/Always-Ontrack';
export const REPO_URL = `https://github.com/${REPO}`;
export const INSTALL = 'bun add --global ontrack-cli';
export const DESCRIPTION =
  'Read tasks, follow feedback and submit work to Monash OnTrack from the terminal, by hand or through an agent.';

/** A page of the docs. Its text is docs/src/content/<slug>.mdx. */
export interface DocsPage {
  slug: string;
  title: string;
  /** For search, link previews and the list agents read. Pages show it only where they lead to another. */
  summary: string;
}
/** All of them, in reading order. */
export const DOCS: readonly { group: string; pages: readonly DocsPage[] }[] = [
  {
    group: 'Start',
    pages: [
      { slug: 'start', title: 'Get started', summary: 'Install, sign in and open your tasks.' },
      { slug: 'sign-in', title: 'Sign in', summary: 'With a browser or in the terminal, and how to stay signed in.' },
    ],
  },
  {
    group: 'Everyday',
    pages: [
      { slug: 'app', title: 'Full-screen app', summary: 'Your tasks on one screen, and the keys that move you around.' },
      { slug: 'tasks', title: 'Tasks and dates', summary: 'Find a task, read it, change its status and plan your dates.' },
      { slug: 'feedback', title: 'Feedback', summary: 'Read what your tutor wrote, and see new comments as they arrive.' },
      { slug: 'files', title: 'Downloads', summary: 'Task sheets, resources and the PDF of what you handed in.' },
      { slug: 'submit', title: 'Hand in work', summary: 'Check an upload first, then send it once.' },
    ],
  },
  {
    group: 'Agents',
    pages: [
      { slug: 'agents', title: 'Set up your agent', summary: 'One message to paste, and what to ask for next.' },
      { slug: 'agent-calls', title: 'Calls and output', summary: 'JSON in, JSON out, and how to keep it short.' },
      { slug: 'agent-writes', title: 'Writes and sign-in', summary: 'What an agent may change, and when it needs you.' },
    ],
  },
  {
    group: 'Reference',
    pages: [
      { slug: 'commands', title: 'Commands', summary: 'Every command and its options.' },
      { slug: 'agent-commands', title: 'Agent commands', summary: 'What ontrack agent call takes and returns.' },
      { slug: 'settings', title: 'Settings and files', summary: 'Environment variables, and what is kept on your machine.' },
      { slug: 'troubleshooting', title: 'Troubleshooting', summary: 'What an error means and how to get past it.' },
    ],
  },
];
export const DOCS_PAGES = DOCS.flatMap(({ pages }) => pages);
export const docsPath = (slug: string) => `/docs/${slug}/`;
/** The same page as plain Markdown. */
export const markdownPath = (slug: string) => `/docs/${slug}.md`;
export const pageOf = (slug: string): DocsPage => {
  const page = DOCS_PAGES.find((one) => one.slug === slug);
  if (!page) throw new Error(`ui/src/lib/site.ts has no page "${slug}"`);
  return page;
};

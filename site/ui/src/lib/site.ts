export const NAME = 'Always Ontrack';
/** Where the site is. The Worker answers at this name, and links that need all of an address start with it. */
export const HOST = 'ontrack.hanyang.app';
export const SITE_URL = `https://${HOST}`;
export const REPO = 'MarkChu-git/Always-Ontrack';
export const REPO_URL = `https://github.com/${REPO}`;
export const INSTALL = 'bun add --global ontrack-cli';
export const DESCRIPTION =
  'Read tasks, follow feedback and submit work to Monash OnTrack from the terminal, by hand or through an agent.';

/** The guides in docs/, which are pages under /docs. */
export interface Guide {
  slug: string;
  title: string;
  summary: string;
  source: string;
}
export const GUIDES: readonly Guide[] = [
  { slug: 'start', title: 'Get started', summary: 'Install, sign in and read your first task.', source: 'README.md' },
  { slug: 'workflows', title: 'Workflows', summary: 'From finding a task to handing it in, step by step.', source: 'docs/workflows.md' },
  { slug: 'commands', title: 'Commands', summary: 'Every command, and what to watch out for.', source: 'docs/commands.md' },
  { slug: 'sign-in', title: 'Sign in', summary: 'The ways to sign in, and what stays on your machine.', source: 'docs/authentication.md' },
  { slug: 'agents', title: 'Agents', summary: 'Let an agent read your tasks and act with your consent.', source: 'docs/agent-usage.md' },
  { slug: 'troubleshooting', title: 'Troubleshooting', summary: 'What an error means and how to get past it.', source: 'docs/troubleshooting.md' },
];

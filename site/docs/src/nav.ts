/** Every page of the docs, in reading order. */
import { agentCommands, type AgentCommand } from '@site/ui/lib/repo';
import { GUIDES } from '@site/ui/lib/site';

export interface Page {
  href: string;
  title: string;
}

export const PAGES: Page[] = [
  ...GUIDES.map(({ slug, title }) => ({ href: `/docs/${slug}/`, title })),
  { href: '/docs/agent-commands/', title: 'Agent commands' },
];

export const commands: AgentCommand[] = agentCommands();
export const anchor = (path: string) => path.replace(/\s+/gu, '-').toLowerCase();

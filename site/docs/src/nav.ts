import { agentCommands } from '@site/ui/lib/repo';
import { DOCS, docsPath } from '@site/ui/lib/site';

import { AGENT_COMMANDS } from './agent-commands';

/** Every page, in reading order. */
export const PAGES = DOCS.flatMap(({ pages }) => pages).map((page) => ({ ...page, href: docsPath(page.slug) }));
export const pageOf = (slug: string) => {
  const page = PAGES.find((one) => one.slug === slug);
  if (!page) throw new Error(`ui/src/lib/site.ts has no page "${slug}"`);
  return page;
};

/** What `ontrack agent list` lists, with what the docs say about each. */
export const commands = agentCommands().map((command) => {
  const words = AGENT_COMMANDS[command.path];
  if (!words) throw new Error(`docs/src/agent-commands.ts does not have ${command.path}`);
  const example = `ontrack agent ${command.policy.streaming ? 'stream' : 'call'} ${command.path} --input-json '${JSON.stringify(words.input)}'`;
  return { ...command, about: words.about, example };
});
export const anchor = (path: string) => path.replace(/[\s.]+/gu, '-').toLowerCase();

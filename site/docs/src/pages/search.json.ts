import { REPO_URL } from '@site/ui/lib/site';
import type { Entry } from '@site/ui/search';
import { getCollection, render } from 'astro:content';

import { COMMANDS } from '../commands';
import { anchor, commands, pageOf, PAGES } from '../nav';

/** What ⌘K looks through: pages, their parts with the words in them, and all commands. */
export async function GET(): Promise<Response> {
  const pages = await getCollection('docs');
  const parts = await Promise.all(
    pages.map(async (page): Promise<Entry[]> => {
      const { headings } = await render(page);
      const texts = (page.body ?? '').split(/^#{2,3} .+$/mu).slice(1);
      return headings
        .filter(({ depth }) => depth === 2 || depth === 3)
        .map(({ slug, text }, index) => ({
          id: `/docs/${page.id}/#${slug}`,
          label: text,
          group: pageOf(page.id).title,
          text: (texts[index] ?? '').replace(/<[^>]*>|[`*|[\]()#]+|\s+/gu, ' ').slice(0, 400),
        }));
    }),
  );
  const entries: Entry[] = [
    ...PAGES.map(({ href, title, summary }) => ({ id: href, label: title, group: '', text: summary })),
    { id: '/changelog', label: 'Changelog', group: '', text: 'releases versions new' },
    { id: REPO_URL, label: 'GitHub', group: '', text: 'source code issues' },
    ...parts.flat(),
    ...COMMANDS.flatMap(({ commands: group }) =>
      group.map(({ name, text, options }) => ({
        id: `/docs/commands/#${anchor(name)}`,
        label: name,
        group: 'Commands',
        text: `${text} ${options.map(({ flag }) => flag).join(' ')}`,
      })),
    ),
    ...commands.map(({ path, about }) => ({
      id: `/docs/agent-commands/#${anchor(path)}`,
      label: path,
      group: 'Agent commands',
      text: about,
    })),
  ];
  return Response.json(entries);
}

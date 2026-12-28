import { REPO_URL } from '@site/ui/lib/site';
import type { Entry } from '@site/ui/search';
import { getCollection, render } from 'astro:content';

import { anchor, commands, PAGES } from '../nav';

/** What ⌘K looks through: pages, their parts with the words in them, and the agent commands. */
export async function GET(): Promise<Response> {
  const guides = await getCollection('guides');
  const parts = await Promise.all(
    guides.map(async (guide): Promise<Entry[]> => {
      const { headings } = await render(guide);
      const texts = (guide.body ?? '').split(/^#{2,3} .+$/mu).slice(1);
      return headings
        .filter(({ depth }) => depth === 2 || depth === 3)
        .map(({ slug, text }, index) => ({
          id: `/docs/${guide.id}/#${slug}`,
          label: text,
          group: guide.data.title,
          text: (texts[index] ?? '').replace(/[`*|[\]()#]+|\s+/gu, ' ').slice(0, 400),
        }));
    }),
  );
  const entries: Entry[] = [
    ...PAGES.map(({ href, title, group }) => ({ id: href, label: title, group, text: '' })),
    { id: '/changelog', label: 'Changelog', group: 'Project', text: 'releases versions new' },
    { id: REPO_URL, label: 'GitHub', group: 'Project', text: 'source code issues' },
    ...parts.flat(),
    ...commands.map(({ path, description }) => ({
      id: `/docs/agent-commands/#${anchor(path)}`,
      label: path,
      group: 'Agent commands',
      text: description,
    })),
  ];
  return Response.json(entries);
}

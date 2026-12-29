import { GUIDES } from '@site/ui/lib/site';
import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';

import { guideMarkdown } from './guides';

const guides = defineCollection({
  loader: {
    name: 'guides',
    async load({ store, renderMarkdown, parseData }) {
      store.clear();
      for (const guide of GUIDES) {
        const body = guideMarkdown(guide);
        const data = await parseData({ id: guide.slug, data: { ...guide } });
        store.set({ id: guide.slug, data, body, rendered: await renderMarkdown(body) });
      }
    },
  },
  schema: z.object({ slug: z.string(), title: z.string(), summary: z.string(), source: z.string() }),
});

export const collections = { guides };

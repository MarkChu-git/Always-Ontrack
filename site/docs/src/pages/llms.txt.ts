import { DESCRIPTION, DOCS, INSTALL, markdownPath, NAME } from '@site/ui/lib/site';
import type { APIRoute } from 'astro';

/** https://llmstxt.org: the docs in a list an agent can follow. The build puts it at the root as well. */
export const GET: APIRoute = ({ site }) =>
  new Response(
    [
      `# ${NAME}`,
      `> ${DESCRIPTION}`,
      `Install with \`${INSTALL}\`. Discover commands with \`ontrack agent list\`.`,
      ...DOCS.flatMap(({ group, pages }) => [
        `## ${group}`,
        pages.map(({ slug, title, summary }) => `- [${title}](${new URL(markdownPath(slug), site)}): ${summary}`).join('\n'),
      ]),
    ].join('\n\n') + '\n',
    { headers: { 'content-type': 'text/plain; charset=utf-8' } },
  );

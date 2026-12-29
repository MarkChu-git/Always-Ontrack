import type { APIRoute } from 'astro';

import { markdownOf } from '../markdown';
import { PAGES } from '../nav';

// llms.txt used to list /docs/workflows.md.
export const getStaticPaths = () => [
  ...PAGES.map(({ slug }) => ({ params: { slug }, props: { page: slug } })),
  { params: { slug: 'workflows' }, props: { page: 'tasks' } },
];
export const GET: APIRoute<{ page: string }> = async ({ props }) =>
  new Response(await markdownOf(props.page), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });

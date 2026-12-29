import type { APIRoute } from 'astro';

import { markdownOf } from '../markdown';
import { PAGES } from '../nav';

export const getStaticPaths = () => PAGES.map(({ slug }) => ({ params: { slug } }));
export const GET: APIRoute = async ({ params }) =>
  new Response(await markdownOf(params['slug']!), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });

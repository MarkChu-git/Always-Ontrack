import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';

export const getStaticPaths = async () =>
  (await getCollection('guides')).map((guide) => ({ params: { slug: guide.id }, props: { guide } }));

/** The same page for an agent. */
export const GET: APIRoute = ({ props: { guide } }) =>
  new Response(`# ${guide.data.title}\n\n${guide.body}\n`, {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  });

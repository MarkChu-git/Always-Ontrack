import { Bar } from '@site/ui/bar';
import { Footer } from '@site/ui/footer';
import { DESCRIPTION, NAME } from '@site/ui/lib/site';
import { createFileRoute } from '@tanstack/react-router';

import { Bytes } from '../home/bytes';
import { Hero } from '../home/hero';
import { Pair } from '../home/pair';
import { Features, Install, News } from '../home/rest';
import { Split } from '../home/split';
import { Submit } from '../home/submit';
import { getReleases } from '../releases';

export const Route = createFileRoute('/')({
  // Releases without a change for readers are in the changelog.
  loader: async () => (await getReleases()).filter(({ changes }) => changes.length > 0).slice(0, 3),
  head: () => ({
    meta: [
      { title: `${NAME}: never miss a task again` },
      { name: 'description', content: DESCRIPTION },
      { property: 'og:title', content: 'Never miss a task again.' },
    ],
  }),
  component: Home,
});

function Home() {
  const news = Route.useLoaderData();
  return (
    <>
      <Bar />
      <main>
        <Hero latest={news[0]} />
        <Split />
        <Bytes />
        <Submit />
        <Pair />
        <Features />
        <News releases={news} />
        <Install />
      </main>
      <Footer />
    </>
  );
}

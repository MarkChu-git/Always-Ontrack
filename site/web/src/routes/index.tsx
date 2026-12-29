import { Bar } from '@site/ui/bar';
import { Footer } from '@site/ui/footer';
import { inShort } from '@site/ui/lib/releases';
import { DESCRIPTION, NAME, SITE_URL } from '@site/ui/lib/site';
import { createFileRoute } from '@tanstack/react-router';

import { Bytes } from '../home/bytes';
import { Hero } from '../home/hero';
import { Features, Install, News } from '../home/rest';
import { Split } from '../home/split';
import { Submit } from '../home/submit';
import { getReleases } from '../releases';

export const Route = createFileRoute('/')({
  loader: async () => {
    const releases = await getReleases();
    // Releases with nothing for readers are only in the changelog.
    return { latest: releases[0], news: releases.filter((release) => inShort(release).length > 0).slice(0, 3) };
  },
  head: () => ({
    meta: [
      { title: `${NAME}: never miss a task again` },
      { name: 'description', content: DESCRIPTION },
      { property: 'og:title', content: 'Never miss a task again.' },
    ],
    links: [{ rel: 'canonical', href: `${SITE_URL}/` }],
  }),
  component: Home,
});

function Home() {
  const { latest, news } = Route.useLoaderData();
  return (
    <>
      <Bar />
      <main>
        <Hero latest={latest} />
        <Split />
        <Bytes />
        <Submit />
        <Features />
        <News releases={news} />
        <Install />
      </main>
      <Footer />
    </>
  );
}

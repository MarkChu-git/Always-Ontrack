import geist from '@site/ui/geist';
import { DESCRIPTION, NAME, PAPER, SITE_URL } from '@site/ui/lib/site';
import { DRAW_STORED } from '@site/ui/mode';
import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router';

import css from '../style.css?url';

/** Pages of either app are fetched when a pointer comes near a link to them. */
const NEAR = JSON.stringify({
  prefetch: [{ where: { href_matches: '/*' }, eagerness: 'moderate' }],
});

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { property: 'og:site_name', content: NAME },
      { property: 'og:type', content: 'website' },
      { property: 'og:description', content: DESCRIPTION },
      { property: 'og:image', content: `${SITE_URL}/share.jpg` },
      { property: 'og:image:alt', content: 'Always Ontrack. Never miss a task again.' },
    ],
    links: [
      ...(import.meta.env.DEV ? [{ rel: 'stylesheet', href: '/virtual:stylex.css' }] : []),
      { rel: 'stylesheet', href: css },
      { rel: 'preload', href: geist, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'icon', href: '/icon.svg', type: 'image/svg+xml' },
    ],
  }),
  component: Root,
  notFoundComponent: () => (
    <main style={{ minHeight: '100svh', display: 'grid', placeContent: 'center', gap: '1rem', justifyItems: 'center' }}>
      <h1 style={{ fontSize: '2rem', fontWeight: 600, letterSpacing: '-0.03em' }}>Nothing at this address</h1>
      <a href="/" style={{ color: 'var(--color-text-secondary)' }}>
        Back to the start
      </a>
    </main>
  ),
});

function Root() {
  return (
    <html lang="en" data-astryx-theme="ontrack" suppressHydrationWarning>
      <head>
        <HeadContent />
        <meta name="theme-color" data-scheme="light" media="(prefers-color-scheme: light)" content={PAPER.light} suppressHydrationWarning />
        <meta name="theme-color" data-scheme="dark" media="(prefers-color-scheme: dark)" content={PAPER.dark} suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: DRAW_STORED }} />
        <script type="speculationrules" dangerouslySetInnerHTML={{ __html: NEAR }} />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}

import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import stylex from '@stylexjs/unplugin';
import { defineConfig } from 'astro/config';

import { astryx } from '../ui/src/lib/astryx.ts';
import { SITE_URL } from '../ui/src/lib/site.ts';
import { code } from './src/code.ts';

export default defineConfig({
  site: SITE_URL,
  base: '/docs',
  trailingSlash: 'always',
  // Where a page used to be.
  redirects: { '/workflows': '/docs/tasks/' },
  // The Start app's assets are the site; these pages are the /docs folder in them.
  outDir: './dist',
  integrations: [mdx(), react(), sitemap({ customPages: [`${SITE_URL}/`, `${SITE_URL}/changelog`] })],
  devToolbar: { enabled: false },
  markdown: {
    shikiConfig: { theme: code.theme, transformers: [...code.transformers] },
  },
  vite: {
    plugins: [astryx(), stylex.vite({ useCSSLayers: true })],
    server: { fs: { allow: ['../..'] } },
  },
});

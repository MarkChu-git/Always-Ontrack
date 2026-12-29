import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import stylex from '@stylexjs/unplugin';
import { defineConfig } from 'astro/config';

import { astryx } from '../ui/src/lib/astryx.ts';
import { SITE_URL } from '../ui/src/lib/site.ts';

export default defineConfig({
  site: SITE_URL,
  base: '/docs',
  trailingSlash: 'always',
  // The Start app's assets are the site; these pages are the /docs folder in them.
  outDir: './dist',
  integrations: [react(), sitemap({ customPages: [`${SITE_URL}/`, `${SITE_URL}/changelog`] })],
  devToolbar: { enabled: false },
  markdown: {
    shikiConfig: {
      theme: 'css-variables',
      transformers: [
        {
          // Holds the copy button. Made here, because moving the code later draws it twice.
          root: (root) => ({
            type: 'root',
            children: [{ type: 'element', tagName: 'div', properties: { class: 'code' }, children: root.children as never[] }],
          }),
        },
      ],
    },
  },
  vite: {
    plugins: [astryx(), stylex.vite({ useCSSLayers: true })],
    server: { fs: { allow: ['../..'] } },
  },
});

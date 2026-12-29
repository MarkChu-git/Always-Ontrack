import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import stylex from '@stylexjs/unplugin';
import { defineConfig } from 'astro/config';

import { astryx } from '../ui/src/lib/astryx.ts';

const site = process.env['VITE_SITE_URL'] || 'http://localhost:4320';

export default defineConfig({
  site,
  base: '/docs',
  trailingSlash: 'always',
  // The Start app's assets are the site; these pages are the /docs folder in them.
  outDir: './dist',
  integrations: [react(), sitemap({ customPages: [`${site}/`, `${site}/changelog`] })],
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

import { cloudflare } from '@cloudflare/vite-plugin';
import stylex from '@stylexjs/unplugin';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

import { astryx, stylexOptions } from '../ui/src/lib/astryx.ts';
import { parseAgentMessage, parseFeatures, read } from '../ui/src/lib/repo.ts';

/** `virtual:product`: what the page says about the product, from the product's own files. */
const product = (): Plugin => {
  const id = 'virtual:product';
  return {
    name: 'product',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load(module) {
      if (module !== `\0${id}`) return;
      const facts = {
        features: parseFeatures(read('README.md')),
        agentMessage: parseAgentMessage(read('README.md')),
      };
      return Object.entries(facts)
        .map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};`)
        .join('\n');
    },
  };
};

export default defineConfig({
  plugins: [
    product(),
    astryx(),
    stylex.vite(stylexOptions),
    cloudflare({ viteEnvironment: { name: 'ssr' } }),
    tanstackStart(),
    react(),
  ],
  server: { proxy: { '/docs': 'http://localhost:4321' }, fs: { allow: ['../..'] } },
});

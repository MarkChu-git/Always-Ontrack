import { bindings, defineConfig } from 'cf/config';

import { HOST } from '../ui/src/lib/site.ts';

export default defineConfig(() => ({
  worker: {
    name: 'always-ontrack',
    // At one address only, or search engines would find everything twice.
    domains: [HOST],
    workersDev: false,
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: '@tanstack/react-start/server-entry',
    observability: { logs: { enabled: true } },
    env: {
      // Optional: more room at GitHub's API. A deployment fails without a secret it names.
      ...(process.env['WITH_RELEASES_TOKEN'] === 'true' && { RELEASES_TOKEN: bindings.secret() }),
    },
  },
}));

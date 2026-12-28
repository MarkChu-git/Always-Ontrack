import { bindings, defineConfig } from 'cf/config';

export default defineConfig(() => ({
  worker: {
    name: 'always-ontrack',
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

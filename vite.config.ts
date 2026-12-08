import { defineConfig } from 'vite-plus';

// Vite+ owns linting, formatting and type-aware checks. Tests still run on
// `bun test` and the package is still built with `tsc`.
export default defineConfig({
  lint: {
    ignorePatterns: ['dist/**', 'coverage/**', 'test/fixtures/**', 'formal/**', 'graphify-out/**'],
    options: {
      typeAware: true,
    },
    rules: {
      // Terminal and header sanitisers match control characters on purpose.
      'no-control-regex': 'off',
      // Text is cut by code point on purpose; grapheme clusters are handled where they matter.
      'typescript/no-misused-spread': 'off',
      // Values of type `unknown` are rendered for people; `[object Object]` is acceptable there.
      'typescript/no-base-to-string': 'off',
      // Injected dependencies are function-valued properties, not methods that read `this`.
      'typescript/unbound-method': 'off',
      // A result array is sized once and filled by index.
      'unicorn/no-new-array': 'off',
    },
    overrides: [
      {
        // `test()` and a synchronous `fc.assert` are typed as possibly returning a promise.
        files: ['test/**'],
        rules: { 'typescript/no-floating-promises': 'off' },
      },
      {
        // The OpenTUI test renderer types its settle helpers as synchronous; the awaits are needed.
        files: ['scripts/smoke-tui.tsx'],
        rules: { 'typescript/await-thenable': 'off' },
      },
    ],
  },
  fmt: {
    ignorePatterns: ['dist/**', 'coverage/**', 'test/fixtures/**', 'formal/**', 'graphify-out/**', '**/*.md'],
    singleQuote: true,
    semi: true,
    printWidth: 100,
  },
});

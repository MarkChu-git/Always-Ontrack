import { defineConfig } from 'vite-plus';

// Vite+ owns linting, formatting and type-aware checks. Tests still run on
// `bun test` and the package is still built with `tsc`.
export default defineConfig({
  lint: {
    // tools/semgrep/rules.ts is deliberately bad code: it is the test input for the Semgrep rules.
    ignorePatterns: [
      'dist/**',
      'coverage/**',
      'test/fixtures/**',
      'formal/**',
      'graphify-out/**',
      'tools/**',
      // The website is a workspace of its own, with its own checks (.github/workflows/site.yml).
      'site/**',
    ],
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
    // Formats the TypeScript this repository owns. Vendored skills are
    // hash-locked, workflows are read as text by tests, and proofs and
    // fixtures are compared byte for byte.
    ignorePatterns: [
      'dist/**',
      'coverage/**',
      'test/fixtures/**',
      'formal/**',
      'graphify-out/**',
      '.agents/**',
      '.claude/**',
      '.github/**',
      'tools/**',
      'site/**',
      'skills-lock.json',
      // Written by `bun run contract:accept`.
      'contracts/**',
      // Verified by LemmaScript: the generated proofs and their mutants are
      // tied to these sources line by line (scripts/formal/run-lemmascript.ts).
      'src/lib/command-input.ts',
      'src/lib/login-method.ts',
      'src/lib/session.ts',
      'src/lib/submission-lifecycle.ts',
      'src/lib/utils.ts',
      // Code scanning identifies an alert by the lines around it. These files
      // carry alerts that were already reviewed; reformatting them would bring
      // every one back as new.
      'src/lib/auto-login.ts',
      'src/lib/execution-journal.ts',
      'scripts/check-coverage.ts',
      '**/*.md',
    ],
    sortPackageJson: false,
    singleQuote: true,
    semi: true,
    printWidth: 100,
  },
});

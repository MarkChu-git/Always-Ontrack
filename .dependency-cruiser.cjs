/**
 * Architecture rules. `src/lib` is the agent-first core: it must stay usable
 * without the CLI entry point or the terminal UI. Tests and scripts are not
 * shipped, so nothing that ships may import them.
 *
 * The graph is read from `.depcruise/`, the JavaScript that
 * `scripts/ci/check-architecture.ts` compiles from `src/`: dependency-cruiser
 * cannot read TypeScript 7.0 sources itself.
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'A cycle makes load order matter and hides which module owns what.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'core-does-not-import-the-tui',
      severity: 'error',
      comment: 'src/lib is the core; src/tui composes it, never the other way round.',
      from: { path: '^\\.depcruise/lib/' },
      to: { path: '^\\.depcruise/tui/' },
    },
    {
      name: 'core-does-not-import-the-cli-entry',
      severity: 'error',
      comment: 'src/cli.ts is the entry point; a library module that imports it runs the CLI.',
      from: { path: '^\\.depcruise/lib/' },
      to: { path: '^\\.depcruise/cli\\.js$' },
    },
    {
      name: 'tui-does-not-import-the-cli-entry',
      severity: 'error',
      comment: 'The TUI and the CLI are two front ends over src/lib.',
      from: { path: '^\\.depcruise/tui/' },
      to: { path: '^\\.depcruise/cli\\.js$' },
    },
    {
      name: 'shipped-code-does-not-import-tests-or-scripts',
      severity: 'error',
      comment: 'Only dist/ is published; test/ and scripts/ are not in the package.',
      from: { path: '^\\.depcruise/' },
      to: { path: '^(test|scripts)/' },
    },
    {
      name: 'shipped-code-uses-only-production-dependencies',
      severity: 'error',
      comment: 'A devDependency is not installed for a user of the package.',
      from: { path: '^\\.depcruise/' },
      to: {
        dependencyTypes: ['npm-dev', 'npm-no-pkg', 'npm-unknown'],
        // scripts/build-tui.ts puts these inside dist/tui/index.js.
        pathNot: '^node_modules/(@zenbu-labs/pixel|lucide|react)/',
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
  },
};

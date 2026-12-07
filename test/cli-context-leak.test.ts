import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'bun:test';
import { getAgentOutputContext } from '../src/lib/agent-protocol.js';
import { CLI_TEST_MODE, runCli } from './support/cli.js';
import { cleanupTestHome, makeTestHome, type TestHome } from './support/temp-home.js';

let home: TestHome;
beforeAll(async () => {
  home = await makeTestHome();
});
afterAll(async () => {
  await cleanupTestHome(home);
});

// The Agent output context is module state. A run that set it used to leave
// it set, so the next thing in the same process that printed JSON got an
// Agent envelope it had not asked for. CI caught this as two unrelated tests
// failing after an agent-json run in an earlier file.
test.skipIf(CLI_TEST_MODE !== 'in-process')(
  'an in-process agent-json run leaves no output context behind',
  async () => {
    const result = await runCli(['units', '--output', 'agent-json'], {
      home: home.home,
      xdgConfigHome: home.xdgConfigHome,
    });
    assert.match(result.stdout, /"schema_version"/u);
    assert.equal(getAgentOutputContext(), undefined);
  },
);

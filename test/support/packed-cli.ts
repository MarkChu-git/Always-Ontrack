/** Stand-ins for the packed CLI, for the tests of the scripts that check it. */

/** Take single keys like the real screens do, and leave at the first one. */
export const leaveOnAnyKey = `
  process.stdin.setRawMode(true);
  process.stdin.once('data', () => {
    process.stdin.setRawMode(false);
    process.exit(0);
  });`;

/** Shows the sign-in screen, or the numbered launcher in a terminal that cannot show it. */
export const packedCliSource = `#!/usr/bin/env bun
if (process.argv.includes('--help')) {
  console.log('ontrack help works');
} else {
  ${leaveOnAnyKey}
  const dumb = process.env.TERM === 'dumb';
  process.stdout.write(dumb ? 'Select action number: ' : 'Sign\\x1b[1Cin\\n');
}`;

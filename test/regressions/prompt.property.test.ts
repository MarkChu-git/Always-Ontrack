/**
 * BUG-013..016 (#80, and BUG-016 found by this file): `prompt` on a stream that closes.
 * See test/regressions/LEDGER.md.
 */
import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { prompt } from '../../src/lib/utils.js';
import { fc, fcConfig } from '../support/fc.js';

const QUESTION = 'Paste the sign_in URL from your browser history: ';

function streams() {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  stdout.resume();
  return { stdin, stdout };
}

/** Settle or fail loudly: a prompt that hangs is the bug, not a slow test. */
async function settled(
  promise: Promise<string>,
): Promise<{ ok: true; value: string } | { ok: false; error: Error }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hang = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('prompt never settled')), 2_000);
  });
  try {
    return { ok: true, value: await Promise.race([promise, hang]) };
  } catch (error) {
    if (error instanceof Error && error.message === 'prompt never settled') throw error;
    return { ok: false, error: error as Error };
  } finally {
    clearTimeout(timer);
  }
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Text with no line break, the way one pasted answer looks. */
const lineText = fc
  .string({ maxLength: 40 })
  .map((text) =>
    [...text]
      .map((char) => (char.charCodeAt(0) < 0x20 || char.charCodeAt(0) >= 0x7f ? ' ' : char))
      .join(''),
  );

/** Split `text` at arbitrary points, the way a pipe delivers it. */
const chunked = (text: string) =>
  fc.array(fc.nat({ max: Math.max(0, text.length) }), { maxLength: 4 }).map((cuts) => {
    const points = [...new Set([0, ...cuts, text.length])].sort((a, b) => a - b);
    const chunks: string[] = [];
    for (let index = 1; index < points.length; index += 1) {
      chunks.push(text.slice(points[index - 1], points[index]));
    }
    return chunks.filter((chunk) => chunk.length > 0);
  });

test('BUG-013 a prompt whose input ends always settles: the first line, or an input-closed error', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc
        .record({
          answer: lineText,
          terminator: fc.constantFrom('\n', '\r\n', ''),
          rest: fc.constantFrom('', 'second line\n', 'tail'),
          yieldBetweenChunks: fc.boolean(),
        })
        .chain((input) =>
          chunked(`${input.answer}${input.terminator}${input.terminator ? input.rest : ''}`).map(
            (chunks) => ({
              ...input,
              chunks,
            }),
          ),
        ),
      async ({ answer, terminator, chunks, yieldBetweenChunks }) => {
        const io = streams();
        const pending = prompt(QUESTION, io);
        for (const chunk of chunks) {
          io.stdin.write(chunk);
          if (yieldBetweenChunks) await tick();
        }
        io.stdin.end();
        const outcome = await settled(pending);
        if (terminator !== '' || answer.length > 0) {
          // BUG-015: an unterminated last line is still the answer.
          assert.deepEqual(outcome, { ok: true, value: answer.trim() });
        } else {
          assert.equal(outcome.ok, false);
          assert.match(
            (outcome as { error: Error }).error.message,
            /Input closed before "Paste the sign_in URL/,
          );
        }
      },
    ),
    fcConfig({
      examples: [
        // #80: stdin at EOF with no answer exited 0 mid-command.
        [{ answer: '', terminator: '', rest: '', chunks: [], yieldBetweenChunks: false }],
        // #80 follow-up: `printf '%s' "$URL" | ontrack login` dropped the URL.
        [
          {
            answer: 'https://ontrack.example/sign_in?authToken=t&username=u',
            terminator: '',
            rest: '',
            chunks: ['https://ontrack.example/sign_in?authToken=t&username=u'],
            yieldBetweenChunks: false,
          },
        ],
      ],
    }),
  );
});

test('BUG-014/016 every prompt after the input ended rejects at once, however many are asked', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.constantFrom('Monash username: ', 'Password: ', 'Choose method [1]: '), {
        minLength: 1,
        maxLength: 4,
      }),
      fc.boolean(),
      async (questions, destroyInstead) => {
        const io = streams();
        const first = prompt(QUESTION, io);
        if (destroyInstead) io.stdin.destroy();
        else io.stdin.end();
        assert.equal((await settled(first)).ok, false);
        for (const question of questions) {
          const outcome = await settled(prompt(question, io));
          assert.equal(outcome.ok, false);
          const label = question.trim().replace(/:$/, '');
          assert.ok(
            (outcome as { error: Error }).error.message.includes(`Input closed before "${label}"`),
            (outcome as { error: Error }).error.message,
          );
        }
      },
    ),
    fcConfig({ examples: [[['Password: '], false]] }),
  );
});

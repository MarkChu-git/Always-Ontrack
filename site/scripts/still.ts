/**
 * Takes the still pictures of the mark in web/public/mark/, with the shader the page draws it with.
 * Run after a change to ui/src/mark.ts: bun site/scripts/still.ts
 *
 * Each is 2.6 marks wide, with the ground 0.55 marks above its lower edge; web/src/home/mark.tsx
 * places it by the same numbers.
 */
import { fileURLToPath } from 'node:url';

import { PAPER } from '../ui/src/lib/site.ts';
import { chromium } from '../../node_modules/playwright-core/index.mjs';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
/** For screens with one pixel to the point, and for finer ones. */
const SIZES = { '': 1400, '-large': 2400 };
/** Where the thing it stands on ends, in marks from the middle, and how round its corners are. */
const LEDGES = {
  window: [-9, 0.589, 0.04],
  'window-narrow': [-0.641, 0.641, 0.066],
  ground: [-9, 9, 0],
} satisfies Record<string, [number, number, number]>;

const { outputs } = await Bun.build({ entrypoints: [at('../ui/src/mark.ts')], target: 'browser' });
const module = `data:text/javascript;base64,${Buffer.from(await outputs[0]!.arrayBuffer()).toString('base64')}`;

const browser = await chromium.launch({
  executablePath: process.env['CHROMIUM_PATH'] ?? '/usr/bin/chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 2400, height: 1560 } });
const all = Object.entries(LEDGES).flatMap(([name, ledge]) => Object.entries(SIZES).flatMap(([size, WIDTH]) => Object.entries(PAPER).map(([scheme, paper]) => ({ name, ledge, size, WIDTH, scheme, paper }))));
for (const { name, ledge, size, WIDTH, scheme, paper } of all) {
  const HEIGHT = WIDTH * 0.65;
  const ONE = WIDTH / 2.6;
  // Any less and the last of the light falls off in rings. A phone is too small to show them.
  const quality = size || name === 'window-narrow' ? 0.9 : 0.96;
  const picture = await page.evaluate(
    async ({ module, ledge, quality, scheme, paper, WIDTH, HEIGHT, ONE }) => {
      // The page itself never draws without a graphics card; here it is worth the wait.
      const ask = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (key) {
        const value = ask.call(this, key);
        return typeof value === 'string' ? 'any' : value;
      };
      const canvas = document.createElement('canvas');
      canvas.style.cssText = `position:fixed;inset:0;width:${WIDTH}px;height:${HEIGHT}px`;
      document.body.replaceChildren(canvas);
      const { startMark } = (await import(module)) as typeof import('../ui/src/mark.ts');
      const scale = (294.58 / ONE) * HEIGHT;
      const end = new AbortController();
      return new Promise<string>((done) => {
        void startMark(canvas, {
          signal: end.signal,
          place: () => [0, -0.5 + (0.55 * ONE) / HEIGHT + 86.5 / scale, scale],
          ledge: () => [(ledge[0] * ONE) / HEIGHT, (ledge[1] * ONE) / HEIGHT, (ledge[2] * ONE) / HEIGHT, 9],
          isLight: () => scheme === 'light',
          onFirstFrame() {
            // On the colour of the page: the noise in a transparent one would take a megabyte.
            const flat = document.createElement('canvas').getContext('2d')!;
            flat.canvas.width = WIDTH;
            flat.canvas.height = HEIGHT;
            flat.fillStyle = paper;
            flat.fillRect(0, 0, WIDTH, HEIGHT);
            flat.drawImage(canvas, 0, 0);
            done(flat.canvas.toDataURL('image/webp', quality));
            end.abort();
          },
        });
      });
    },
    { module, ledge, quality, scheme, paper, WIDTH, HEIGHT, ONE },
  );
  const bytes = Buffer.from(picture.split(',')[1]!, 'base64');
  await Bun.write(at(`../web/public/mark/${name}-${scheme}${size}.webp`), bytes);
  console.log(`${name}-${scheme}${size}`, `${Math.round(bytes.length / 1000)} kB`);
}
await browser.close();

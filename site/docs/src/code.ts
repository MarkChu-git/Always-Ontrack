/** How code is drawn, in the text and in the parts. */
import type { ShikiConfig } from 'astro';

type Transformer = NonNullable<ShikiConfig['transformers']>[number];

export const code: { theme: 'css-variables'; transformers: Transformer[] } = {
  theme: 'css-variables',
  transformers: [
    {
      // Holds the copy button. Made here, because moving the code later draws it twice.
      root: (root) => ({
        type: 'root',
        children: [{ type: 'element', tagName: 'div', properties: { class: 'code' }, children: root.children as never[] }],
      }),
    },
  ],
};

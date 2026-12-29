import * as stylex from '@stylexjs/stylex';

import { font } from './tokens.stylex';

/** A line of text in which `this` is code. */
export const Inline = ({ text }: { text: string }) =>
  text.split('`').map((part, index) =>
    index % 2 ? (
      <code key={index} {...stylex.props(styles.code)}>
        {part}
      </code>
    ) : (
      part
    ),
  );

const styles = stylex.create({
  code: {
    fontFamily: font.code,
    fontSize: '0.9em',
    letterSpacing: '-0.02em',
    // A space as wide as a letter tears a command apart in running text.
    wordSpacing: '-0.25em',
    // A command is read whole; only a long one may break, and then between its words.
    whiteSpace: 'nowrap',
  },
});

import { page, type } from '@site/ui/styles';
import { when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';

interface SectionProps {
  title: string;
  /** One or two sentences. The figure says the rest. */
  text: ReactNode;
  children: ReactNode;
}

export const Section = ({ title, text, children }: SectionProps) => (
  <section {...stylex.props(page.column, styles.section)}>
    <div {...stylex.props(styles.words)}>
      <h2 {...stylex.props(type.title)}>{title}</h2>
      <p {...stylex.props(type.lead, styles.text)}>{text}</p>
    </div>
    {children}
  </section>
);

const styles = stylex.create({
  section: { paddingBlock: { default: '6.5rem', [when.phone]: '4rem' } },
  words: {
    display: 'grid',
    gridTemplateColumns: { default: '7fr 5fr', [when.narrow]: '1fr' },
    alignItems: 'end',
    gap: { default: '3rem', [when.narrow]: '1.125rem' },
    marginBottom: { default: '3.5rem', [when.phone]: '2rem' },
  },
  text: { maxWidth: '30rem' },
});

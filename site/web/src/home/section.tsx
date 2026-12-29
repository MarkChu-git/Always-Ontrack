import { page, type } from '@site/ui/styles';
import { when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';

interface SectionProps {
  title: ReactNode;
  children: ReactNode;
}

export const Section = ({ title, children }: SectionProps) => (
  <section {...stylex.props(page.column, styles.section)}>
    <h2 {...stylex.props(type.title, styles.title)}>{title}</h2>
    {children}
  </section>
);

const styles = stylex.create({
  section: { paddingBlock: { default: '6.5rem', [when.phone]: '4rem' } },
  title: { maxWidth: '50rem', marginBottom: { default: '3rem', [when.phone]: '1.75rem' } },
});

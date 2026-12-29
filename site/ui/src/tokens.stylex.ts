import * as stylex from '@stylexjs/stylex';

/** Names for the tokens of theme/theme.ts, for components that are not Astryx's. */
export const color = stylex.defineConsts({
  page: 'var(--color-background-body)',
  raised: 'var(--color-background-surface)',
  text: 'var(--color-text-primary)',
  quiet: 'var(--color-text-secondary)',
  faint: 'var(--color-text-disabled)',
  line: 'var(--color-border)',
  edge: 'var(--color-border-emphasized)',
  wash: 'var(--color-background-muted)',
  /** The light of the three bars. */
  blue: 'light-dark(#2f7df6, #4d9bff)',
  mint: 'light-dark(#12b892, #50e3c2)',
});

/** The light of the bars on a light page, for `rgb()`. */
export const glow = stylex.defineConsts({
  blue: '47 125 246',
  mint: '18 184 146',
});

export const font = stylex.defineConsts({
  code: 'var(--font-family-code)',
});

export const ease = stylex.defineConsts({
  out: 'cubic-bezier(0.23, 1, 0.32, 1)',
});

export const when = stylex.defineConsts({
  phone: '@media (max-width: 47.99rem)',
  narrow: '@media (max-width: 63.99rem)',
  hover: '@media (hover: hover)',
  calm: '@media (prefers-reduced-motion: reduce)',
  forced: '@media (forced-colors: active)',
});

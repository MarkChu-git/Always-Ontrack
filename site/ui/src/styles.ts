import * as stylex from '@stylexjs/stylex';

import { color, ease, font, when } from './tokens.stylex';

/** The few ways text is set on this site. */
export const type = stylex.create({
  display: {
    fontSize: 'clamp(2.75rem, 1rem + 6.6vw, 5.75rem)',
    fontWeight: 620,
    lineHeight: 0.98,
    letterSpacing: '-0.048em',
    textWrap: 'balance',
  },
  title: {
    fontSize: 'clamp(2rem, 1.2rem + 3vw, 3.5rem)',
    fontWeight: 600,
    lineHeight: 1.04,
    letterSpacing: '-0.036em',
    textWrap: 'balance',
  },
  head: { fontSize: '1.0625rem', fontWeight: 580, lineHeight: 1.35, letterSpacing: '-0.012em' },
  lead: {
    fontSize: 'clamp(1.0625rem, 1rem + 0.35vw, 1.25rem)',
    fontWeight: 450,
    lineHeight: 1.5,
    letterSpacing: '-0.012em',
    color: color.quiet,
    textWrap: 'pretty',
  },
  body: { fontSize: '1rem', fontWeight: 450, lineHeight: 1.55, letterSpacing: '-0.006em' },
  small: { fontSize: '0.875rem', fontWeight: 480, lineHeight: 1.45, letterSpacing: '-0.004em' },
  code: { fontFamily: font.code, fontWeight: 450, fontVariantLigatures: 'none' },
  quiet: { color: color.quiet },
  numbers: { fontVariantNumeric: 'tabular-nums' },
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
});

export const page = stylex.create({
  column: {
    width: '100%',
    maxWidth: 'calc(75rem + 2 * clamp(1.25rem, 4vw, 3rem))',
    marginInline: 'auto',
    paddingInline: 'clamp(1.25rem, 4vw, 3rem)',
  },
});

export const control = stylex.create({
  base: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
    height: '2.75rem',
    paddingInline: '1.125rem',
    borderRadius: 999,
    fontSize: '0.9375rem',
    fontWeight: 560,
    letterSpacing: '-0.008em',
    whiteSpace: 'nowrap',
    userSelect: 'none',
    transform: { default: 'none', ':active': 'scale(0.97)' },
    transitionProperty: 'transform, background-color, color, box-shadow',
    transitionDuration: '180ms',
    transitionTimingFunction: ease.out,
  },
  solid: {
    color: color.page,
    backgroundColor: {
      default: color.text,
      ':hover': { default: color.text, [when.hover]: '#ffffff' },
    },
  },
  glass: {
    color: color.text,
    backgroundColor: {
      default: 'rgb(255 255 255 / 0.06)',
      ':hover': { default: 'rgb(255 255 255 / 0.06)', [when.hover]: 'rgb(255 255 255 / 0.1)' },
    },
    boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.09), inset 0 1px 0 rgb(255 255 255 / 0.08)',
  },
  link: {
    color: {
      default: color.quiet,
      ':hover': { default: color.quiet, [when.hover]: color.text },
      ':focus-visible': color.text,
    },
    transitionProperty: 'color',
    transitionDuration: '160ms',
  },
});

/** A pane of glass: an edge that catches light from above. */
export const pane = stylex.create({
  glass: {
    borderRadius: '1.125rem',
    backgroundColor: 'rgb(255 255 255 / 0.028)',
    boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.07), inset 0 1px 0 rgb(255 255 255 / 0.09)',
  },
});

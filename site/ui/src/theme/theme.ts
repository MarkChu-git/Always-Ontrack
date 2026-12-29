/**
 * The Astryx theme every page wears. `bun run theme` compiles it to
 * ontrack.css beside this file, which carries the tokens; tokens.stylex.ts names the ones
 * our own components use, so both draw from one set.
 *
 * Surfaces are neutral. Colour is left to light and to task statuses.
 */
import { defineTheme } from '@astryxdesign/core/theme';

import { PAPER } from '../lib/site';

/** Every colour is a pair: on a light page, on a dark one. */
export const ontrackTheme = defineTheme({
  name: 'ontrack',
  typography: {
    scale: { base: 15, ratio: 1.2 },
    body: { family: 'Geist Variable', fallbacks: '"Geist Stand-in", "Noto Sans SC", system-ui, sans-serif', weight: '450' },
    heading: { family: 'Geist Variable', fallbacks: '"Geist Stand-in", "Noto Sans SC", system-ui, sans-serif', weight: '600' },
    code: { family: 'Geist Mono Variable', fallbacks: '"Geist Mono Stand-in", ui-monospace, monospace' },
  },
  radius: { base: 4, multiplier: 1.25 },
  tokens: {
    '--color-background-body': [PAPER.light, PAPER.dark],
    '--color-background-surface': ['#ffffff', '#0f1012'],
    '--color-background-card': ['#ffffff', '#0f1012'],
    '--color-background-popover': ['#ffffff', '#16171a'],
    '--color-background-muted': ['rgb(9 10 12 / 0.045)', 'rgb(255 255 255 / 0.05)'],
    '--color-text-primary': ['#17181a', '#f5f6f7'],
    '--color-text-secondary': ['#5b5f67', '#9a9fa8'],
    '--color-text-disabled': ['#656971', '#7c818a'],
    '--color-border': ['rgb(9 10 12 / 0.09)', 'rgb(255 255 255 / 0.08)'],
    '--color-border-emphasized': ['rgb(9 10 12 / 0.18)', 'rgb(255 255 255 / 0.16)'],
    '--color-accent': ['#17181a', '#f5f6f7'],
    '--color-on-accent': ['#ffffff', '#08090a'],
    '--color-text-accent': ['#17181a', '#f5f6f7'],
    '--color-icon-accent': ['#17181a', '#f5f6f7'],
    '--focus-outline-color': ['rgb(9 10 12 / 0.5)', 'rgb(255 255 255 / 0.55)'],
    '--color-neutral': ['rgb(9 10 12 / 0.06)', 'rgb(255 255 255 / 0.08)'],
    '--color-overlay': ['rgb(9 10 12 / 0.3)', 'rgb(4 4 5 / 0.6)'],
    '--color-overlay-hover': ['rgb(9 10 12 / 0.04)', 'rgb(255 255 255 / 0.05)'],
    '--color-overlay-pressed': ['rgb(9 10 12 / 0.08)', 'rgb(255 255 255 / 0.1)'],
    '--color-accent-muted': ['rgb(9 10 12 / 0.06)', 'rgb(255 255 255 / 0.08)'],
  },
  components: {
    button: {
      base: { borderRadius: '999px', letterSpacing: '-0.008em' },
      'size:sm': { height: '2.375rem', paddingInline: '0.875rem', fontSize: '0.875rem', fontWeight: '540' },
      'size:md': { height: '2.75rem', paddingInline: '1.125rem', fontSize: '0.9375rem', fontWeight: '560' },
      // For the one thing a page is about.
      'size:lg': {
        height: 'clamp(3.25rem, 2.6rem + 2.8vw, 4.5rem)',
        paddingInline: 'clamp(1.125rem, 0.6rem + 2.2vw, 1.875rem)',
        fontSize: 'clamp(0.875rem, 0.6rem + 1.2vw, 1.375rem)',
      },
      'variant:secondary': {
        backgroundColor: 'light-dark(rgb(9 10 12 / 0.05), rgb(255 255 255 / 0.06))',
        boxShadow:
          'inset 0 0 0 1px light-dark(rgb(9 10 12 / 0.08), rgb(255 255 255 / 0.09)), inset 0 1px 0 light-dark(transparent, rgb(255 255 255 / 0.08))',
      },
    },
    'kbd-key': {
      base: {
        height: '1.375rem',
        minWidth: '1.375rem',
        paddingInline: '0.3125rem',
        borderRadius: '6px',
        borderWidth: '0',
        backgroundColor: 'light-dark(rgb(9 10 12 / 0.05), rgb(255 255 255 / 0.07))',
        boxShadow: 'inset 0 0 0 1px light-dark(rgb(9 10 12 / 0.07), rgb(255 255 255 / 0.07))',
        color: 'var(--color-text-secondary)',
        fontSize: '0.75rem',
      },
    },
  },
});

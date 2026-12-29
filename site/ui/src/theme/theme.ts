/**
 * The Astryx theme every page wears. `bun run theme` compiles it to
 * ontrack.css beside this file, which carries the tokens; tokens.stylex.ts names the ones
 * our own components use, so both draw from one set.
 *
 * Surfaces are neutral. Colour is left to light and to task statuses.
 */
import { defineTheme } from '@astryxdesign/core/theme';

const both = (value: string): [string, string] => [value, value];

export const colorModes = ['dark'];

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
    '--color-background-body': both('#08090a'),
    '--color-background-surface': both('#0f1012'),
    '--color-background-card': both('#0f1012'),
    '--color-background-popover': both('#16171a'),
    '--color-background-muted': both('rgb(255 255 255 / 0.05)'),
    '--color-text-primary': both('#f5f6f7'),
    '--color-text-secondary': both('#9a9fa8'),
    '--color-text-disabled': both('#7c818a'),
    '--color-border': both('rgb(255 255 255 / 0.08)'),
    '--color-border-emphasized': both('rgb(255 255 255 / 0.16)'),
    '--color-accent': both('#f5f6f7'),
    '--color-on-accent': both('#08090a'),
    '--color-text-accent': both('#f5f6f7'),
    '--color-icon-accent': both('#f5f6f7'),
    '--focus-outline-color': both('rgb(255 255 255 / 0.55)'),
    '--color-accent-muted': both('rgb(255 255 255 / 0.08)'),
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
        backgroundColor: 'rgb(255 255 255 / 0.06)',
        boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.09), inset 0 1px 0 rgb(255 255 255 / 0.08)',
      },
    },
    'kbd-key': {
      base: {
        height: '1.375rem',
        minWidth: '1.375rem',
        paddingInline: '0.3125rem',
        borderRadius: '6px',
        borderWidth: '0',
        backgroundColor: 'rgb(255 255 255 / 0.07)',
        boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.07)',
        color: '#9a9fa8',
        fontSize: '0.75rem',
      },
    },
  },
});

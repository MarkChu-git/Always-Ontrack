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
    body: { family: 'Geist Variable', fallbacks: '"Noto Sans SC", system-ui, sans-serif', weight: '450' },
    heading: { family: 'Geist Variable', fallbacks: '"Noto Sans SC", system-ui, sans-serif', weight: '600' },
    code: { family: 'Geist Mono Variable', fallbacks: 'ui-monospace, monospace' },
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
    '--color-text-disabled': both('#62666e'),
    '--color-border': both('rgb(255 255 255 / 0.08)'),
    '--color-border-emphasized': both('rgb(255 255 255 / 0.16)'),
    '--color-accent': both('#f5f6f7'),
    '--color-on-accent': both('#08090a'),
    '--color-text-accent': both('#f5f6f7'),
    '--color-icon-accent': both('#f5f6f7'),
    '--color-accent-muted': both('rgb(255 255 255 / 0.08)'),
  },
});

import * as stylex from '@stylexjs/stylex';
import { lazy, Suspense, useEffect, useState } from 'react';

import { NAME, REPO_URL } from './lib/site';
import { Logo } from './logo';
import { control, type } from './styles';
import { color, ease, when } from './tokens.stylex';

/** Astryx's palette is as heavy as this whole page, so it comes when somebody asks for it. */
const loadPalette = () => import('./palette');
const Palette = lazy(loadPalette);

const LINKS = [
  ['docs', 'Docs', '/docs/start/'],
  ['agents', 'Agents', '/docs/agents/'],
  ['changelog', 'Changelog', '/changelog'],
] as const;

interface BarProps {
  /** Which link the page belongs to. */
  here?: (typeof LINKS)[number][0];
}

/** A strip of glass over the page. */
export function Bar({ here }: BarProps) {
  const [isAsked, setAsked] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const open = () => {
    setAsked(true);
    setOpen(true);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        open();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return (
    <header {...stylex.props(styles.header)}>
      <div {...stylex.props(styles.bar)}>
        <a href="/" aria-label={`${NAME}, home`} {...stylex.props(styles.home)}>
          <Logo width={27} height={15.7} />
          <span {...stylex.props(styles.name)}>{NAME}</span>
        </a>
        <nav aria-label="Main" {...stylex.props(styles.links)}>
          {LINKS.map(([id, label, href]) => (
            <a
              key={id}
              href={href}
              aria-current={here === id ? 'page' : undefined}
              {...stylex.props(
                type.small,
                styles.item,
                here === id && styles.here,
                id === 'agents' && styles.wide,
              )}
            >
              {label}
            </a>
          ))}
        </nav>
        <button
          type="button"
          aria-label="Search the docs"
          aria-keyshortcuts="Meta+K Control+K"
          onClick={open}
          onPointerEnter={loadPalette}
          onFocus={loadPalette}
          {...stylex.props(type.small, styles.item, styles.search)}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" {...stylex.props(styles.glyph)}>
            <circle cx="7" cy="7" r="4.25" />
            <path d="m10.2 10.2 3.3 3.3" />
          </svg>
          <kbd {...stylex.props(styles.keys)}>⌘K</kbd>
        </button>
        <a
          href={REPO_URL}
          aria-label="Source on GitHub"
          {...stylex.props(type.small, styles.item, styles.square)}
        >
          <svg viewBox="0 0 16 16" width="17" height="17" fill="currentColor" aria-hidden="true">
            <path d="M8 .2a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.49c-2.23.48-2.7-.95-2.7-.95-.36-.92-.89-1.17-.89-1.17-.72-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.77-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.01.08-2.11 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.03 2.2-.82 2.2-.82.44 1.1.16 1.91.08 2.11.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 .2Z" />
          </svg>
        </a>
        <a href="/docs/start/" {...stylex.props(control.base, control.solid, styles.install)}>
          Install
        </a>
      </div>
      {isAsked && (
        <Suspense>
          <Palette isOpen={isOpen} onOpenChange={setOpen} />
        </Suspense>
      )}
    </header>
  );
}

const styles = stylex.create({
  header: {
    position: 'fixed',
    insetInline: 0,
    top: 0,
    zIndex: 10,
    display: 'flex',
    justifyContent: 'center',
    padding: { default: '0.875rem 1rem', [when.phone]: '0.625rem' },
    pointerEvents: 'none',
    viewTransitionName: 'bar',
  },
  bar: {
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    maxWidth: '47rem',
    height: '3.25rem',
    paddingInline: '1rem 0.4375rem',
    borderRadius: 999,
    backgroundColor: 'rgb(20 21 23 / 0.66)',
    backdropFilter: 'blur(22px) saturate(1.6)',
    boxShadow:
      'inset 0 0 0 1px rgb(255 255 255 / 0.08), inset 0 1px 0 rgb(255 255 255 / 0.12), 0 14px 44px rgb(0 0 0 / 0.42)',
    pointerEvents: 'auto',
  },
  home: { display: 'flex', alignItems: 'center', gap: '0.625rem', height: '2.5rem', borderRadius: 8 },
  name: {
    fontSize: '0.9375rem',
    fontWeight: 600,
    letterSpacing: '-0.018em',
    whiteSpace: 'nowrap',
    display: { default: 'inline', '@media (max-width: 27rem)': 'none' },
  },
  links: { display: 'flex', marginInlineStart: { default: '1.25rem', [when.phone]: '0.25rem' }, marginInlineEnd: 'auto' },
  item: {
    display: 'inline-flex',
    alignItems: 'center',
    height: '2.375rem',
    paddingInline: { default: '0.75rem', [when.phone]: '0.625rem' },
    borderRadius: 999,
    fontWeight: 520,
    color: {
      default: color.quiet,
      ':hover': { default: color.quiet, [when.hover]: color.text },
      ':focus-visible': color.text,
    },
    transitionProperty: 'color, transform',
    transitionDuration: '160ms',
    transitionTimingFunction: ease.out,
    transform: { default: 'none', ':active': 'scale(0.97)' },
  },
  here: { color: color.text },
  wide: { display: { default: 'inline-flex', [when.phone]: 'none' } },
  search: { gap: '0.4375rem' },
  glyph: { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' },
  keys: {
    fontFamily: 'inherit',
    fontSize: '0.8125rem',
    color: color.faint,
    display: { default: 'inline', [when.phone]: 'none', '@media (hover: none)': 'none' },
  },
  square: { paddingInline: '0.625rem', display: { default: 'inline-flex', [when.phone]: 'none' } },
  install: { height: '2.375rem', paddingInline: '1rem', fontSize: '0.875rem', marginInlineStart: '0.375rem' },
});

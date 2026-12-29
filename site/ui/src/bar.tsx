import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Kbd } from '@astryxdesign/core/Kbd';
import * as stylex from '@stylexjs/stylex';
import { lazy, Suspense, useEffect, useState } from 'react';

import { NAME, REPO_URL } from './lib/site';
import { Logo } from './logo';
import { flip, useMode } from './mode';
import { control } from './styles';
import { color, when } from './tokens.stylex';

/** The palette is as heavy as this whole page, so it comes when somebody asks for it. */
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
  const mode = useMode();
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
        <span aria-hidden="true" {...stylex.props(styles.blur)} />
        <a href="/" aria-label={`${NAME}, home`} {...stylex.props(styles.home)}>
          <Logo width={27} height={15.7} />
          <span {...stylex.props(styles.name)}>{NAME}</span>
        </a>
        <nav aria-label="Main" {...stylex.props(styles.links)}>
          {LINKS.map(([id, label, href]) => (
            <Button
              key={id}
              label={label}
              href={href}
              variant="ghost"
              size="sm"
              aria-current={here === id ? 'page' : undefined}
              xstyle={[control.link, styles.item, styles.link, here === id && styles.here, id === 'agents' && styles.wide, id === 'changelog' && styles.roomy]}
            />
          ))}
        </nav>
        <Button
          label="Search the docs"
          variant="ghost"
          size="sm"
          icon={
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" {...stylex.props(styles.glyph)}>
              <circle cx="7" cy="7" r="4.25" />
              <path d="m10.2 10.2 3.3 3.3" />
            </svg>
          }
          aria-keyshortcuts="Meta+K Control+K"
          onClick={open}
          onPointerEnter={loadPalette}
          onFocus={loadPalette}
          xstyle={[control.link, styles.item]}
        >
          <Kbd keys="mod+k" aria-hidden="true" xstyle={styles.keys} />
        </Button>
        <IconButton
          label="Source on GitHub"
          href={REPO_URL}
          variant="ghost"
          size="sm"
          icon={
            <svg viewBox="0 0 16 16" width="17" height="17" fill="currentColor" aria-hidden="true">
              <path d="M8 .2a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.49c-2.23.48-2.7-.95-2.7-.95-.36-.92-.89-1.17-.89-1.17-.72-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.77-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.01.08-2.11 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.03 2.2-.82 2.2-.82.44 1.1.16 1.91.08 2.11.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 .2Z" />
            </svg>
          }
          xstyle={[control.link, styles.wide]}
        />
        <IconButton
          label="Switch theme"
          variant="ghost"
          size="sm"
          onClick={flip}
          icon={
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" {...stylex.props(styles.glyph)}>
              <path
                d="M8 5.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5ZM8 1.5v1M8 13.5v1M1.5 8h1M13.5 8h1M3.4 3.4l.7.7M11.9 11.9l.7.7M12.6 3.4l-.7.7M4.1 11.9l-.7.7"
                {...stylex.props(styles.sun)}
              />
              <path d="M13.6 9.4A5.9 5.9 0 0 1 6.6 2.4a5.9 5.9 0 1 0 7 7Z" {...stylex.props(styles.moon)} />
            </svg>
          }
          xstyle={[control.link, styles.theme]}
        />
        <Button label="Install" href="/docs/start/" variant="primary" size="sm" xstyle={styles.install} />
      </div>
      {isAsked && (
        <Suspense>
          <Palette mode={mode} isOpen={isOpen} onOpenChange={setOpen} />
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
  },
  bar: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    maxWidth: '47rem',
    height: '3.25rem',
    paddingInline: { default: '1rem 0.4375rem', [when.phone]: '0.75rem 0.4375rem' },
    borderRadius: 999,
    backgroundColor: 'light-dark(rgb(255 255 255 / 0.72), rgb(20 21 23 / 0.7))',
    boxShadow:
      'inset 0 0 0 1px light-dark(rgb(9 10 12 / 0.09), rgb(255 255 255 / 0.08)), inset 0 1px 0 light-dark(transparent, rgb(255 255 255 / 0.12)), 0 14px 44px light-dark(rgb(9 10 12 / 0.08), rgb(0 0 0 / 0.42))',
    pointerEvents: 'auto',
  },
  // Larger than the glass and cut to it: a blur thins out towards its own edge, and what is
  // behind would show through there. This way it also takes in light from beside the glass.
  blur: {
    position: 'absolute',
    zIndex: -1,
    inset: -48,
    clipPath: 'inset(48px round 999px)',
    backdropFilter: 'blur(20px) saturate(1.7)',
    pointerEvents: 'none',
  },
  home: { display: 'flex', alignItems: 'center', gap: '0.625rem', height: '2.5rem', borderRadius: 8 },
  name: {
    fontSize: '0.9375rem',
    fontWeight: 600,
    letterSpacing: '-0.018em',
    whiteSpace: 'nowrap',
    display: { default: 'inline', '@media (max-width: 32.99rem)': 'none' },
  },
  links: { display: 'flex', marginInlineStart: { default: '1.25rem', [when.phone]: 0 }, marginInlineEnd: 'auto' },
  item: { flexShrink: 0 },
  // Closer on phones, so that the changelog has room there too.
  link: { maxWidth: 'none', marginInline: { default: 0, [when.phone]: '-0.25rem' } },
  here: { color: color.text },
  wide: { display: { default: 'inline-flex', [when.phone]: 'none' } },
  // Next to Install there is no room for it on small phones. The footer has it too.
  roomy: { display: { default: 'inline-flex', '@media (max-width: 23.24rem)': 'none' } },
  glyph: { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' },
  // With forced colours there is nothing to switch.
  theme: { display: { default: 'inline-flex', [when.forced]: 'none' } },
  // The page's scheme shows one of them, so it is right before any script has run.
  sun: { stroke: 'light-dark(currentColor, transparent)' },
  moon: { stroke: 'light-dark(transparent, currentColor)' },
  keys: { display: { default: 'inline-flex', [when.phone]: 'none', '@media (hover: none)': 'none' } },
  install: { flexShrink: 0, marginInlineStart: '0.375rem' },
});

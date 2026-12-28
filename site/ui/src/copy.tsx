import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';

import { color, ease, font, when } from './tokens.stylex';

/** Whether it was just copied, and the way to copy it. */
export function useCopy(text: string): [isCopied: boolean, copy: () => void] {
  const [isCopied, setCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [isCopied]);
  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => {},
    );
  };
  return [isCopied, copy];
}

/** A command to take along: pressing anywhere on it copies it. */
export function CopyCommand({ command, isLarge = false }: { command: string; isLarge?: boolean }) {
  const [isCopied, copy] = useCopy(command);
  return (
    <button
      type="button"
      aria-label={`Copy ${command}`}
      onClick={copy}
      {...stylex.props(styles.pill, isLarge && styles.large)}
    >
      <span aria-hidden="true" {...stylex.props(styles.prompt)}>
        $
      </span>
      <span {...stylex.props(styles.text)}>{command}</span>
      <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.icon)}>
        <path
          d="M5.5 5.5v-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M3.5 5.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z"
          {...stylex.props(styles.stroke, isCopied && styles.gone)}
        />
        <path d="m3 8.5 3.2 3.2L13 4.8" {...stylex.props(styles.stroke, !isCopied && styles.gone)} />
      </svg>
      <span role="status" {...stylex.props(styles.said)}>
        {isCopied ? 'Copied' : ''}
      </span>
    </button>
  );
}

const styles = stylex.create({
  pill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.625rem',
    maxWidth: '100%',
    height: '2.75rem',
    paddingInline: '1.125rem 0.875rem',
    borderRadius: 999,
    fontFamily: font.code,
    fontSize: '0.875rem',
    fontWeight: 480,
    letterSpacing: '-0.02em',
    whiteSpace: 'nowrap',
    backgroundColor: {
      default: 'rgb(255 255 255 / 0.06)',
      ':hover': { default: 'rgb(255 255 255 / 0.06)', [when.hover]: 'rgb(255 255 255 / 0.1)' },
    },
    boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.09), inset 0 1px 0 rgb(255 255 255 / 0.08)',
    transform: { default: 'none', ':active': 'scale(0.98)' },
    transitionProperty: 'transform, background-color',
    transitionDuration: '180ms',
    transitionTimingFunction: ease.out,
  },
  large: {
    height: { default: '4.5rem', [when.phone]: '3.25rem' },
    paddingInline: { default: '2rem 1.75rem', [when.phone]: '1.125rem 0.875rem' },
    gap: { default: '1rem', [when.phone]: '0.625rem' },
    fontSize: { default: '1.375rem', [when.phone]: '0.875rem' },
  },
  prompt: { color: color.faint },
  text: { overflow: 'hidden', textOverflow: 'ellipsis' },
  icon: { flex: 'none', width: '1.15em', height: '1.15em', marginInlineStart: '0.25rem', color: color.quiet },
  stroke: {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.4,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    transitionProperty: 'opacity',
    transitionDuration: '160ms',
  },
  gone: { opacity: 0 },
  said: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' },
});

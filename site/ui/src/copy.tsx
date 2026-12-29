import { Button } from '@astryxdesign/core/Button';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';

import { type } from './styles';
import { color, font } from './tokens.stylex';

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
    <Button
      label={`Copy ${command}`}
      size={isLarge ? 'lg' : 'md'}
      onClick={copy}
      icon={
        <span aria-hidden="true" {...stylex.props(styles.prompt)}>
          $
        </span>
      }
      endContent={
        <>
          <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.icon)}>
            <path
              d="M5.5 5.5v-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M3.5 5.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z"
              {...stylex.props(styles.stroke, isCopied && styles.gone)}
            />
            <path d="m3 8.5 3.2 3.2L13 4.8" {...stylex.props(styles.stroke, !isCopied && styles.gone)} />
          </svg>
          <span role="status" {...stylex.props(type.hidden)}>
            {isCopied ? 'Copied' : ''}
          </span>
        </>
      }
      xstyle={styles.pill}
    >
      {command}
    </Button>
  );
}

const styles = stylex.create({
  pill: { fontFamily: font.code, gap: '0.7em' },
  prompt: { color: color.faint },
  icon: { width: '1.15em', height: '1.15em', marginInlineStart: '0.25em', color: color.quiet },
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
});

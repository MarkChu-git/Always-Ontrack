import { useTheme } from '@astryxdesign/core/theme';
import { pane } from '@site/ui/styles';
import { Tui } from '@site/ui/tui/tui';
import * as stylex from '@stylexjs/stylex';
import { useRef } from 'react';

/** The app itself, to try in the page. It stays still until somebody touches it. */
export function Play() {
  const screen = useRef<HTMLDivElement>(null);
  return (
    <div {...stylex.props(pane.glass, styles.frame)}>
      <Tui root={screen} isPlaying={false} scheme={useTheme().mode} onTakeOver={() => {}} />
    </div>
  );
}

const styles = stylex.create({ frame: { padding: '0.5rem' } });

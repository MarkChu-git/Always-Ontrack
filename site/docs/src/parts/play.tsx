import { pane } from '@site/ui/styles';
import { Tui } from '@site/ui/tui/tui';
import * as stylex from '@stylexjs/stylex';
import { useRef } from 'react';

import { useScheme } from '../mode';

/** The app itself, to try in the page. It stays still until somebody touches it. */
export function Play() {
  const screen = useRef<HTMLDivElement>(null);
  return (
    <div {...stylex.props(pane.glass, styles.frame)}>
      <Tui root={screen} isPlaying={false} scheme={useScheme()} onTakeOver={() => {}} />
    </div>
  );
}

const styles = stylex.create({ frame: { padding: '0.5rem' } });

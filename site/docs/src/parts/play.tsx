import { Theme } from '@astryxdesign/core/theme';
import { pane } from '@site/ui/styles';
import { ontrackTheme } from '@site/ui/theme/ontrack';
import * as stylex from '@stylexjs/stylex';
import { useRef } from 'react';

import { Tui } from '../../../web/src/home/tui';

/** The app itself, to try in the page. It stays still until somebody touches it. */
export function Play() {
  const screen = useRef<HTMLDivElement>(null);
  return (
    // The frame is outermost: the page starts this once it is in view, and Theme has no box to be seen.
    <div {...stylex.props(pane.glass, styles.frame)}>
      <Theme theme={ontrackTheme} mode="dark">
        <Tui root={screen} isPlaying={false} onTakeOver={() => {}} />
      </Theme>
    </div>
  );
}

const styles = stylex.create({ frame: { padding: '0.5rem' } });

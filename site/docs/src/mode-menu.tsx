import { DropdownMenu, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@astryxdesign/core/DropdownMenu';
import { control } from '@site/ui/styles';
import { Icon } from '@site/ui/tui/icons';
import * as stylex from '@stylexjs/stylex';

import { setMode, type Mode } from './mode';

const MODES: [Mode, string][] = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

export const ModeMenu = ({ mode }: { mode: Mode }) => (
  <DropdownMenu
    button={{
      label: 'Theme',
      variant: 'ghost',
      size: 'sm',
      isIconOnly: true,
      icon: <Icon name="theme" />,
      xstyle: [control.link, styles.button],
    }}
    alignment="end"
    menuWidth={144}
  >
    <DropdownMenuRadioGroup label="Theme" value={mode} onChange={(next) => setMode(next as Mode)}>
      {MODES.map(([value, label]) => (
        <DropdownMenuRadioItem key={value} value={value} label={label} />
      ))}
    </DropdownMenuRadioGroup>
  </DropdownMenu>
);

const styles = stylex.create({ button: { flexShrink: 0 } });

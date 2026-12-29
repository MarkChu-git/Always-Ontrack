import { Bar, type BarProps } from '@site/ui/bar';

import { useMode } from './mode';
import { ModeMenu } from './mode-menu';

/** The bar of every page, with the choice between light and dark. */
export function DocsBar({ here }: Pick<BarProps, 'here'>) {
  const mode = useMode();
  return (
    <Bar here={here} mode={mode}>
      <ModeMenu mode={mode} />
    </Bar>
  );
}

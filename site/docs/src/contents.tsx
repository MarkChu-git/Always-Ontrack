import { Outline } from '@astryxdesign/core/Outline';
import { Theme } from '@astryxdesign/core/theme';
import { ontrackTheme } from '@site/ui/theme/ontrack';

/** What is on this page, following the reader. Loaded only where there is room for it. */
export const Contents = ({ items }: { items: { id: string; label: string; level: number }[] }) => (
  <Theme theme={ontrackTheme} mode="dark">
    <Outline items={items} label="On this page" density="compact" offset={96} />
  </Theme>
);

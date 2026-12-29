import { Outline } from '@astryxdesign/core/Outline';

/** What is on this page, following the reader. Loaded only where there is room for it. */
export const Contents = ({ items }: { items: { id: string; label: string; level: number }[] }) => (
  <Outline items={items} label="On this page" density="compact" offset={96} />
);

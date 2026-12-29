import css from '@astryxdesign/core/astryx.css?inline';
import { CommandPalette } from '@astryxdesign/core/CommandPalette';
import { Theme, type ThemeMode } from '@astryxdesign/core/theme';
import * as stylex from '@stylexjs/stylex';
import { useMemo, type KeyboardEvent } from 'react';

import { rank, type Entry } from './search';
import { ontrackTheme } from './theme/ontrack';
import { color } from './tokens.stylex';

let index: Promise<Entry[]> | undefined;
const load = () =>
  (index ??= fetch('/docs/search.json').then((response) => {
    if (!response.ok) throw new Error(String(response.status));
    return response.json() as Promise<Entry[]>;
  }));

interface PaletteProps {
  mode: ThemeMode;
  isOpen: boolean;
  onOpenChange(isOpen: boolean): void;
}

/** Enter opens the best match, as in every other palette; Astryx wants an arrow key first. */
async function openFirst(event: KeyboardEvent<HTMLElement>) {
  const input = event.target;
  if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(input instanceof HTMLInputElement)) return;
  if (input.getAttribute('aria-activedescendant')) return;
  const [first] = rank(await load(), input.value, 1);
  if (first) location.assign(first.id);
}

/** Astryx's command palette over the search index of the docs. */
export default function Palette({ mode, isOpen, onOpenChange }: PaletteProps) {
  const source = useMemo(
    () => ({
      search: async (query: string) => rank(await load(), query),
      bootstrap: async () => (await load()).filter((entry) => !entry.id.includes('#')).slice(0, 9),
    }),
    [],
  );
  return (
    <Theme theme={ontrackTheme} mode={mode}>
      {/* As text, which comes with this file: Astro would have every page wait for a stylesheet.
          In the body, because the first styles in a page decide the order of all layers. */}
      <style>{css}</style>
      <div onKeyDownCapture={openFirst} {...stylex.props(styles.keys)}>
      <CommandPalette
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        searchSource={source}
        label="Search the docs"
        emptySearchText="Nothing by that name"
        onValueChange={(id: string) => {
          if (id) location.assign(id);
        }}
        renderItem={(entry: Entry) => (
          <span {...stylex.props(styles.row)}>
            <span {...stylex.props(styles.label)}>{entry.label}</span>
            {entry.group && <span {...stylex.props(styles.group)}>{entry.group}</span>}
          </span>
        )}
      />
      </div>
    </Theme>
  );
}

const styles = stylex.create({
  keys: { display: 'contents' },
  row: { display: 'flex', flex: 1, minWidth: 0, justifyContent: 'space-between', gap: '1rem' },
  label: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  group: { flex: 'none', color: color.quiet },
});

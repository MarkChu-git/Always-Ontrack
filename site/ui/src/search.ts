/** One thing the palette can open. The docs build writes all of them to /docs/search.json. */
export interface Entry {
  id: string;
  label: string;
  /** The page it is on, or what kind of thing it is. Empty for a page. */
  group: string;
  /** Words that find it and are not shown. */
  text: string;
}

/** Every word has to be somewhere; where it is decides the order. */
export function rank(entries: readonly Entry[], query: string, limit = 12): Entry[] {
  const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
  if (words.length === 0) return [];
  const scored: [number, Entry][] = [];
  for (const entry of entries) {
    const label = entry.label.toLowerCase();
    const rest = `${entry.group} ${entry.text}`.toLowerCase();
    let score = 0;
    for (const word of words) {
      if (label.startsWith(word)) score += 6;
      else if (label.includes(` ${word}`)) score += 4;
      else if (label.includes(word)) score += 3;
      else if (rest.includes(word)) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (score > 0) scored.push([score, entry]);
  }
  return scored
    .toSorted((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map(([, entry]) => entry);
}

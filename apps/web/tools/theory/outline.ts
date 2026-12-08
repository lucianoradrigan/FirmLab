// Matches a handbook's theory units (index.json) with the PDF's outline, by title: the outline is
// what hyperref writes from the same \section titles, so "Three learning levels" is in both.

/** Lowercase letters and digits only: TeX dashes, quotes and math do not have to agree. */
export const normalise = (title: string): string =>
  title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

export interface OutlineEntry {
  readonly title: string;
  readonly level: number;
  readonly page: number | null;
  readonly top?: number | null;
}
interface IndexLike {
  readonly groups: readonly { readonly id: string; readonly title: string; readonly units: readonly { readonly id: string; readonly title: string }[] }[];
}

/** Each group's and unit's page; `missing`: units that only got an approximate page. */
/** Where a group or unit starts: page, and the heading's height on it (null: top of the page). */
export type Place = readonly [page: number, top: number | null];

export function mapOutline(index: IndexLike, outline: readonly OutlineEntry[]): { pages: Record<string, Place>; missing: string[] } {
  const pages: Record<string, Place> = {};
  const missing: string[] = [];
  let from = 0;
  const find = (title: string): Place | null => {
    const key = normalise(title);
    // In reading order, so a repeated title ("Introduction") takes the next one.
    for (let i = from; i < outline.length; i++) {
      const o = outline[i];
      if (o?.page && (normalise(o.title) === key || normalise(o.title).endsWith(key))) {
        from = i + 1;
        return [o.page, o.top ?? null];
      }
    }
    return null;
  };
  let last: Place = [1, null];
  for (const group of index.groups) {
    const page = find(group.title);
    if (page) pages[group.id] = last = page;
    for (const [i, unit] of group.units.entries()) {
      const p = find(unit.title);
      if (p) {
        pages[unit.id] = last = p;
        continue;
      }
      // A chapter's opening text (before its first section) has no bookmark of its own: it starts
      // on the chapter's page. Anything else unmatched opens where the previous unit did.
      pages[unit.id] = last;
      if (!(i === 0 && page)) missing.push(unit.id);
    }
  }
  return { pages, missing };
}

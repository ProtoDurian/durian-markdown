// Where a wide part may stand (pass 21c, ask 4). A calculator or a stage may leave the text column on a wide screen, but only
// into free space: never over a side nav or a rail beside the column, never past the window. One rule for every part that
// widens (pagecharts.tsx, stage.tsx); the table's CSS (styles/dh.css) states the same rule for a host's grid.
export type Span = { l: number; r: number };

/** The rails (side nav, right rail) a host marks: data-dh-rail, and the docs site's own .toc-side. Only those that take room now. */
export function railsOf(doc: Document = document): Span[] {
  const out: Span[] = [];
  for (const e of Array.from(doc.querySelectorAll("[data-dh-rail], .toc-side"))) {
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) out.push({ l: r.left, r: r.right });
  }
  return out;
}

/**
 * The width and the left margin (from the column's left edge) of a part that widens to `want` px.
 * `col` is the part's box as the column gives it, `page` the window's width without a scrollbar. The part stays `gutter` px (at most 24)
 * from the window's edges and `gap` px from every rail; among the places that keep it over the whole column it takes the one
 * nearest the page's centre. null when there is no more room than the column has (a phone, a narrow window).
 */
export function placeWide(o: { page: number; col: Span; want: number; gutter: number; rails: Span[]; gap: number }): { width: number; ml: number } | null {
  const { page, col, want, rails, gap } = o;
  const gut = Math.min(o.gutter, 24);
  let lo = gut, hi = page - gut;
  for (const rail of rails) {
    if (rail.r <= col.l + 0.5) lo = Math.max(lo, rail.r + gap);
    else if (rail.l >= col.r - 0.5) hi = Math.min(hi, rail.l - gap);
  }
  lo = Math.min(lo, col.l); hi = Math.max(hi, col.r);
  const colW = col.r - col.l;
  const width = Math.min(want, hi - lo);
  if (width <= colW + 1) return null;
  const left = Math.min(Math.max((page - width) / 2, lo, col.r - width), col.l, hi - width);
  return { width, ml: left - col.l };
}

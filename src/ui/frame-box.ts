// The room a part may widen into (pass 21i, fold sizes). Three parts grow past their column on a narrow window: a phone's
// edge-to-edge animation (parts.css .scn), a phone's calculator (pagecharts.tsx) and a wide table (dh.css). They grew to the
// page's width, so inside a framed box (a host's card or bordered section around the document, the Format page's panes)
// they stuck out of the frame by 3 to 25 px at 360 to 740 wide. A part now grows only as far as the inner edge of the
// nearest bordered ancestor, less FRAME_INSET; with no frame it keeps the page, as before.

/** the room between two x positions on the screen; `framed` when a bordered ancestor bounds it */
export type Room = { left: number; right: number; framed: boolean };

/** the space kept between a grown part and the frame's border */
export const FRAME_INSET = 4;

/** a box with a visible border on both sides (the same test as the fold-size check in test/fold-widths-browser.test.ts) */
export function isFrame(s: CSSStyleDeclaration): boolean {
  return parseFloat(s.borderLeftWidth) > 0 && parseFloat(s.borderRightWidth) > 0 && s.borderLeftStyle !== "none" && s.borderRightStyle !== "none" && s.borderLeftColor !== "rgba(0, 0, 0, 0)";
}

/**
 * The room a part (`el`) may grow into: inside the nearest bordered ancestor's border, or the whole page when none is met
 * before `main` or the body. A box that scrolls or clips sideways ends the search (the part grows to the page, as before:
 * the scroller shows it).
 */
export function roomOf(el: Element): Room {
  const doc = el.ownerDocument, win = doc.defaultView, page = doc.documentElement.clientWidth;
  if (!win) return { left: 0, right: page, framed: false };
  for (let q = el.parentElement; q && q !== doc.body && q !== doc.documentElement && q.tagName !== "MAIN"; q = q.parentElement) {
    const s = win.getComputedStyle(q);
    if (s.overflowX !== "visible") break;
    if (isFrame(s)) {
      const r = q.getBoundingClientRect();
      return { left: r.left + parseFloat(s.borderLeftWidth), right: r.right - parseFloat(s.borderRightWidth), framed: true };
    }
  }
  return { left: 0, right: page, framed: false };
}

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

/**
 * A document in a framed box: the room for its edge-to-edge parts before each part has hydrated (parts hydrate as they
 * come near the screen; until then parts.css places them from the page). Set on the document's root, which has hydrated:
 * --dh-bleed-l (from the document's column to the room's left, less FRAME_INSET) and --dh-bleed-w (the room's width,
 * less FRAME_INSET on each side). With no frame both are removed and the page holds, as before. A part, once live, sets
 * its own --bleed-l and --bleed-w (anim.tsx), which come first.
 */
export function fitDocRoom(doc: HTMLElement): void {
  const room = roomOf(doc);
  if (!room.framed) { doc.style.removeProperty("--dh-bleed-l"); doc.style.removeProperty("--dh-bleed-w"); return; }
  const r = doc.getBoundingClientRect(), s = getComputedStyle(doc), col = r.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
  const l = `${(col - room.left - FRAME_INSET).toFixed(2)}px`, w = `${Math.floor(room.right - room.left - 2 * FRAME_INSET)}px`;
  if (doc.style.getPropertyValue("--dh-bleed-l") !== l) doc.style.setProperty("--dh-bleed-l", l);
  if (doc.style.getPropertyValue("--dh-bleed-w") !== w) doc.style.setProperty("--dh-bleed-w", w);
}

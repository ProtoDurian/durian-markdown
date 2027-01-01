// render2: a line's words never cover a card's title. The composed stage puts a line's words chip inside its target, just
// past the arrowhead, when it finds no room on its own line; it keeps an earlier step's words in the gap as taken for
// every step the line shows, so a reply (gt 10's "201 pending", "callback refund.succeeded", gt 05's DNS answers, gt
// 02's ACK, gt 03's GET) sat on the card's title. Here a words chip that covers a card (the top band of a card that holds
// others) moves onto its own line, in the gap, where it covers no card and no other chip shown in its steps; with no such
// place it stays where the stage put it.
import { LINE_H, measure, type Item } from "../../../core/stage-core";
import type { Model } from "../../types";
import { wirePts } from "./wire-pts";
import { idOfBox, isWire, shownAt } from "./items";
import { cardGeos } from "./cards";

type R = { x: number; y: number; w: number; h: number };
const meets = (a: R, b: R) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
type Pts = [number, number][];
/** render2: the distance from pt to a polyline */
// (pass 21k: each segment's start, its vector and its squared length are made once per polyline, not for every point asked; the same arithmetic)
const segs = new WeakMap<Pts, Float64Array>();
const segDist = (pts: Pts, x: number, y: number) => {
  let a = segs.get(pts);
  if (!a) { a = new Float64Array(Math.max(0, pts.length - 1) * 5); for (let j = 1; j < pts.length; j++) { const o = (j - 1) * 5, x0 = pts[j - 1][0], y0 = pts[j - 1][1], dx = pts[j][0] - x0, dy = pts[j][1] - y0; a[o] = x0; a[o + 1] = y0; a[o + 2] = dx; a[o + 3] = dy; a[o + 4] = dx * dx + dy * dy; } segs.set(pts, a); }
  let d = Infinity;
  for (let o = 0; o < a.length; o += 5) { const x0 = a[o], y0 = a[o + 1], dx = a[o + 2], dy = a[o + 3], L = a[o + 4], u = L ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L)) : 0, ex = x - x0 - u * dx, ey = y - y0 - u * dy, q = ex * ex + ey * ey; if (q < d) d = q; }
  return Math.sqrt(d);
};
/** render2: does a polyline run through r (shrunk by 1)? */
// (pass 21k: the four clips of a segment are made without an array each, the arithmetic is the same: this ran millions of times a stage)
const through = (pts: Pts, r: R, m = 1) => { const x0 = r.x + m, y0 = r.y + m, x1 = r.x + r.w - m, y1 = r.y + r.h - m; for (let j = 1; j < pts.length; j++) { const ax = pts[j - 1][0], ay = pts[j - 1][1], bx = pts[j][0], by = pts[j][1]; let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay; let ok = true; for (let k = 0; k < 4; k++) { const p = k === 0 ? -dx : k === 1 ? dx : k === 2 ? -dy : dy, q = k === 0 ? ax - x0 : k === 1 ? x1 - ax : k === 2 ? ay - y0 : y1 - ay; if (p === 0) { if (q < 0) { ok = false; break; } continue; } const t = q / p; if (p < 0) { if (t > t1) { ok = false; break; } if (t > t0) t0 = t; } else { if (t < t0) { ok = false; break; } if (t < t1) t1 = t; } } if (ok && t1 > t0) return true; } return false; };
type Wire = Extract<Item, { k: "path" }>;
/** pass 21b r4: a words chip reads as its own line's label when that line is the nearest to it and within 16 px (drop-off inside its
 *  van, the van's border between it and its line, is 16 px off) */
const NEAR = 16;
const readsAs = (r: R, ownLine: Wire, mine: Wire[], near = NEAR) => { const g = rectGap(wirePts(ownLine), r); return g <= near && !mine.some((p) => p.id !== ownLine.id && rectGap(wirePts(p), r) < g); };
/** pass 21b r4: chips with the same words in the same step take different lines of those words, the nearest way round (cards inside
 *  cards' two "next"s both took shelve -> lend, the nearest line with their words, and read as its labels) */
function linesForSameWords(out: Item[], chipIdx: number[], model: Model, lines: Wire[]): Map<number, Wire> {
  const res = new Map<number, Wire>(), groups = new Map<string, number[]>();
  for (const i of chipIdx) { const it = out[i]; if (it.k !== "box" || it.bar?.["edge-label"] === undefined) continue; const key = `${it.bar["edge-label"]}|${it.from ?? 0}`; groups.set(key, [...(groups.get(key) ?? []), i]); }
  for (const idx of groups.values()) {
    if (idx.length < 2 || idx.length > 5) continue;
    const it0 = out[idx[0]] as Extract<Item, { k: "box" }>, label = it0.bar!["edge-label"];
    const said = (model.steps[(it0.from ?? 0) - 1]?.facts ?? []).flatMap((x) => (x.k === "rel" && x.words === label && model.relations[x.rel] ? [model.relations[x.rel]] : []));
    // pass 21b r5: the lines drawn in that step, one each, the way the words go (a stage keeps a line item per step: the handshake's
    // blue SYN took step 2's server -> router line, the reverse of the red one)
    const ls = [...new Map(lines.filter((p) => shownAt(p, it0.from ?? 0) && said.some((r) => p.id === `${r.from}>${r.to}`)).map((p) => [p.id, p] as const)).values()];
    if (ls.length < idx.length) continue;
    const cost = (i: number, p: Wire) => { const b = out[i] as R; return segDist(wirePts(p), b.x + b.w / 2, b.y + b.h / 2); };
    let best: number[] = [], bc = Infinity;
    const go = (k: number, used: number[], c: number) => { if (c >= bc) return; if (k === idx.length) { bc = c; best = used.slice(); return; } for (let j = 0; j < ls.length; j++) if (!used.includes(j)) { used.push(j); go(k + 1, used, c + cost(idx[k], ls[j])); used.pop(); } };
    go(0, [], 0);
    if (best.length) idx.forEach((i, k) => res.set(i, ls[best[k]]));
  }
  return res;
}
/** pass 21b r5: how far a words chip keeps off a card's edge: 2 px of clear ink between the card's painted border (1.6 px either side
 *  of its edge, lit) and the chip's own (1.6 px outside it, lit): "next" sat 4 px from the nested check in card, 0.8 px of ink */
const RIM = 2 + 1.6 + 1.6;
const HEAD = 28; // a holder's heading band (its title)
const CH = 20;   // a chip's height (stage-core chip)
const PAD = 14;

/** the items with every line-words chip that covers a card moved onto its line; a new array (moved items are copies) */
export function chipsOffTitles(items: Item[], model: Model, last: number, width: number, height = Infinity): Item[] {
  const holders = new Set(Object.values(model.things).flatMap((t) => (t.parent ? [t.parent] : [])));
  const known = new Set(Object.keys(model.things));
  const steps = (it: Item) => { const out: number[] = []; for (let k = 1; k <= last; k++) if (shownAt(it, k)) out.push(k); return out; };
  // the cards at a step: a holder only by its heading (its title and lines, down to the first card it holds)
  const cardsAt = new Map<number, R[]>();
  const cards = (k: number): R[] => {
    let hit = cardsAt.get(k); if (hit) return hit;
    const boxes = new Map<string, R>();
    for (const it of items) {
      if (it.k !== "box" || !it.id || !shownAt(it, k) || /(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "")) continue;
      const id = idOfBox(it.id)!; if (known.has(id)) boxes.set(id, { x: it.x, y: it.y, w: it.w, h: it.h });
    }
    hit = [...boxes].map(([id, r]) => {
      if (!holders.has(id)) return r;
      const kids = Object.values(model.things).filter((t) => t.parent === id).map((t) => boxes.get(t.id)).filter((b): b is R => !!b && b.y > r.y);
      return { ...r, h: kids.length ? Math.max(HEAD, Math.min(...kids.map((b) => b.y)) - r.y - 2) : Math.min(r.h, HEAD) };
    });
    cardsAt.set(k, hit); return hit;
  };
  const out = items.slice();
  // the stage's tag chips (a box chip with no line's words): drawn on the strip above a card
  const tags = (k: number): R[] => out.flatMap((t) => (t.k === "box" && /(^|\s)stg-chip(\s|$)/.test(t.cls ?? "") && (t as { bar?: Record<string, unknown> }).bar?.["edge-label"] === undefined && shownAt(t, k) ? [t as R] : []));
  const chipBoxes = () => out.flatMap((it, i) => (it.k === "box" && /(^|\s)stg-chip(\s|$)/.test(it.cls ?? "") ? [{ i, it }] : []));
  // a chip the stage left off the stage (gt 05's second "198.51.100.20", under it) takes its place first: the room by its
  // line is its own before a chip over a title takes it
  const off = (it: Item) => it.k === "box" && (it.y < 0 || it.y + it.h > height - 1);
  for (const { i, it } of chipBoxes().sort((a, b) => Number(off(b.it)) - Number(off(a.it)))) {
    if (it.k !== "box") continue;
    const label = (it as { bar?: Record<string, unknown> }).bar?.["edge-label"]; if (label === undefined) continue;
    const S = steps(it); if (!S.length) continue;
    const own = new Set<number>(); for (let j = i + 1; j < out.length && out[j].k === "text" && (out[j] as { f?: string }).f === "chip"; j++) own.add(j); // its words
    const box: R = { x: it.x, y: it.y, w: it.w, h: it.h };
    const covered = S.flatMap((k) => cards(k).filter((c) => meets(box, c)));
    const below = box.y + box.h > height - 1 || box.y < 0; // under (or over) the stage: cut off
    // a card's tag (its state chip on the strip above it: gt 05's "300 s") is covered as a title is
    const tagged = S.flatMap((k) => tags(k).filter((c) => meets(box, c)));
    // the stage's own words shown in its steps (lane headings, notes, a line's tone words): a moved chip covers none
    const words = (k: number): R[] => out.flatMap((t, j) => {
      if (t.k !== "text" || own.has(j) || !shownAt(t, k) || !t.s) return [];
      const tw = measure(t.s, t.f), x = t.anchor === "middle" ? t.x - tw / 2 : t.anchor === "end" ? t.x - tw : t.x;
      return [{ x: x - 2, y: t.y - 13, w: tw + 4, h: 17 }];
    });
    const others = (k: number) => chipBoxes().filter((o) => o.i !== i && o.it.k === "box" && shownAt(o.it, k)).map((o) => o.it as R);
    // render2 (page2's review, 390): a chip on another line's chip ("redirect to /authorize" on "click Sign in") or on the
    // stage's words (gt 05's "198.51.100.20" on the lane word "Resolver") moves as one on a title does
    const onChip = S.some((k) => others(k).some((c) => meets(box, c))), onWords = S.some((k) => words(k).some((c) => meets(box, c)));
    const lines = out.filter((p): p is Extract<Item, { k: "path" }> => p.k === "path" && isWire(p) && S.some((k) => shownAt(p, k)));
    // render2 (page2's review at 390): its own line is the connector that comes in the step it does, the nearest; a chip far
    // from it (gt 03's GET in the browser's column, gt 10's callback on the provider-bank lines) or that another line runs
    // through moves onto its own line
    // (else the line the step's own words are on: `p -> sb: callback ...` names it, the stage's wire is "p>sb")
    const said = (model.steps[((it as { from?: number }).from ?? 0) - 1]?.facts ?? []).flatMap((x) => (x.k === "rel" && x.words === label && model.relations[x.rel] ? [model.relations[x.rel]] : [])); // every line the step says these words on (gt 05 says one answer twice)
    const byWords = lines.filter((p) => said.some((r) => (p as { id?: string }).id === `${r.from}>${r.to}` || (p as { id?: string }).id === `${r.to}>${r.from}`));
    const ownLine = (byWords.length ? byWords : lines.filter((p) => (p as { from?: number }).from === (it as { from?: number }).from)).sort((a, b) => segDist(a.pts, box.x + box.w / 2, box.y + box.h / 2) - segDist(b.pts, box.x + box.w / 2, box.y + box.h / 2))[0];
    const crossedBy = (r: R) => S.some((k) => lines.some((p) => p !== ownLine && shownAt(p, k) && through(p.pts, r)));
    const far = !!ownLine && segDist(ownLine.pts, box.x + box.w / 2, box.y + box.h / 2) > 36;
    if (!covered.length && !below && !tagged.length && !onChip && !onWords && !far && !crossedBy(box)) continue;
    // its line: its own, else a connector shown in its steps with an end at a card it covers, the nearest to it
    const near = (pt: [number, number], c: R) => pt[0] >= c.x - 8 && pt[0] <= c.x + c.w + 8 && pt[1] >= c.y - 8 && pt[1] <= c.y + c.h + 8 + 40;
    const mid = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const dist = (p: Extract<Item, { k: "path" }>) => Math.min(...p.pts.map(([x, y]) => Math.hypot(x - mid.x, y - mid.y)));
    const nearest = (covered.length ? lines.filter((p) => covered.some((c) => near(p.pts[0], c) || near(p.pts[p.pts.length - 1], c))) : lines).sort((a, b) => dist(a) - dist(b))[0];
    const mine = ownLine ?? nearest;
    if (!mine) continue;
    // its own line first, then (no room by it: a short line boxed in) the nearest line, as before
    const tryLines = [...new Set([ownLine, nearest].filter((p): p is Extract<Item, { k: "path" }> => !!p))];
    const alongOn = (ln: Extract<Item, { k: "path" }>, f: number): [number, number] => { const mine = ln; const len = mine.pts.slice(1).reduce((a, q, j) => a + Math.hypot(q[0] - mine.pts[j][0], q[1] - mine.pts[j][1]), 0);
      let d = len * f;
      for (let j = 1; j < mine.pts.length; j++) {
        const [x0, y0] = mine.pts[j - 1], [x1, y1] = mine.pts[j], sl = Math.hypot(x1 - x0, y1 - y0);
        if (d <= sl || j === mine.pts.length - 1) { const u = sl ? Math.min(1, d / sl) : 0; return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u]; }
        d -= sl;
      }
      return mine.pts[0];
    };
    let strict = true; // render2: first where no other line runs through it, then (none) anywhere else free
    const free = (r: R) => r.x >= PAD - 0.5 && r.x + r.w <= width - PAD + 0.5 && r.y >= 2 && r.y + r.h <= height - 1 && S.every((k) => !cards(k).some((c) => meets(r, c)) && !others(k).some((c) => meets(r, c)) && !words(k).some((c) => meets(r, c))) && (!strict || !crossedBy(r));
    let spot: R | null = null;
    // a chip moved only because a line runs through it takes no place another line runs through
    const must = covered.length > 0 || below || tagged.length > 0 || onChip || onWords || far;
    for (const ln of tryLines) { if (spot) break;
    for (const pass of must ? [true, false] : [true]) { strict = pass; if (spot) break;
    for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
      const [x, y] = alongOn(ln, f);
      // over or under the line, then (render2: a phone's vertical lines) beside it, then a little further off
      const spots: [number, number][] = [[x - box.w / 2, y - CH - 4], [x - box.w / 2, y + 4], [x - box.w / 2, y - CH - 16], [x - box.w / 2, y + 16],
        [x + 6, y - CH / 2], [x - box.w - 6, y - CH / 2], [x - box.w / 2, y - CH - 28], [x - box.w / 2, y + 28]];
      for (const [sx, top] of spots) {
        const r = { x: Math.max(PAD, Math.min(width - PAD - box.w, sx)), y: top, w: box.w, h: box.h };
        if (free(r)) { spot = r; break; }
      }
      if (spot) break;
    }
    }
    // no room on its line (a gap narrower than the words): just over the card it covered, then just under it, near the line's end
    if (!spot) {
      const end = mine.pts[mine.pts.length - 1];
      for (const c of covered) for (const top of [c.y - CH - 4, c.y + c.h + 4]) for (const x of [end[0], c.x + c.w / 2, c.x + box.w / 2 + 6, c.x + c.w - box.w / 2 - 6]) {
        const r = { x: Math.max(PAD, Math.min(width - PAD - box.w, x - box.w / 2)), y: top, w: box.w, h: box.h };
        if (!spot && free(r)) spot = r;
      }
    }
    // a chip on a tag: beside the tag on its strip, else just over it; a chip off the stage: slid back onto it, where it was
    if (!spot) for (const t of tagged) for (const [x, y] of [[t.x - box.w - 6, t.y], [t.x + t.w + 6, t.y], [t.x + t.w / 2 - box.w / 2, t.y - CH - 4]]) {
      const r = { x: Math.max(PAD, Math.min(width - PAD - box.w, x)), y, w: box.w, h: box.h };
      if (!spot && free(r)) spot = r;
    }
    // render2: a chip on another chip with no room by its line (a line a few px long between two cards: gt 03 at 390): just
    // under the other chip, else over it, else beside it on its row
    if (!spot && onChip) for (const o of S.flatMap((k) => others(k).filter((c) => meets(box, c)))) for (const [x, y] of [[box.x, o.y + o.h + 2], [o.x, o.y + o.h + 2], [box.x, o.y - box.h - 2], [o.x + o.w + 4, o.y], [o.x - box.w - 4, o.y]]) {
      const r = { x: Math.max(PAD, Math.min(width - PAD - box.w, x)), y, w: box.w, h: box.h };
      if (!spot && free(r)) spot = r;
    }
    if (!spot && below) for (const dx of [0, -box.w / 2, box.w / 2, -box.w, box.w]) {
      const r = { x: Math.max(PAD, Math.min(width - PAD - box.w, box.x + dx)), y: Math.max(2, Math.min(height - 1 - box.h, box.y)), w: box.w, h: box.h };
      if (!spot && free(r)) spot = r;
    }
    }
    if (!spot) continue;
    const dx = spot.x - box.x, dy = spot.y - box.y;
    out[i] = { ...it, x: it.x + dx, y: it.y + dy };
    // its words: the chip texts right after its box
    for (let j = i + 1; j < out.length; j++) { const t = out[j]; if (t.k !== "text" || t.f !== "chip") break; out[j] = { ...t, x: t.x + dx, y: t.y + dy }; }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// B1 / B3 (pass 19, Kirin's pick A): a line's words never sit on a line or an arrow. chipsOffTitles above keeps them off the
// cards; this runs after it. A words chip that still has a line of its steps (its own too) running through it, or an arrowhead
// at its edge, moves to the nearest place by its own line that is clear of every line, card, chip and word of its steps.
// With no such place within 38 px of its line it stays where it was (nothing gets worse).

/** the gap between a polyline and a rect (0 when it runs through it) */
const ptRect = (x: number, y: number, r: R) => { const gx = Math.max(r.x - x, 0, x - r.x - r.w), gy = Math.max(r.y - y, 0, y - r.y - r.h); return Math.sqrt(gx * gx + gy * gy); };
export const rectGap = (pts: Pts, r: R) => { if (through(pts, r, 0)) return 0; let d = Infinity; for (const [x, y] of pts) d = Math.min(d, ptRect(x, y, r)); for (const [cx, cy] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]] as [number, number][]) d = Math.min(d, segDist(pts, cx, cy)); return d; };
const clearOf = (pts: Pts, r: R, m: number) => through(pts, r, -m) || [pts[0], pts[pts.length - 1]].some(([x, y]) => x > r.x - 8 && x < r.x + r.w + 8 && y > r.y - 8 && y < r.y + r.h + 8);

export function chipsOffLines(items: Item[], model: Model, last: number, width: number, height = Infinity): Item[] {
  const out = items.slice();
  const known = new Set(Object.keys(model.things)), holders = new Set(Object.values(model.things).flatMap((t) => (t.parent ? [t.parent] : [])));
  const lines = out.filter((p): p is Extract<Item, { k: "path" }> => p.k === "path" && isWire(p));
  const cardsAt = new Map<number, R[]>();
  const cards = (k: number): R[] => {
    let hit = cardsAt.get(k); if (hit) return hit;
    const boxes = new Map<string, R>();
    for (const it of out) { if (it.k !== "box" || !it.id || !shownAt(it, k) || /(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "")) continue; const id = idOfBox(it.id)!; if (known.has(id)) boxes.set(id, { x: it.x, y: it.y, w: it.w, h: it.h }); }
    hit = [...boxes].map(([id, r]) => {
      if (!holders.has(id)) return r;
      const kids = Object.values(model.things).filter((t) => t.parent === id).map((t) => boxes.get(t.id)).filter((b): b is R => !!b && b.y > r.y);
      return { ...r, h: kids.length ? Math.max(HEAD, Math.min(...kids.map((b) => b.y)) - r.y - 2) : Math.min(r.h, HEAD) };
    });
    cardsAt.set(k, hit); return hit;
  };
  const chipIdx = out.flatMap((it, i) => (it.k === "box" && /(^|\s)stg-chip(\s|$)/.test(it.cls ?? "") ? [i] : []));
  // pass 21 (place): a holder's whole outline, not only its heading (cards() above): words across it hide its border (cards
  // inside cards' "drop-off" sat across the book van's and the readers' outlines, below their headings)
  // pass 21b: EVERY card's outline, not only a holder's: a card inside a card has a border too (cards inside cards' "drop-off"
  // sat 0.7 px under the nested "evening run" card; "next" across the desk's "lend" and "shelve" cards)
  const rimsAt = new Map<number, R[]>();
  // pass 21b r5: a pill token (cards.ts draws it in its card's slot) has an outline too: every slot of every card, at every step (pills
  // that move's "trays" sat 2 px over p1). A chip keeps off them as off a card
  const pillSlots: R[] = Object.values(model.things).some((t) => t.shape === "pill") ? Object.values(cardGeos(out, model)).flatMap((g) => Object.values(g.pills)) : [];
  const rimBoxes = (k: number): R[] => {
    let hit = rimsAt.get(k); if (hit) return hit;
    hit = out.flatMap((it) => (it.k === "box" && it.id && shownAt(it, k) && !/(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "") && known.has(idOfBox(it.id)!) ? [{ x: it.x, y: it.y, w: it.w, h: it.h }] : []));
    hit = [...hit, ...pillSlots]; // pass 21b r5
    rimsAt.set(k, hit); return hit;
  };
  // place r3: 4 px from the edge (a border is drawn up to 1.6 px either side of it), so 2 px of the eye's gap stay clear
  let rim = RIM; // pass 21b r5: RIM where there is room, else 4 px (below)
  const across = (r: R, k: number) => { const p = { x: r.x - rim, y: r.y - rim, w: r.w + 2 * rim, h: r.h + 2 * rim }; return rimBoxes(k).some((h) => meets(p, h) && !(p.x >= h.x && p.y >= h.y && p.x + p.w <= h.x + h.w && p.y + p.h <= h.y + h.h)); };
  const sameWords = linesForSameWords(out, chipIdx, model, lines); // pass 21b r4
  for (const i of chipIdx) {
    const it0 = out[i]; if (it0.k !== "box") continue;
    const label = it0.bar?.["edge-label"]; if (label === undefined) continue;
    const S: number[] = []; for (let k = 1; k <= last; k++) if (shownAt(it0, k)) S.push(k);
    if (!S.length) continue;
    const mine = lines.filter((p) => S.some((k) => shownAt(p, k)));
    const box: R = { x: it0.x, y: it0.y, w: it0.w, h: it0.h };
    // its own line: the one the step's words are written on, else the nearest of the line's steps
    const said = (model.steps[(it0.from ?? 0) - 1]?.facts ?? []).flatMap((x) => (x.k === "rel" && x.words === label && model.relations[x.rel] ? [model.relations[x.rel]] : []));
    // (format 12: the words of a line drawn from the start are on the line itself, no step says them)
    if (model.origin === "format12" && !said.length) said.push(...Object.values(model.relations).filter((r) => r.setup && r.label === label));
    const byWords = mine.filter((p) => said.some((r) => p.id === `${r.from}>${r.to}` || p.id === `${r.to}>${r.from}`));
    const cx0 = box.x + box.w / 2, cy0 = box.y + box.h / 2, d0 = (p: Extract<Item, { k: "path" }>) => segDist(wirePts(p), cx0, cy0);
    const ownLine = sameWords.get(i) ?? (byWords.length ? byWords : mine).slice().sort((a, b) => d0(a) - d0(b))[0];
    if (!ownLine) continue;
    // pass 21b r4: a chip whose words another line of its step also carries keeps to its own line (it carries it: chipsToKey reads
    // it), and moves when it does not read as that line's label (only such chips: the same rule for every chip moved some 200 chips elsewhere)
    const twin = sameWords.has(i);
    const it = twin ? { ...it0, bar: { ...it0.bar, "edge-line": ownLine.id } } : it0; out[i] = it;
    const onSay = S.some((k) => chipIdx.some((j) => j !== i && isSay(out[j]) && shownAt(out[j], k) && meets(box, out[j] as R)));
    const onRim = S.some((k) => across(box, k)); // pass 21 (place)
    // pass 21b r5: on a border at place r3's 4 px (the far places below are for those only: the cache stampede's "lock home:feed", 4.5 px
    // under the cache card, went 40 px off its line on a phone, where it is a number)
    rim = 4; const onRim4 = S.some((k) => across(box, k)); rim = RIM;
    const reads = !twin || readsAs(box, ownLine, mine);
    // format 12: words nearer to another arrow than to their own read as a second name of that arrow (an 18 px arrow between two cards of
    // a phone's row had its "6" 5 px from the arrow "7" under the row, and 52 px from itself)
    const stray = (r: R) => { const g = rectGap(wirePts(ownLine), r); return mine.some((p) => p.id !== ownLine.id && rectGap(wirePts(p), r) < g); };
    const strays = model.origin === "format12" && !twin && byWords.length > 0 && stray(box);
    const clear = !onSay && !onRim && reads && !mine.some((p) => through(wirePts(p), box, -2));
    if (!strays && clear) continue; // (a chip within 2 px of a line counts: its lit border is 3 px wide)
    const own = new Set<number>(); for (let j = i + 1; j < out.length && out[j].k === "text" && (out[j] as { f?: string }).f === "chip"; j++) own.add(j);
    const others = (k: number) => chipIdx.filter((j) => j !== i).map((j) => out[j]).filter((o) => o.k === "box" && shownAt(o, k)) as R[];
    const words = (k: number): R[] => out.flatMap((t, j) => {
      if (t.k !== "text" || own.has(j) || !shownAt(t, k) || !t.s) return [];
      const tw = measure(t.s, t.f), x = t.anchor === "middle" ? t.x - tw / 2 : t.anchor === "end" ? t.x - tw : t.x;
      return [{ x: x - 2, y: t.y - 13, w: tw + 4, h: 17 }];
    });
    // pass 21b r5: all but the card rim once per place (the rim is tried at 5.2 px, then 4)
    const base = new Map<R, boolean>();
    const free = (r: R) => { let ok = base.get(r);
      if (ok === undefined) base.set(r, ok = r.x >= PAD - 0.5 && r.x + r.w <= width - PAD + 0.5 && r.y >= 2 && r.y + r.h <= height - 1
        && S.every((k) => !cards(k).some((c) => meets(r, c)) && !others(k).some((c) => meets(r, c)) && !words(k).some((c) => meets(r, c)))
        && !pillSlots.some((c) => meets(r, c)) && !mine.some((p) => clearOf(wirePts(p), r, 4)));
      return ok && S.every((k) => !across(r, k)); };
    const candFor = (line: Wire) => {
    const along = (f: number): [number, number] => { const pts = wirePts(line); const len = pts.slice(1).reduce((a, q, j) => a + Math.hypot(q[0] - pts[j][0], q[1] - pts[j][1]), 0); let d = len * f; for (let j = 1; j < pts.length; j++) { const sl = Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]); if (d <= sl || j === pts.length - 1) { const u = sl ? Math.min(1, d / sl) : 0; return [pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * u, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * u]; } d -= sl; } return pts[0]; };
    // the chip stays by its line: within 38 px of it; a chip on its OWN line, with no such place, may go to 52 px
    const onOwnLine = through(wirePts(line), box, 0);
    const cand: { r: R; d: number }[] = [];
    // pass 21k: a place farther than 42 px from the line's bounding box is farther than 42 px from the line (neither branch below takes it): skipped
    // without measuring, 7 x 49 x 49 places a chip
    const lp = wirePts(line); let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const [px, py] of lp) { if (px < bx0) bx0 = px; if (px > bx1) bx1 = px; if (py < by0) by0 = py; if (py > by1) by1 = py; }
    // (format 12: an arrow in a gap with another one right under it has its clear place over the cards, up to 64 px from it)
    const far = strays ? 64 : 42, tall = strays ? 88 : 64;
    for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
      const [x, y] = along(f);
      for (let dy = -tall; dy <= tall; dy += 4) for (let dx = -96; dx <= 96; dx += 4) {
        const r = { x: Math.max(PAD, Math.min(width - PAD - box.w, x - box.w / 2 + dx)), y: y - CH / 2 + dy, w: box.w, h: box.h };
        // router pass (B1 finish): how far the chip's edge is from its line (a wide chip beside an upright line has its middle far off)
        const gx = Math.max(bx0 - (r.x + r.w), r.x - bx1, 0), gy = Math.max(by0 - (r.y + r.h), r.y - by1, 0);
        if (gx * gx + gy * gy > far * far + 1e-6) continue;
        const d = rectGap(lp, r);
        if (d <= 28) cand.push({ r, d: Math.hypot(dx, dy * 1.4) + Math.abs(f - 0.5) * 30 });
        // pass 21b: so may a chip on a card's border (a key's "two wheels" under a 24 px gap: the room is 4 px lower, 30 px off)
        else if (d <= far && (onOwnLine || onRim4 || strays)) cand.push({ r, d: 1000 + d });
      }
    }
    cand.sort((a, b) => a.d - b.d);
    return cand;
    };
    const cand = candFor(ownLine); // (its rects are free's keys)
    let spot: R | undefined;
    // pass 21b r5: RIM off every card's edge (2 px of clear ink) where there is room. A twin: by its own line, else anywhere free, else
    // the nearest line with its words; never 4 px (the Layers page's blue "the server's flight" fitted by its line only 4.3 px inside
    // the home router card: 1 px of ink; on a phone it is then a number by its line, chipsToKey). Any other chip as before (the first
    // free place), RIM off where that reads as its line's label as well as the 4 px one does, else 4 px (cards inside cards' "drop-off"
    // on desktop: the gap between the readers' cards is 30 px, a 20 px pill needs 30.4 px; at 768 px the only place 5.2 px off is 36 px
    // from its line)
    const first = (m: number, readable: boolean) => { rim = m; const r = cand.find((c) => free(c.r) && (!readable || readsAs(c.r, ownLine, mine)))?.r; rim = RIM; return r; };
    if (twin) {
      spot = first(RIM, true) ?? first(RIM, false);
      if (!spot) { const near = (byWords.length ? byWords : mine).slice().sort((x, y) => d0(x) - d0(y))[0];
        if (near && near.id !== ownLine.id) { spot = candFor(near).find((c) => free(c.r))?.r; if (spot) it.bar = { ...it.bar, "edge-line": near.id }; } }
    } else if (strays && (spot = cand.find((c) => !stray(c.r) && free(c.r))?.r)) { /* by its own arrow */
    } else if (!clear) { // (words that only stood nearer to another arrow, with no clear place by their own, stay where they were)
      const reads = (r?: R) => !!r && readsAs(r, ownLine, mine), s5 = first(RIM, false);
      if (s5 && reads(s5)) spot = s5; else { const s4 = first(4, false); spot = s5 && !reads(s4) ? s5 : s4; }
    }
    rim = RIM;
    if (!spot) continue;
    const dx = spot.x - box.x, dy = spot.y - box.y;
    out[i] = { ...it, x: it.x + dx, y: it.y + dy };
    for (const j of own) { const t = out[j]; if (t.k === "text") out[j] = { ...t, x: t.x + dx, y: t.y + dy }; }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// B1 finish (pass 19, router lane): a say's bubble is opaque, so a line that runs under it looks cut (gt 11's "6 copies of one
// query" and "5 requests wait": the u-shaped line under the row ran through them). The stage reserves a say's room under its
// card before it routes the lines, and a route round the say is often a long way round the stage. So the line keeps its short
// way, and the say moves: down under the line, or along it, still under its card (its top within 44 px of the card's foot, and
// over part of the card), clear of every line, card, chip and word of its step. With no such place it stays.

/** a say: a chip under a card in one step (a tag is drawn to the story's end, a line's words carry `edge-label`) */
const isSay = (it: Item) => it.k === "box" && /(^|\s)stg-chip(\s|$)/.test(it.cls ?? "") && it.bar?.kind === "chip" && it.bar["edge-label"] === undefined && !it.on && !!it.from && it.to === it.from;

export function saysOffLines(items: Item[], model: Model, last: number, width: number, height = Infinity): Item[] {
  const out = items.slice();
  const known = new Set(Object.keys(model.things)), holders = new Set(Object.values(model.things).flatMap((t) => (t.parent ? [t.parent] : [])));
  const lines = out.filter((p): p is Extract<Item, { k: "path" }> => p.k === "path" && isWire(p));
  const boxesAt = (k: number) => { const m = new Map<string, R>(); for (const it of out) { if (it.k !== "box" || !it.id || !shownAt(it, k) || /(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "")) continue; const id = idOfBox(it.id)!; if (known.has(id)) m.set(id, { x: it.x, y: it.y, w: it.w, h: it.h }); } return m; };
  const chipIdx = out.flatMap((it, i) => (it.k === "box" && /(^|\s)stg-chip(\s|$)/.test(it.cls ?? "") ? [i] : []));
  for (const i of chipIdx) {
    const it = out[i]; if (it.k !== "box" || !isSay(it)) continue;
    const k = it.from!; if (k > last) continue;
    const box: R = { x: it.x, y: it.y, w: it.w, h: it.h };
    const mine = lines.filter((p) => shownAt(p, k));
    if (!mine.some((p) => through(wirePts(p), box, -2))) continue;
    const own = new Set<number>(); for (let j = i + 1; j < out.length && out[j].k === "text" && (out[j] as { f?: string }).f === "chip"; j++) own.add(j);
    const boxes = boxesAt(k);
    // its card: the nearest card whose foot is over it (a stacked say stands under the one before it)
    const card = [...boxes.values()].filter((c) => c.y + c.h <= box.y + 1 && c.x < box.x + box.w && box.x < c.x + c.w).sort((a, b) => b.y + b.h - (a.y + a.h))[0];
    if (!card) continue;
    const cards = [...boxes].map(([id, r]) => {
      if (!holders.has(id)) return r;
      const kids = Object.values(model.things).filter((t) => t.parent === id).map((t) => boxes.get(t.id)).filter((b): b is R => !!b && b.y > r.y);
      return { ...r, h: kids.length ? Math.max(HEAD, Math.min(...kids.map((b) => b.y)) - r.y - 2) : Math.min(r.h, HEAD) };
    });
    // a say goes before a line's words: those move after it (chipsOffLines moves a words chip off a say)
    const others = chipIdx.filter((j) => j !== i).map((j) => out[j]).filter((o) => o.k === "box" && shownAt(o, k) && o.bar?.["edge-label"] === undefined) as R[];
    const edgeWords = new Set(chipIdx.flatMap((j) => { const o = out[j]; return o.k === "box" && o.bar?.["edge-label"] !== undefined ? [j + 1] : []; }));
    const words = out.flatMap((t, j) => {
      if (edgeWords.has(j) || (t.k === "text" && t.f === "chip" && j > 0 && out[j - 1].k === "text" && edgeWords.has(j - 1))) return [];
      if (t.k !== "text" || own.has(j) || !shownAt(t, k) || !t.s) return [];
      const tw = measure(t.s, t.f), x = t.anchor === "middle" ? t.x - tw / 2 : t.anchor === "end" ? t.x - tw : t.x;
      return [{ x: x - 2, y: t.y - 13, w: tw + 4, h: 17 }];
    });
    const free = (r: R) => r.x >= PAD - 0.5 && r.x + r.w <= width - PAD + 0.5 && r.y >= 2 && r.y + r.h <= height - 1
      && !cards.some((c) => meets(r, c)) && !others.some((c) => meets(r, c)) && !words.some((c) => meets(r, c))
      && !mine.some((p) => clearOf(wirePts(p), r, 3));
    const foot = card.y + card.h, cand: { r: R; d: number }[] = [];
    const reach = Math.max(96, box.w + 24); // a wide say steps past an upright line under its middle
    for (let dy = -(box.y - foot - 3); dy <= 48; dy += 2) for (let dx = -reach; dx <= reach; dx += 4) {
      const r = { x: Math.max(PAD, Math.min(width - PAD - box.w, box.x + dx)), y: box.y + dy, w: box.w, h: box.h };
      if (r.y - foot > 44 + (box.y - foot) || Math.min(r.x + r.w, card.x + card.w) - Math.max(r.x, card.x) < Math.min(24, r.w / 2)) continue; // under its card
      cand.push({ r, d: Math.abs(r.x - box.x) * 1.5 + Math.abs(r.y - box.y) });
    }
    cand.sort((a, b) => a.d - b.d);
    const spot = cand.find((c) => free(c.r))?.r; if (!spot) continue;
    const dx = spot.x - box.x, dy = spot.y - box.y;
    out[i] = { ...it, x: it.x + dx, y: it.y + dy };
    for (const j of own) { const t = out[j]; if (t.k === "text") out[j] = { ...t, x: t.x + dx, y: t.y + dy }; }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// B1 finish (pass 19, router lane, owner pick A469): a numbered key. A line's words chip that still sits on a line (or on another
// chip) after the passes above has no free spot near its line. On a phone it becomes a small number beside its line (never on
// it), and its words go to a numbered key under the picture ("1  30 crates"): the same number in both. A wider stage first looks
// further from the line (up to 60 px); only a chip with no spot even there takes a number. The numbers run in the order the
// chips first show (step, then top to bottom, left to right), so a chip keeps its number over the steps it shows in.

const MARK = 18; // the number's disc
export type KeyEntry = { n: number; s: string };
/** the key of one step: the numbered words of the chips shown at that step, in number order */
export function keyAt(items: Item[], k: number): KeyEntry[] {
  return items.flatMap((it) => (it.k === "box" && typeof it.bar?.mark === "number" && shownAt(it, k) ? [{ n: it.bar.mark as number, s: String(it.bar["edge-label"]) }] : [])).sort((a, b) => a.n - b.n);
}

export function chipsToKey(items: Item[], model: Model, last: number, width: number, height = Infinity, phone = false, /** "phone: columns" keeps its columns: words on a card or out of the picture move too, whole beside their line where that has a free place, else as a number */ all = false): Item[] {
  const out = items.slice();
  const known = new Set(Object.keys(model.things)), holders = new Set(Object.values(model.things).flatMap((t) => (t.parent ? [t.parent] : [])));
  const lines = out.filter((p): p is Extract<Item, { k: "path" }> => p.k === "path" && isWire(p));
  const cardsAt = new Map<number, R[]>();
  const cards = (k: number): R[] => {
    let hit = cardsAt.get(k); if (hit) return hit;
    const boxes = new Map<string, R>();
    for (const it of out) { if (it.k !== "box" || !it.id || !shownAt(it, k) || /(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "")) continue; const id = idOfBox(it.id)!; if (known.has(id)) boxes.set(id, { x: it.x, y: it.y, w: it.w, h: it.h }); }
    hit = [...boxes].map(([id, r]) => {
      if (!holders.has(id)) return r;
      const kids = Object.values(model.things).filter((t) => t.parent === id).map((t) => boxes.get(t.id)).filter((b): b is R => !!b && b.y > r.y);
      return { ...r, h: kids.length ? Math.max(HEAD, Math.min(...kids.map((b) => b.y)) - r.y - 2) : Math.min(r.h, HEAD) };
    });
    cardsAt.set(k, hit); return hit;
  };
  const chipIdx = out.flatMap((it, i) => (it.k === "box" && /(^|\s)stg-chip(\s|$)/.test(it.cls ?? "") ? [i] : []));
  const stepsOf = (it: Item) => { const S: number[] = []; for (let k = 1; k <= last; k++) if (shownAt(it, k)) S.push(k); return S; };
  const ownText = (i: number) => { const own: number[] = []; for (let j = i + 1; j < out.length && out[j].k === "text" && (out[j] as { f?: string }).f === "chip"; j++) own.push(j); return own; };
  const nearOther = new Set<number>(); // (all) words that lie on nothing, but nearer to another arrow than to their own: they move if they can, and are never a number for that
  // the chips still on a line or on another chip, in the order they first show
  const stuck = chipIdx.filter((i) => {
    const it = out[i]; if (it.k !== "box" || it.bar?.["edge-label"] === undefined || it.bar.placed) return false; // (placed: own-ways.ts)
    const S = stepsOf(it); if (!S.length) return false;
    const box = it as R;
    if (all && (box.x < 0 || box.x + box.w > width || box.y + box.h > height - 1 || S.some((k) => cards(k).some((c) => meets(box, c))))) return true;
    // pass 21b r4: on a phone, or not by its own line (chipsOffLines found no place where it reads as that line's label); a wide
    // stage keeps its words inline (the key is a phone's fallback)
    const mine = lines.filter((p) => S.some((k) => shownAt(p, k))), line = lines.find((p) => p.id === it.bar?.["edge-line"]), home = all && !line ? lines.find((p) => p.id === it.wire) : undefined;
    if (phone && line && !readsAs(box, line, mine)) return true;
    if (lines.some((p) => S.some((k) => shownAt(p, k)) && through(wirePts(p), box, -2)) || chipIdx.some((j) => j !== i && S.some((k) => shownAt(out[j], k)) && meets(box, out[j] as R))) return true;
    if (home && !readsAs(box, home, mine)) { nearOther.add(i); return true; }
    return false;
  }).map((i) => ({ i, S: stepsOf(out[i]), y: (out[i] as R).y, x: (out[i] as R).x })).sort((a, b) => a.S[0] - b.S[0] || a.y - b.y || a.x - b.x);
  let n = 0;
  for (const { i, S } of stuck) {
    const it = out[i]; if (it.k !== "box") continue;
    const label = it.bar!["edge-label"];
    const own = new Set(ownText(i));
    const mine = lines.filter((p) => S.some((k) => shownAt(p, k)));
    const said = (model.steps[(it.from ?? 0) - 1]?.facts ?? []).flatMap((x) => (x.k === "rel" && x.words === label && model.relations[x.rel] ? [model.relations[x.rel]] : []));
    const byWords = mine.filter((p) => said.some((r) => p.id === `${r.from}>${r.to}` || p.id === `${r.to}>${r.from}`));
    const box: R = { x: it.x, y: it.y, w: it.w, h: it.h }, cx0 = box.x + box.w / 2, cy0 = box.y + box.h / 2;
    const twin = lines.find((p) => p.id === (it.bar?.["edge-line"] ?? (all && mine.length > 1 ? it.wire : undefined))); // pass 21b r4: a chip with a twin's words (chipsOffLines)
    const ownLine = twin ?? (byWords.length ? byWords : mine).slice().sort((a, b) => segDist(wirePts(a), cx0, cy0) - segDist(wirePts(b), cx0, cy0))[0];
    if (!ownLine) continue;
    // (pass 21k: made once per step for this chip: nothing in `out` changes while its places are tried, and `free` asked for them again for every place)
    const othersAt = new Map<number, R[]>(), wordsAt = new Map<number, R[]>();
    const others = (k: number): R[] => { let v = othersAt.get(k); if (!v) othersAt.set(k, v = chipIdx.filter((j) => j !== i).map((j) => out[j]).filter((o) => o.k === "box" && shownAt(o, k)) as R[]); return v; };
    const words = (k: number): R[] => { let v = wordsAt.get(k); if (!v) wordsAt.set(k, v = out.flatMap((t, j) => {
      if (t.k !== "text" || own.has(j) || !shownAt(t, k) || !t.s) return [];
      const tw = measure(t.s, t.f), x = t.anchor === "middle" ? t.x - tw / 2 : t.anchor === "end" ? t.x - tw : t.x;
      return [{ x: x - 2, y: t.y - 13, w: tw + 4, h: 17 }];
    })); return v; };
    let gap = 0, strict = true;
    // pass 21b r4: a twin keeps 4 px off every card's edge here too (its border is drawn 1.6 px either side), as in chipsOffLines
    const rimNear = (r: R, k: number) => { const p = { x: r.x - RIM, y: r.y - RIM, w: r.w + 2 * RIM, h: r.h + 2 * RIM };
      return out.some((b) => b.k === "box" && !!b.id && shownAt(b, k) && !/(^|\s)stg-(chip|pill)(\s|$)/.test(b.cls ?? "") && known.has(idOfBox(b.id)!) && meets(p, b as R) && !(p.x >= b.x && p.y >= b.y && p.x + p.w <= b.x + b.w && p.y + p.h <= b.y + b.h)); };
    const free = (r: R) => r.x >= PAD - 0.5 && r.x + r.w <= width - PAD + 0.5 && r.y >= 2 && r.y + r.h <= height - 1
      && S.every((k) => !cards(k).some((c) => meets(r.w === MARK ? { x: r.x - gap, y: r.y - gap, w: r.w + 2 * gap, h: r.h + 2 * gap } : r, c)) /* a number keeps off a card: 2 px past its lit border (1.5 px) where it can, else 2 px */ && !others(k).some((c) => meets(r, c)) && !words(k).some((c) => meets(r, c)))
      && !mine.some((p) => clearOf(wirePts(p), r, 4)) && (!twin || !strict || (readsAs(r, ownLine, mine, r.w === MARK ? 24 : NEAR) && S.every((k) => !rimNear(r, k)))); // pass 21b r4: by its own line, the nearest (a number may stand just past the cards by a short line: 24 px)
    const pts = wirePts(ownLine);
    const len = pts.slice(1).reduce((a, q, j) => a + Math.hypot(q[0] - pts[j][0], q[1] - pts[j][1]), 0);
    const along = (f: number): [number, number] => { let d = len * f; for (let j = 1; j < pts.length; j++) { const sl = Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]); if (d <= sl || j === pts.length - 1) { const u = sl ? Math.min(1, d / sl) : 0; return [pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * u, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * u]; } d -= sl; } return pts[0]; };
    const search = (w: number, h: number, maxGap: number, reach: number): R | null => {
      const cand: { r: R; d: number }[] = [];
      for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
        const [x, y] = along(f);
        for (let dy = -reach; dy <= reach; dy += 4) for (let dx = -reach; dx <= reach; dx += 4) {
          const r = { x: Math.max(PAD, Math.min(width - PAD - w, x - w / 2 + dx)), y: y - h / 2 + dy, w, h };
          const g = rectGap(pts, r); if (g > maxGap) continue;
          cand.push({ r, d: g * 2 + Math.hypot(r.x + w / 2 - cx0, r.y + h / 2 - cy0) * 0.25 + Math.abs(f - 0.5) * 30 });
        }
      }
      cand.sort((a, b) => a.d - b.d);
      return cand.find((c) => free(c.r))?.r ?? null;
    };
    // a wide stage: further from its line, still its words
    if (!phone || all) {
      // pass 21b r4: a twin by its own line where it can, else as before (never a key on a wide stage for that)
      const look = () => (phone ? search(box.w, box.h, 12, 60) : search(box.w, box.h, 60, 160));
      let spot = look();
      if (!spot && twin && !nearOther.has(i)) { strict = false; spot = look(); strict = true; }
      if (spot) { const dx = spot.x - box.x, dy = spot.y - box.y; out[i] = { ...it, x: it.x + dx, y: it.y + dy }; for (const j of own) { const t = out[j]; if (t.k === "text") out[j] = { ...t, x: t.x + dx, y: t.y + dy }; } continue; }
    }
    if (nearOther.has(i)) continue;
    // a number beside its line
    let spot: R | null = null;
    // pass 21b r4: a twin's number 4 px only (2 px past a card's edge leaves it 0.4 px clear of the border)
    for (const g of twin ? [4] : [4, 2]) { gap = g; spot = search(MARK, MARK, 14, 48) ?? search(MARK, MARK, 28, 64); if (spot) break; }
    if (!spot) continue;
    n++;
    out[i] = { ...it, x: spot.x, y: spot.y, w: MARK, h: MARK, r: MARK / 2, cls: `${it.cls} stg-keymark`, bar: { ...it.bar!, mark: n } };
    const [first, ...rest] = [...own];
    if (first !== undefined) { const t = out[first]; if (t.k === "text") out[first] = { ...t, s: String(n), x: spot.x + MARK / 2, y: spot.y + 13, anchor: "middle", breaks: undefined } as Item; }
    for (const j of rest) out[j] = { ...out[j], on: [] } as Item; // a wrapped chip's other lines are in the key
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// B1 finish (pass 19, router lane, lead's follow-up): a card's tag (its state chip, `tag k: expired`) never sits on a line or an
// arrow. The tag stands on its card's top edge at the right corner; a line that runs along the gap above the card (gt 11's
// request 3 into the app server, 6 px over the cache card) ran behind it. Here the tag keeps its corner when it is clear, else
// slides along its card's top edge to the nearest spot that no line of its step crosses (2 px clear), and that covers no
// line's words, say, other card or its own card's words. With no such spot the caller decides (a phone: the numbered key).

export type TagSpot = (id: string, step: number, box: R, lo: number, hi: number, avoid: R[]) => number | null;
export function tagSlider(items: Item[], model: Model, last: number): TagSpot {
  const known = new Set(Object.keys(model.things));
  const wires = items.filter((p): p is Extract<Item, { k: "path" }> => p.k === "path" && isWire(p));
  const chipsOf = (k: number) => items.filter((it) => it.k === "box" && /(^|\s)stg-chip(\s|$)/.test(it.cls ?? "") && shownAt(it, k) && (it.bar?.["edge-label"] !== undefined || (!!it.from && it.to === it.from))) as R[];
  const cardsOf = (k: number) => { const m = new Map<string, R>(); for (const it of items) { if (it.k !== "box" || !it.id || !shownAt(it, k) || /(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "")) continue; const id = idOfBox(it.id)!; if (known.has(id)) m.set(id, { x: it.x, y: it.y, w: it.w, h: it.h }); } return m; };
  const within = (a: R, b: R) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
  return (id, step, box, lo, hi, avoid) => {
    const k = Math.min(Math.max(step, 1), last);
    const lines = wires.filter((p) => shownAt(p, k)).map((p) => wirePts(p));
    const chips = chipsOf(k), cards = [...cardsOf(k)].filter(([cid, r]) => cid !== id && !within(box, r)).map(([, r]) => r);
    const ok = (x: number) => { const r = { ...box, x }; return !lines.some((p) => through(p, r, -2)) && !chips.some((c) => meets(r, c)) && !cards.some((c) => meets(r, c)) && !avoid.some((c) => meets(r, c)); };
    if (ok(box.x)) return box.x;
    const xs: number[] = []; for (let x = Math.floor(hi); x >= lo; x -= 2) xs.push(x);
    xs.sort((a, b) => Math.abs(a - box.x) - Math.abs(b - box.x) || b - a);
    return xs.find(ok) ?? null;
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// pass 21 (place): a lane's more words (`## Browsers ["more=about 2,000 sessions"]`, drawn muted under the lane's cards) are
// placed before the lines are routed; on a narrow phone two lines came down through the first and last letters of "about
// 2,000 sessions". Words a line runs through slide along their row, else wrap onto two rows, to the nearest place no line
// runs through (3 px clear) that covers no card, chip or other words. With no such place they stay.

export function moreOffLines(items: Item[], model: Model, last: number, width: number, height = Infinity): Item[] {
  const more = new Set(model.regions.flatMap((r) => r.flags.filter((f) => f.startsWith("more=")).map((f) => f.slice(5))));
  if (!more.size) return items;
  const out = items.slice();
  const wires = out.filter((p): p is Extract<Item, { k: "path" }> => p.k === "path" && isWire(p));
  const steps = (it: Item) => { const s: number[] = []; for (let k = 1; k <= last; k++) if (shownAt(it, k)) s.push(k); return s; };
  const boxOf = (s: string, x: number, y: number, anchor?: string): R => { const w = measure(s, "sub"); return { x: anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x, y: y - 12, w, h: 16 }; };
  const pitch = LINE_H.sub - 2;
  for (let i = 0; i < out.length; i++) {
    const t = out[i]; if (t.k !== "text" || t.f !== "sub" || !more.has(t.s)) continue;
    const S = steps(t); if (!S.length) continue;
    const mine = wires.filter((p) => S.some((k) => shownAt(p, k)));
    const hit = (r: R) => mine.some((p) => through(wirePts(p), r, -3));
    if (!hit(boxOf(t.s, t.x, t.y, t.anchor))) continue;
    const others = out.filter((o, j) => j !== i && S.some((k) => shownAt(o, k)));
    // a card, a chip or a key is in the way; a drawn lane ground only when the words cross its edge; an undrawn one never
    const ghost = (o: Extract<Item, { k: "box" }>) => o.fill === "none" && o.stroke === "none", ground = (o: Extract<Item, { k: "box" }>) => /(^|\s)stg-region(\s|$)/.test(o.cls ?? "");
    const inside = (r: R, o: R) => r.x >= o.x && r.y >= o.y && r.x + r.w <= o.x + o.w && r.y + r.h <= o.y + o.h;
    const taken = (r: R) => others.some((o) => o.k === "box" ? !ghost(o) && meets(r, o) && (!ground(o) || !inside(r, o)) : o.k === "text" && !!o.s && meets(r, boxOf(o.s, o.x, o.y, o.anchor)));
    const ok = (rs: R[]) => rs.every((r) => r.x >= PAD - 0.5 && r.x + r.w <= width - PAD + 0.5 && r.y >= 2 && r.y + r.h <= height - 1 && !hit(r) && !taken(r));
    // the forms: one row, else two rows split where the wider row is narrowest
    const words = t.s.split(" "), forms: string[][] = [[t.s]];
    if (words.length > 1) { let best: string[] | null = null, bw = Infinity; for (let j = 1; j < words.length; j++) { const a = words.slice(0, j).join(" "), b = words.slice(j).join(" "), w = Math.max(measure(a, "sub"), measure(b, "sub")); if (w < bw) { bw = w; best = [a, b]; } } if (best) forms.push(best); }
    const cx = boxOf(t.s, t.x, t.y, t.anchor), mid = cx.x + cx.w / 2;
    let done: { rows: string[]; x: number } | null = null;
    // a short slide on one row first, then two rows near where they were, then a longer slide
    const tries: { rows: string[]; dx: number }[] = [];
    for (let dx = 0; dx <= width; dx += 2) for (const sx of dx ? [dx, -dx] : [0]) tries.push({ rows: forms[0], dx: sx });
    tries.sort((a, b) => Math.abs(a.dx) - Math.abs(b.dx));
    const near = tries.filter((q) => Math.abs(q.dx) <= 24), far = tries.filter((q) => Math.abs(q.dx) > 24);
    const two = forms[1] ? tries.map((q) => ({ rows: forms[1], dx: q.dx })) : [];
    for (const q of [...near, ...two, ...far]) {
      const rs = q.rows.map((s, j) => boxOf(s, mid + q.dx, t.y + j * pitch, "middle"));
      if (ok(rs)) { done = { rows: q.rows, x: mid + q.dx }; break; }
    }
    if (!done) continue;
    out[i] = { ...t, s: done.rows[0], x: done.x, anchor: "middle" };
    for (let j = 1; j < done.rows.length; j++) out.splice(i + j, 0, { ...t, s: done.rows[j], x: done.x, y: t.y + j * pitch, anchor: "middle" });
    i += done.rows.length - 1;
  }
  return out;
}

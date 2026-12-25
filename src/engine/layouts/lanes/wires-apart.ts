// B3 (pass 19, Kirin's pick A): two arrows never lie on top of each other. The stage's router gives two lines the same channel (a
// row or a column between cards) a pixel or two apart, so on a phone they read as one thick line (gt 06 merge sort: q3->m3 and
// q4->m4 ran 111 px together, m1->n1 and m2->n1 219 px). Here, a middle leg of a line that runs within 3.5 px of a leg of
// another line shown in the same step, for 8 px or more, is moved 5 px (then 10) to a place no card and no other line is in.
// A line and its reverse that the stage draws as one line are left alone, and so are a line's first and last legs (they
// meet the cards' ports).
import type { Item } from "../../../core/stage-core";
import type { Model } from "../../types";
import { idOfBox, isWire, shownAt } from "./items";

type Pts = [number, number][];
const NEAR_FULL = 3.5, MIN_OVERLAP = 8, LEG_FULL = 8;
// a row gap of 10 px (a phone) holds two lines only 3 to 5 px apart: the second try takes that, with shorter end legs
const NEAR_TIGHT = 2.9, LEG_TIGHT = 4;
const horiz = (p: Pts, i: number) => Math.abs(p[i][1] - p[i + 1][1]) < 0.01 && Math.abs(p[i][0] - p[i + 1][0]) > 0.01;
const vert = (p: Pts, i: number) => Math.abs(p[i][0] - p[i + 1][0]) < 0.01 && Math.abs(p[i][1] - p[i + 1][1]) > 0.01;
const span = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
/** the overlap in length of two intervals */
const over = (a: [number, number], b: [number, number]) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);

/** does the leg (a, b) of one line run on a leg of `other`? */
function together(p: Pts, i: number, other: Pts, c = 0, NEAR = NEAR_FULL): boolean {
  const h = horiz(p, i), v = vert(p, i); if (!h && !v) return false;
  for (let j = 0; j + 1 < other.length; j++) {
    if (h && horiz(other, j) && Math.abs(other[j][1] - (p[i][1] + c)) < NEAR && over(span(p[i][0], p[i + 1][0]), span(other[j][0], other[j + 1][0])) >= MIN_OVERLAP) return true;
    if (v && vert(other, j) && Math.abs(other[j][0] - (p[i][0] + c)) < NEAR && over(span(p[i][1], p[i + 1][1]), span(other[j][1], other[j + 1][1])) >= MIN_OVERLAP) return true;
  }
  return false;
}
const reverseOf = (a: Pts, b: Pts) => a.length === b.length && a.every((q, i) => Math.abs(q[0] - b[b.length - 1 - i][0]) < 1.5 && Math.abs(q[1] - b[b.length - 1 - i][1]) < 1.5);

export function wiresApart(items: Item[], model: Model, last: number): Item[] {
  const out = items.slice();
  const known = new Set(Object.keys(model.things)), holders = new Set(Object.values(model.things).flatMap((t) => (t.parent ? [t.parent] : [])));
  const cards = out.flatMap((it) => (it.k === "box" && it.id && !/(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "") && known.has(idOfBox(it.id)!) && !holders.has(idOfBox(it.id)!) ? [it] : []));
  const idx = out.flatMap((it, i) => (it.k === "path" && isWire(it) && it.curve === "round" && it.pts.length >= 4 ? [i] : []));
  const allWires = out.flatMap((it) => (it.k === "path" && isWire(it) ? [it] : []));
  const steps = (it: Item) => { const s: number[] = []; for (let k = 1; k <= last; k++) if (shownAt(it, k)) s.push(k); return s; };
  for (const wi of idx) {
    const w = out[wi] as Extract<Item, { k: "path" }>, S = steps(w);
    const mates = allWires.filter((v) => v !== w && steps(v).some((k) => S.includes(k)) && !reverseOf(w.pts, v.pts));
    const pts = w.pts.map((q) => [...q] as [number, number]);
    let moved = false;
    // first try: 5 or 10 px away, 3.5 px clear; if no place, a tight gap: 3 to 5 px away, 2.9 px clear, end legs of 4 px
    for (const tier of [{ ds: [5, -5, 10, -10], near: NEAR_FULL, leg: LEG_FULL }, { ds: [3, -3, 4, -4, 5, -5], near: NEAR_TIGHT, leg: LEG_TIGHT }]) {
      for (let i = 1; i + 2 < pts.length; i++) { // middle legs only
        if (!mates.some((v) => together(pts, i, v.pts))) continue;
        const h = horiz(pts, i);
        for (const d of tier.ds) {
          const a = [...pts[i]] as [number, number], b = [...pts[i + 1]] as [number, number];
          if (h) { a[1] += d; b[1] += d; } else { a[0] += d; b[0] += d; }
          // the legs either side keep their direction and at least tier.leg px
          const before = h ? pts[i - 1][1] - pts[i][1] : pts[i - 1][0] - pts[i][0], after = h ? pts[i + 2][1] - pts[i + 1][1] : pts[i + 2][0] - pts[i + 1][0];
          const nb = h ? pts[i - 1][1] - a[1] : pts[i - 1][0] - a[0], na = h ? pts[i + 2][1] - b[1] : pts[i + 2][0] - b[0];
          if (Math.sign(nb) !== Math.sign(before) || Math.sign(na) !== Math.sign(after) || Math.abs(nb) < tier.leg || Math.abs(na) < tier.leg) continue;
          const trial = pts.map((q) => [...q] as [number, number]); trial[i] = a; trial[i + 1] = b;
          const x0 = Math.min(a[0], b[0]) - 2, x1 = Math.max(a[0], b[0]) + 2, y0 = Math.min(a[1], b[1]) - 2, y1 = Math.max(a[1], b[1]) + 2;
          if (cards.some((c) => c.k === "box" && S.some((k) => shownAt(c, k)) && x0 < c.x + c.w && c.x < x1 && y0 < c.y + c.h && c.y < y1)) continue;
          if (mates.some((v) => together(trial, i, v.pts, 0, tier.near))) continue;
          pts[i] = a; pts[i + 1] = b; moved = true; break;
        }
      }
    }
    if (moved) out[wi] = { ...w, pts };
    // the later lines are measured against the moved one
    const k = allWires.indexOf(w); if (moved && k >= 0) allWires[k] = out[wi] as Extract<Item, { k: "path" }>;
  }
  return out;
}

// The word of a strong mark (`light a.1: changed`, render/line-light.ts) stands right of its line and, in a narrow box, over the box's
// border. An arrow that leaves the box (or runs past it) at that height would lie under the word: it takes the nearest free height of its
// boxes instead, below the word first. Only lines that a tag of one of their steps covers are moved, with their own words.
import type { Item } from "../../../core/stage-core";
import type { Model, Rect, StepState } from "../../types";
import { measure } from "../../../core/stage-core";
import { lineOf } from "../../core/lines";
import { markRoom, TAG_H } from "../../render/line-light";
import { cardPad } from "../../render/prims";
import { plainLine } from "./cards";
import { idOfBox, isWire, shownAt } from "./items";
import { wirePts } from "./wire-pts";

type Path = Extract<Item, { k: "path" }>; type Box = Extract<Item, { k: "box" }>;
const CLEAR = 7, INSET = 9; // from the arrow to a word's tag (its head is 5 either side); from a box's corner
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** what sticks out of a box at each step: the part of a line's tag right of the border */
export function tagsOut(items: Item[], model: Model, states: StepState[], phone: boolean): Map<number, Rect[]> {
  const out = new Map<number, Rect[]>(), pad = cardPad(phone).px;
  model.steps.forEach((s, i) => { for (const f of s.facts) if (f.k === "light" && f.note) for (const id of f.ids) {
    const k = i + 1, st = states[k], at = st && lineOf(model, st.things[id.slice(0, id.lastIndexOf("."))], id); if (!at?.line) continue;
    const box = items.find((it): it is Box => it.k === "box" && !!it.id && !/(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "") && idOfBox(it.id) === at.id && shownAt(it, k)); if (!box) continue;
    const words = plainLine((st.things[at.id]?.text ?? model.things[at.id].lines)[at.line - 1] ?? ""), room = markRoom(words, f.note, pad); if (room <= box.w) continue;
    const row = items.find((it) => it.k === "text" && shownAt(it, k) && it.x >= box.x && it.x <= box.x + box.w && it.y > box.y && it.y < box.y + box.h && plainLine(it.s) === words) as Extract<Item, { k: "text" }> | undefined; if (!row) continue;
    (out.get(k) ?? out.set(k, []).get(k)!).push({ x: box.x + box.w, y: row.y + 4 - TAG_H, w: room - box.w, h: TAG_H });
  } });
  return out;
}

/** a line as it is drawn (a curve as many short stretches) */
const drawn = (it: Path): { x: number; y: number }[] => wirePts(it).map(([x, y]) => ({ x, y }));
/** does a line come within `by` px of a rect? */
const near = (line: { x: number; y: number }[], q: Rect, by: number) => line.slice(1).some((b, i) => { const a = line[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3)); for (let u = 0; u <= n; u++) { const x = a.x + ((b.x - a.x) * u) / n, y = a.y + ((b.y - a.y) * u) / n; if (x > q.x - 1 && x < q.x + q.w + 1 && y > q.y - by && y < q.y + q.h + by) return true; } return false; });

export function wiresOffTags(items: Item[], model: Model, states: StepState[], phone: boolean, width: number): Item[] {
  const tags = tagsOut(items, model, states, phone); if (!tags.size) return items;
  const last = Math.max(1, states.length - 1), out = items.slice(), isChip = (it: Item): it is Box => it.k === "box" && /(^|\s)stg-chip(\s|$)/.test(it.cls ?? "");
  const boxes = items.filter((it): it is Box => it.k === "box" && !!it.id && !/(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "") && !!model.things[idOfBox(it.id) ?? ""]);
  out.forEach((it, n) => {
    if (it.k !== "path" || !isWire(it) || it.pts.length < 2) return;
    const steps: number[] = []; for (let k = 1; k <= last; k++) if (shownAt(it, k)) steps.push(k);
    const now = (o: Item) => steps.some((k) => shownAt(o, k)), inWay = steps.flatMap((k) => tags.get(k) ?? []);
    const chipAt = out.findIndex((c) => isChip(c) && c.bar?.["edge-label"] !== undefined && c.wire === it.id && now(c)), chip = chipAt >= 0 ? (out[chipAt] as Box) : null;
    if (!inWay.some((t) => near(drawn(it), t, CLEAR) || (chip && meets(chip, t)))) return;
    const pts = it.pts, A = pts[0], B = pts.at(-1)!, level = (from: [number, number][]) => { let e = 1; while (e < from.length && Math.abs(from[e][1] - from[0][1]) < 0.5) e++; return e; };
    // the box an end stands at: the one whose side is nearest (a group's side is a few px from the sides of the boxes in it), the smaller one of two
    const off = (p: [number, number], b: Box) => Math.min(Math.abs(p[0] - b.x), Math.abs(p[0] - b.x - b.w)), boxAt = (p: [number, number]) => boxes.filter((b) => now(b) && off(p, b) < 9 && p[1] >= b.y - 1 && p[1] <= b.y + b.h + 1).sort((q, s) => Math.round(off(p, q) - off(p, s)) || q.h - s.h)[0], a = boxAt(A), b = boxAt(B); if (!a || !b) return;
    const ea = level(pts), eb = level(pts.slice().reverse()), straight = ea === pts.length;
    const others = out.filter((o, j): o is Path => j !== n && o.k === "path" && isWire(o) && now(o)).map(drawn);
    const chips = out.filter((c, j): c is Box => j !== chipAt && isChip(c) && now(c));
    // what else is on the picture: other boxes (not the arrow's own, what holds them or what they hold) and words outside them
    const inside = (p: Rect, q: Rect) => p.x >= q.x - 0.5 && p.y >= q.y - 0.5 && p.x + p.w <= q.x + q.w + 0.5 && p.y + p.h <= q.y + q.h + 0.5;
    const third = boxes.filter((o) => now(o) && ![a, b].some((q) => o === q || inside(o, q) || inside(q, o)));
    const words = out.flatMap((t): Rect[] => { if (t.k !== "text" || !t.s || !now(t)) return []; const tw = measure(t.s, t.f), q = { x: t.anchor === "middle" ? t.x - tw / 2 : t.anchor === "end" ? t.x - tw : t.x, y: t.y - 11, w: tw, h: 14 }; return boxes.some((o) => now(o) && inside(q, o)) || (chip && inside(q, chip)) ? [] : [q]; });
    const was = drawn(it), fresh = (line: { x: number; y: number }[]) => [...third, ...words].some((q) => near(line, q, 2) && !near(was, q, 2));
    // the heights to try: as it is (only its words are in the way), then the nearest first, below before above; one end, then both
    const heights = (y0: number, top: number, foot: number) => { const v: number[] = []; for (let y = Math.max(y0 + 1, top); y <= foot; y++) v.push(y); for (let y = Math.min(y0 - 1, foot); y >= top; y--) v.push(y); return v; };
    const both = heights(A[1], Math.max(a.y, b.y) + INSET, Math.min(a.y + a.h, b.y + b.h) - INSET).map((y): [number, number] => [y, y]);
    const tries: [number, number][] = straight ? [[A[1], B[1]], ...both]
      : [[A[1], B[1]], ...heights(A[1], a.y + INSET, a.y + a.h - INSET).map((y): [number, number] => [y, B[1]]), ...heights(B[1], b.y + INSET, b.y + b.h - INSET).map((y): [number, number] => [A[1], y]), ...both];
    for (const [ya, yb] of tries) {
      const to: Path = { ...it, pts: pts.map((p, i): [number, number] => (i < ea ? [p[0], ya] : i >= pts.length - eb ? [p[0], yb] : p)) }, line = drawn(to);
      if (inWay.some((t) => near(line, t, CLEAR)) || fresh(line) || others.some((o) => o.some((p, i) => i > 0 && near(line, { x: Math.min(p.x, o[i - 1].x), y: Math.min(p.y, o[i - 1].y), w: Math.abs(p.x - o[i - 1].x), h: Math.abs(p.y - o[i - 1].y) }, 4)))) continue;
      if (chip) { // its words: beside the middle of the line, over it or under it, on nothing
        const mid = line.reduce((m, p) => (Math.abs(p.x - (A[0] + B[0]) / 2) < Math.abs(m.x - (A[0] + B[0]) / 2) ? p : m)), cx = (A[0] + B[0]) / 2 - chip.w / 2, my = straight ? ya : mid.y;
        const free = (q: Rect) => q.y > 2 && q.x >= 2 && q.x + q.w <= width - 2 && !inWay.some((t) => meets(q, t)) && !boxes.some((o) => now(o) && meets(q, o)) && !chips.some((c) => meets(q, c)) && !words.some((t) => meets(q, t)) && ![line, ...others].some((l) => near(l, q, 3));
        const spots: Rect[] = []; for (let d = 4; d <= 16; d += 2) for (const dx of [0, 4, -4, 8, -8]) spots.push({ x: cx + dx, y: my - d - chip.h, w: chip.w, h: chip.h }, { x: cx + dx, y: my + d, w: chip.w, h: chip.h });
        const spot = spots.find(free); if (!spot) continue;
        const dx = spot.x - chip.x, dy = spot.y - chip.y; out[chipAt] = { ...chip, x: spot.x, y: spot.y };
        for (let j = chipAt + 1; j < out.length && out[j].k === "text" && (out[j] as { f?: string }).f === "chip"; j++) { const q = out[j] as Extract<Item, { k: "text" }>; out[j] = { ...q, x: q.x + dx, y: q.y + dy }; }
      }
      out[n] = to; return;
    }
  });
  return out;
}

/** The heading of a band under (or over) the columns stands at its left end, where an arrow into the band may come in: it takes the band's right
 *  end then, or the first free place between. One place for the whole story: nothing moves from step to step. */
export function headsOffWires(items: Item[], last: number): Item[] {
  const bands = items.filter((it): it is Box => it.k === "box" && it.cls === "stg-region" && it.bar?.kind === "band" && !!it.bar.label); if (!bands.length) return items;
  const shows = (it: Item) => { for (let k = 1; k <= last; k++) if (shownAt(it, k)) return true; return false; };
  const lines = items.filter((it): it is Path => it.k === "path" && isWire(it) && it.pts.length > 1 && shows(it)).map(drawn), chips = items.filter((it): it is Box => it.k === "box" && /(^|\s)stg-chip(\s|$)/.test(it.cls ?? "") && shows(it));
  return items.map((it) => {
    if (it.k !== "text" || it.f !== "lane") return it;
    const band = bands.find((b) => b.bar!.label === it.s && Math.abs(it.x - b.x) < 1 && it.y > b.y && it.y < b.y + 20); if (!band) return it;
    const tw = measure(it.s, it.f), free = (x: number) => { const q = { x: x - 4, y: it.y - 12, w: tw + 8, h: 16 }; return !lines.some((l) => near(l, q, 1)) && !chips.some((c) => meets(c, q)); };
    if (free(it.x)) return it;
    const end = band.x + band.w - tw, tries = [end]; for (let x = it.x + 8; x < end; x += 8) tries.push(x);
    const x = tries.find((v) => v >= band.x && free(v)); return x === undefined ? it : { ...it, x };
  });
}

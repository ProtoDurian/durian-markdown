// The graph's still picture, drawn (pass 20, lane route): pure. The still (shape.ts Still) says where each group's pill is and how
// many edges lie between two groups; this module says how the lines run and where their counts go.
//   links:  each line leaves the bottom of its pill, runs level in the channel between the two rows and enters the top of the
//           pill below it, straight for the last 20 px (the head's 10 and 10 of line), corners 8 round. Its count sits BESIDE it,
//           never on a line, a pill, a head or another count.
//   matrix: when the lines cannot be drawn clear (a line that skips a row or turns back up, two in one row, too many to give
//           each its own track, or a count that finds no free place), the same facts are a grid: who has edges to whom, the
//           count in the cell. A dense picture (the 120-service shop: 34 lines among 8 groups) reads better as a grid than as
//           a tangle, and a grid has no line for a number to sit on.
// The checks that decide between them are the same ones the tests run, so what is drawn is what was checked.
import { ARROW, headD, roundedD, straightEnd, type Pt } from "../kit/arrow";
import type { Still, StillItem } from "./shape";

export const STILL_H = 30;           // a pill's height (view.tsx draws the same)
const PORT_PAD = 15;                  // a pill's end is a half circle: a line enters or leaves no nearer than this to a side
const PORT_GAP = 22;                  // two lines on one side of a pill, at least this far apart (room for a count between)
const CHIP_H = 17, DIGIT = 7.8, CHIP_PAD = 8, BESIDE = 6;
const TRACK = 6;                      // two level runs in one channel, this far apart
const LINE_CLEAR = 4.5;              // a count's box keeps this far from any line's middle (a heavy line's half stroke, 2, and air)

export interface Rect { x: number; y: number; w: number; h: number }
export interface DrawnEdge { a: string; b: string; count: number; pts: Pt[]; d: string; head: string; tip: Pt; run: number; chip: Rect | null }
/** layers: each line runs down one row; web: the pills stand on a ring and each line is straight (a picture too tangled for rows, the 120-service shop) */
export interface StillLinks { mode: "links"; layout: "layers" | "web"; w: number; h: number; /** the pills, where they are drawn */ items: StillItem[]; edges: DrawnEdge[]; /** counts that found no free place (their lines are drawn) */ unplaced: number }
export interface MatrixCell { row: number; col: number; count: number; x: number; y: number }
export interface StillMatrix { mode: "matrix"; w: number; h: number; head: number; cell: number; labelW: number; rowItems: StillItem[]; colItems: StillItem[]; cells: MatrixCell[]; max: number }
export type StillDraw = StillLinks | StillMatrix;

const chipSize = (count: number): { w: number; h: number } => ({ w: Math.max(16, String(count).length * DIGIT + CHIP_PAD), h: CHIP_H });
const rectOf = (it: StillItem): Rect => ({ x: it.x - it.w / 2, y: it.y - STILL_H / 2, w: it.w, h: STILL_H });
const grow = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });
const meet = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** does the segment p-q come within `m` of the rect (a rect grown by m, crossed or inside)? */
export function segMeetsRect(p: Pt, q: Pt, r: Rect, m = 0): boolean {
  const x0 = r.x - m, y0 = r.y - m, x1 = r.x + r.w + m, y1 = r.y + r.h + m;
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dy = q.y - p.y;
  for (const [pp, dd, lo, hi] of [[p.x, dx, x0, x1], [p.y, dy, y0, y1]] as const) {
    if (Math.abs(dd) < 1e-9) { if (pp <= lo || pp >= hi) return false; continue; }
    let a = (lo - pp) / dd, b = (hi - pp) / dd; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 >= t1) return false;
  }
  return true;
}
/** the segments of a drawn edge: its line, and the head as a box */
export const segsOf = (pts: Pt[]): [Pt, Pt][] => pts.slice(1).map((p, i) => [pts[i], p]);
const headBox = (tip: Pt): Rect => ({ x: tip.x - ARROW.head * ARROW.headSide, y: tip.y - ARROW.head, w: 2 * ARROW.head * ARROW.headSide, h: ARROW.head });

/** is a count's box clear of every line, head, pill and other count? (the tests call this on the same drawing) */
export function chipClear(c: Rect, edges: DrawnEdge[], items: StillItem[], chips: Rect[], w: number, h: number): boolean {
  if (c.x < 1 || c.y < 1 || c.x + c.w > w - 1 || c.y + c.h > h - 1) return false;
  for (const it of items) if (meet(c, grow(rectOf(it), 2))) return false;
  for (const o of chips) if (meet(c, grow(o, 2))) return false;
  for (const e of edges) {
    for (const [p, q] of segsOf(e.pts)) if (segMeetsRect(p, q, c, LINE_CLEAR)) return false;
    if (meet(c, grow(headBox(e.tip), 2))) return false;
  }
  return true;
}

/** the part of a pill's side, [lo, hi], a line may touch */
const span = (it: StillItem): [number, number] => { const m = Math.min(PORT_PAD, it.w / 2 - 1); return [it.x - it.w / 2 + m, it.x + it.w / 2 - m]; };

/** spread the wanted x of the lines on one side of a pill: in order, at least PORT_GAP apart, inside the span (or evenly, when that cannot hold) */
function spread(want: number[], lo: number, hi: number): number[] {
  const n = want.length;
  if (n === 1) return [Math.max(lo, Math.min(hi, want[0]))];
  const room = hi - lo, gap = Math.min(PORT_GAP, room / (n - 1));
  const xs = want.map((x) => Math.max(lo, Math.min(hi, x)));
  for (let i = 1; i < n; i++) xs[i] = Math.max(xs[i], xs[i - 1] + gap);
  xs[n - 1] = Math.min(xs[n - 1], hi);
  for (let i = n - 2; i >= 0; i--) xs[i] = Math.min(xs[i], xs[i + 1] - gap);
  if (xs[0] < lo - 1e-9) { for (let i = 0; i < n; i++) xs[i] = lo + (room * i) / (n - 1); }
  return xs;
}

function links(still: Still): StillLinks | null {
  const byId = new Map(still.items.map((it) => [it.id, it]));
  if (still.edges.length > 120) return null;
  // every line goes down one row (the layers layout puts the rows 100 apart); anything else is for the grid
  for (const e of still.edges) {
    const a = byId.get(e.a), b = byId.get(e.b);
    if (!a || !b || Math.abs(b.y - a.y - 100) > 1) return null;
  }
  // one pill to a row, or none side by side that a level run could pass between: two pills in a row are fine, a line goes between rows only
  const outs = new Map<string, number[]>(), ins = new Map<string, number[]>();
  still.edges.forEach((e, i) => { (outs.get(e.a) ?? outs.set(e.a, []).get(e.a)!).push(i); (ins.get(e.b) ?? ins.set(e.b, []).get(e.b)!).push(i); });
  const px = new Map<number, number>(), qx = new Map<number, number>(); // out-port x and in-port x of each edge
  // first the leaving ports (wanted: toward the target), then the entering ports (wanted: the leaving x, so a line can run straight)
  for (const [id, list] of outs) {
    const it = byId.get(id)!, [lo, hi] = span(it);
    list.sort((i, j) => byId.get(still.edges[i].b)!.x - byId.get(still.edges[j].b)!.x || i - j);
    spread(list.map((i) => byId.get(still.edges[i].b)!.x), lo, hi).forEach((x, k) => px.set(list[k], x));
  }
  for (const [id, list] of ins) {
    const it = byId.get(id)!, [lo, hi] = span(it);
    list.sort((i, j) => px.get(i)! - px.get(j)! || i - j);
    spread(list.map((i) => px.get(i)!), lo, hi).forEach((x, k) => qx.set(list[k], x));
  }
  // then each channel's level runs get tracks of their own (a run that shares x with another takes another y)
  const tracks = new Map<number, number>();
  const chan = new Map<number, number[]>();
  still.edges.forEach((e, i) => { const a = byId.get(e.a)!; (chan.get(a.y) ?? chan.set(a.y, []).get(a.y)!).push(i); });
  for (const list of chan.values()) {
    const runs = list.filter((i) => Math.abs(px.get(i)! - qx.get(i)!) > 0.5).sort((i, j) => Math.min(px.get(i)!, qx.get(i)!) - Math.min(px.get(j)!, qx.get(j)!) || i - j);
    const lanes: number[] = []; // the right end of the last run on each track
    for (const i of runs) {
      const x0 = Math.min(px.get(i)!, qx.get(i)!), x1 = Math.max(px.get(i)!, qx.get(i)!);
      let k = lanes.findIndex((end) => x0 > end + 8);
      if (k < 0) { k = lanes.length; lanes.push(x1); } else lanes[k] = x1;
      tracks.set(i, k);
    }
    if (lanes.length > 5) return null; // the channel holds five tracks (26 px between the corners)
  }
  const drawn: DrawnEdge[] = [];
  const w = still.w, h = still.h;
  for (const [i, e] of still.edges.entries()) {
    const a = byId.get(e.a)!, b = byId.get(e.b)!;
    const ax = px.get(i)!, bx = qx.get(i)!, y0 = a.y + STILL_H / 2, tipY = b.y - STILL_H / 2 - 1;
    // the first track sits 16 below the leaving pill (a corner of 8 fits), the next ones 6 lower each; the last 20 px are straight
    const ymid = y0 + 16 + (tracks.get(i) ?? 0) * TRACK;
    const tip = { x: bx, y: tipY }, base = { x: bx, y: tipY - ARROW.head };
    const pts: Pt[] = Math.abs(ax - bx) <= 0.5 ? [{ x: ax, y: y0 }, tip] : [{ x: ax, y: y0 }, { x: ax, y: ymid }, { x: bx, y: ymid }, tip];
    drawn.push({ a: e.a, b: e.b, count: e.count, pts, d: roundedD(pts), head: headD(base, tip), tip, run: straightEnd(pts), chip: null });
  }
  // a line meets no pill but its own two (the level runs are in the channels, so this holds; it is checked, not assumed)
  for (const e of drawn) for (const it of still.items) {
    if (it.id === e.a || it.id === e.b) continue;
    for (const [p, q] of segsOf(e.pts)) if (segMeetsRect(p, q, rectOf(it), 2)) return null;
  }
  if (drawn.some((e) => e.run < ARROW.straight - 0.01)) return null;
  // the counts: beside the level run (above, then below), else beside the stub it leaves by, else beside the one it enters by
  const chips: Rect[] = [];
  for (const e of drawn) {
    if (e.count <= 1) continue;
    const { w: cw, h: ch } = chipSize(e.count), cands: Rect[] = [];
    const at = (cx: number, cy: number): Rect => ({ x: cx - cw / 2, y: cy - ch / 2, w: cw, h: ch });
    const [P0, P1] = [e.pts[0], e.pts[1]];
    if (e.pts.length === 4) {
      const [, A, B] = e.pts;
      for (const f of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const side of [-1, 1]) cands.push(at(A.x + (B.x - A.x) * f, A.y + side * (ch / 2 + BESIDE)));
      for (const side of [1, -1]) for (const dy of [0, 4, 8]) cands.push(at(P0.x + side * (cw / 2 + BESIDE), P0.y + 8 + ch / 2 + dy));
      for (const side of [1, -1]) cands.push(at(B.x + side * (cw / 2 + BESIDE + 2), (B.y + e.tip.y) / 2));
    } else {
      for (const f of [0.5, 0.35, 0.65]) for (const side of [1, -1]) cands.push(at(P0.x + side * (cw / 2 + BESIDE), P0.y + (P1.y - P0.y) * f));
    }
    const pick = cands.find((c) => chipClear(c, drawn, still.items, chips, w, h));
    if (!pick) return null;
    e.chip = pick;
    chips.push(pick);
  }
  return { mode: "links", layout: "layers", w, h, items: still.items, edges: drawn, unplaced: 0 };
}

/** do the segments p-q and r-s cross (properly)? */
function segsCross(p: Pt, q: Pt, r: Pt, t: Pt): boolean {
  const o = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  return o(p, q, r) * o(p, q, t) < 0 && o(r, t, p) * o(r, t, q) < 0;
}
/** where a line from the middle of a to the middle of b crosses a's edge and b's (the pills grown by 1.5), or null when it never leaves a */
function clipLine(a: Rect, b: Rect, off: Pt, ca: Pt, cb: Pt): [Pt, Pt] | null {
  const p = { x: ca.x + off.x, y: ca.y + off.y }, q = { x: cb.x + off.x, y: cb.y + off.y };
  const dx = q.x - p.x, dy = q.y - p.y;
  const exitT = (r: Rect, inside: boolean): number => { // the t where the line leaves r (inside) or enters r (not inside)
    let t0 = 0, t1 = 1;
    for (const [pp, dd, lo, hi] of [[p.x, dx, r.x - 1.5, r.x + r.w + 1.5], [p.y, dy, r.y - 1.5, r.y + r.h + 1.5]] as const) {
      if (Math.abs(dd) < 1e-9) { if (pp < lo || pp > hi) return NaN; continue; }
      let u = (lo - pp) / dd, v = (hi - pp) / dd; if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    }
    if (t0 > t1) return NaN;
    return inside ? t1 : t0;
  };
  const t0 = exitT(a, true), t1 = exitT(b, false);
  if (Number.isNaN(t0) || Number.isNaN(t1) || t1 <= t0) return null;
  return [{ x: p.x + dx * t0, y: p.y + dy * t0 }, { x: p.x + dx * t1, y: p.y + dy * t1 }];
}

/** the pills on a ring, every line straight from one to the other (two that go both ways run side by side), and each count beside its
 *  line, by the head where there is room. Null when the ring cannot hold it (a line through a pill, a line too short for its head) */
function web(still: Still): StillLinks | null {
  const n = still.items.length;
  if (n < 3 || n > 12 || still.edges.length > 160) return null;
  const maxW = Math.max(...still.items.map(tight));
  const ry = Math.max(120, n * 40), pad = 14, cy = pad + STILL_H / 2 + ry, h = Math.round(2 * ry + STILL_H + 2 * pad);
  const has = new Set(still.edges.map((e) => `${e.a}\u0001${e.b}`));
  /** the pills in this order round the ring, and the lines between them; bad: lines through a pill or too short for a head, cross: crossings */
  const geometry = (rx: number) => {
  const w = Math.round(2 * rx + maxW + 2 * pad), cx = w / 2;
  const build = (order: StillItem[], full = false) => {
    const items: StillItem[] = order.map((it, i) => { const th = -Math.PI / 2 + (2 * Math.PI * i) / n; return { ...it, w: tight(it), x: Math.round(cx + rx * Math.cos(th)), y: Math.round(cy + ry * Math.sin(th)) }; });
    const byId = new Map(items.map((it) => [it.id, it]));
    const rects = new Map(items.map((it) => [it.id, rectOf(it)]));
    const segs: [Pt, Pt][] = [];
    let bad = 0, cross = 0;
    for (const e of still.edges) {
      const a = byId.get(e.a)!, b = byId.get(e.b)!;
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, both = has.has(`${e.b}\u0001${e.a}`);
      const off = both ? { x: ((b.y - a.y) / len) * -6, y: ((b.x - a.x) / len) * 6 } : { x: 0, y: 0 };
      const seg = clipLine(rects.get(e.a)!, rects.get(e.b)!, off, a, b);
      if (!seg || Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y) < ARROW.straight + 1) { bad += 1000; segs.push([a, b]); continue; }
      segs.push(seg);
    }
    still.edges.forEach((e, k) => { if (segs[k][0] === byId.get(e.a)) return; for (const it of items) if (it.id !== e.a && it.id !== e.b && segMeetsRect(segs[k][0], segs[k][1], rects.get(it.id)!, 3)) bad++; });
    if (bad === 0 || full) for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) if (segsCross(segs[i][0], segs[i][1], segs[j][0], segs[j][1])) cross++;
    const drawn: DrawnEdge[] = [];
    if (bad === 0) still.edges.forEach((e, k) => {
      const [p0, tip] = segs[k], run = Math.hypot(tip.x - p0.x, tip.y - p0.y), dx = (tip.x - p0.x) / run, dy = (tip.y - p0.y) / run, base = { x: tip.x - dx * ARROW.head, y: tip.y - dy * ARROW.head };
      drawn.push({ a: e.a, b: e.b, count: e.count, pts: [p0, tip], d: roundedD([p0, tip]), head: headD(base, tip), tip, run, chip: null });
    });
    return { items, drawn, bad, cross, cost: bad * 10000 + cross };
  };
  return { build, w };
  };
  // the order round the ring: the written order improved by swapping two pills while that helps (every order, when 8 or fewer and swaps are not enough)
  const ringAt = (rx: number, every = false) => {
    const { build, w } = geometry(rx);
    let best = build(still.items);
    const tryOrder = (order: StillItem[]) => { const r = build(order); if (r.cost < best.cost) { best = r; return true; } return false; };
    const inOrder = () => best.items.map((it) => still.items.find((x) => x.id === it.id)!);
    if (every) {
      const rest = still.items.slice(1), perm = (k: number) => {
        if (k === rest.length) { tryOrder([still.items[0], ...rest]); return; }
        for (let i = k; i < rest.length; i++) { [rest[k], rest[i]] = [rest[i], rest[k]]; perm(k + 1); [rest[k], rest[i]] = [rest[i], rest[k]]; }
      };
      perm(0);
    } else {
      for (let pass = 0; pass < 5 && best.bad > 0; pass++) {
        let moved = false;
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const o = inOrder(); [o[i], o[j]] = [o[j], o[i]]; if (tryOrder(o)) moved = true; }
        if (!moved) break;
      }
    }
    return { best, w };
  };
  // the ring is as narrow as it can be and still clear every pill (a phone scrolls the picture sideways past 11 px type)
  let ring = ringAt(150);
  for (const rx of [150, 170, 190, 210, 230]) { ring = ringAt(rx); if (ring.best.bad === 0) break; }
  if (ring.best.bad > 0 && n <= 8) ring = ringAt(230, true);
  const best = ring.best, w = ring.w;
  if (best.bad > 0) return null;
  const { items, drawn } = best;
  // the counts: the heaviest first; along the line from its head end, then from the other, on the side with room
  const chips: Rect[] = [];
  let unplaced = 0;
  const order = drawn.map((e, i) => i).sort((i, j) => drawn[j].count - drawn[i].count || i - j);
  for (const i of order) {
    const e = drawn[i];
    if (e.count <= 1) continue;
    const { w: cw, h: ch } = chipSize(e.count), [p0, tip] = e.pts, len = e.run;
    const ux = (tip.x - p0.x) / len, uy = (tip.y - p0.y) / len, nx = -uy, ny = ux;
    const ext = Math.abs(nx) * cw / 2 + Math.abs(ny) * ch / 2;
    const cands: Rect[] = [];
    for (const gap of [BESIDE, BESIDE + 8, BESIDE + 18]) for (const f of [0.84, 0.76, 0.68, 0.6, 0.5, 0.4, 0.3, 0.2, 0.9, 0.12]) for (const side of [1, -1]) {
      const px = p0.x + (tip.x - p0.x) * f + side * nx * (ext + gap), py = p0.y + (tip.y - p0.y) * f + side * ny * (ext + gap);
      cands.push({ x: px - cw / 2, y: py - ch / 2, w: cw, h: ch });
    }
    const pick = cands.find((c) => chipClear(c, drawn, items, chips, w, h));
    if (pick) { e.chip = pick; chips.push(pick); } else unplaced++;
  }
  return { mode: "links", layout: "web", w, h, items, edges: drawn, unplaced };
}

const CELL = 30;
/** a grid header is the group's name and, apart, its node count: the count's width */
export const numW = (it: StillItem) => Math.ceil(String(it.count).length * 7.8);
const headW = (it: StillItem) => Math.ceil(it.label.length * 7.4 + numW(it) + 16);
/** the grid: a row for each group that has an edge leaving, a column for each that has one arriving (so every number has both names) */
function matrix(still: Still): StillMatrix {
  const idx = new Map(still.items.map((it, k) => [it.id, k]));
  const rows = [...new Set(still.edges.map((e) => idx.get(e.a)!))].sort((p, q) => p - q), cols = [...new Set(still.edges.map((e) => idx.get(e.b)!))].sort((p, q) => p - q);
  const rowItems = rows.map((k) => still.items[k]), colItems = cols.map((k) => still.items[k]);
  const longest = (xs: StillItem[]) => Math.max(40, ...xs.map((it) => headW(it)));
  const labelW = Math.min(150, longest(rowItems)), head = Math.min(120, longest(colItems));
  const cells: MatrixCell[] = still.edges.map((e) => { const row = rows.indexOf(idx.get(e.a)!), col = cols.indexOf(idx.get(e.b)!); return { row, col, count: e.count, x: labelW + 8 + col * CELL, y: head + 8 + row * CELL }; });
  const w = labelW + 8 + cols.length * CELL + 8, h = head + 8 + rows.length * CELL + 8;
  return { mode: "matrix", w: Math.round(w), h: Math.round(h), head, cell: CELL, labelW, rowItems, colItems, cells, max: Math.max(1, ...still.edges.map((e) => e.count)) };
}

/** how the still is drawn: its lines with counts beside them, or (when they cannot be drawn clear) the grid */
const drawn = new WeakMap<Still, StillDraw>();
export function drawStill(still: Still): StillDraw {
  const known = drawn.get(still);
  if (known) return known;
  const out: StillDraw = !still.edges.length ? { mode: "links", layout: "layers", w: still.w, h: still.h, items: still.items, edges: [], unplaced: 0 } : (links(still) ?? web(still) ?? matrix(still));
  drawn.set(still, out);
  return out;
}
/** a pill on the ring is as wide as its words and its count need (12 px type), no wider: the lines past it have the room */
const tight = (it: StillItem): number => Math.min(it.w, Math.ceil(it.label.length * 7.4 + (it.group ? numW(it) + 8 : 0) + 30));

// The gantt's dependency arrows and the phone's task names (pass 20, lane route): pure. Each `after` is a right-angled line
// with rounded corners (radius 8) and a head of the stage's shape; the last stretch into the bar is straight for 20 px (the
// head's 10 and 10 of line).
//   side: the bar starts far enough right of what it waits for (28 px or more): the line turns down in the gap and runs
//         straight into the bar's left edge.
//   top: the bar starts right at, or inside, the end of what it waits for: the line runs along the row it comes from, past
//        the bar's start, and drops straight onto the bar's top (or up onto its bottom). Two lines into one bar land 16 px apart (the heads are 12 wide).
// A name that sits above its bar (a phone) slides along its row to clear every vertical stretch (the lines, and the today
// line): a word is never on a line.
import { ARROW, headD, roundedD, straightEnd, type Pt } from "../kit/arrow";
import type { Sched } from "./part";
import type { GanttLayout } from "./layout";
import { xOf } from "./layout";

export const BAR_HALF = 9, DIAMOND = 10;
/** the strip a phone's task name takes above its bar, from the row's top (12 px type on a baseline 12 down) */
export const NAME_TOP = 2, NAME_BOTTOM = 16;

export interface DepEnd { x: number; cy: number; milestone: boolean; /** the bar's drawn width (0 for a milestone) */ wd: number }
/** a word drawn inside a bar (a bar's "60%"): a vertical stretch keeps clear of it */
export interface Word { x0: number; x1: number; y0: number; y1: number }
const WORD_GAP = 5;
/** the x nearest `want` in [lo, hi] where a vertical stretch from y0 to y1 (half a head wide, `half`) is clear of every word; `want` itself when none is */
function clearX(want: number, lo: number, hi: number, y0: number, y1: number, half: number, words: Word[]): number {
  const near = words.filter((w) => w.y1 > y0 && w.y0 < y1);
  const ok = (x: number) => !near.some((w) => x + half + WORD_GAP > w.x0 && x - half - WORD_GAP < w.x1);
  const x0 = Math.max(lo, Math.min(hi, want));
  if (ok(x0)) return x0;
  const cands = [lo, hi, ...near.flatMap((w) => [w.x1 + half + WORD_GAP + 0.5, w.x0 - half - WORD_GAP - 0.5])].filter((x) => x >= lo - 1e-6 && x <= hi + 1e-6 && ok(x));
  cands.sort((p, q) => Math.abs(p - x0) - Math.abs(q - x0) || p - q);
  return cands.length ? cands[0] : x0;
}
export interface DepLine {
  d: string; head: string; kind: "side" | "top";
  /** the line's points (the corners are rounded when drawn), ending at the tip */
  pts: Pt[]; tip: Pt;
  /** the straight run before the tip, after the corner's rounding */
  run: number;
  /** the vertical stretches (x, from y, to y, and the half-width a head there takes), for the names to keep clear of */
  vert: { x: number; y0: number; y1: number; half: number }[];
}
const STRAIGHT = ARROW.straight + 1; // the run is drawn 1 px over (a measure of it reads to half a pixel)
const need = STRAIGHT + 8; // a gap at least this wide takes the side entry with a corner of 4 or more

/** one dependency: from the end of `a` to the start of `b`; `nth`: which of the lines that drop onto b this is (0, 1, ...) */
export function routeDep(a: DepEnd, b: DepEnd, nth = 0, words: Word[] = []): DepLine {
  const xs = a.milestone ? a.x + DIAMOND : a.x + a.wd, y1 = a.cy, y2 = b.cy;
  const xt = b.milestone ? b.x - DIAMOND : b.x;
  const gap = xt - xs;
  if (gap >= need && y1 !== y2) {
    const r = Math.min(ARROW.radius, (gap - STRAIGHT) / 2);
    const hiX = xt - STRAIGHT - r, loX = xs + r;
    const mx = clearX(Math.min(hiX, xs + Math.max(ARROW.radius, 10)), loX, Math.max(loX, hiX), Math.min(y1, y2), Math.max(y1, y2), 0, words);
    const tip = { x: xt, y: y2 };
    const pts = [{ x: xs, y: y1 }, { x: mx, y: y1 }, { x: mx, y: y2 }, tip];
    const base = { x: xt - ARROW.head, y: y2 };
    return {
      d: roundedD(pts, r), head: headD(base, tip), kind: "side", pts, tip,
      run: straightEnd(pts, r), vert: [{ x: mx, y0: Math.min(y1, y2), y1: Math.max(y1, y2), half: 0 }],
    };
  }
  // top: drop onto the bar (a milestone's top point)
  const down = y2 > y1, half = b.milestone ? DIAMOND : BAR_HALF;
  const inner = b.milestone ? 0 : Math.max(0, b.wd / 2 - 3);
  let xd = b.milestone ? b.x : b.x + Math.min(12 + nth * 16, inner);
  if (!b.milestone && b.wd <= 6) xd = b.x + b.wd / 2;
  xd = Math.max(xd, xs + 1);
  // inside a bar: clear of any word in the rows the drop passes (the bar's own "60%" included)
  if (!b.milestone && b.wd > 6) xd = clearX(xd, Math.max(b.x + 3, xs + 1), b.x + b.wd - 3, Math.min(y1, y2), Math.max(y1, y2), ARROW.head * ARROW.headSide + 1, words);
  const tipY = down ? y2 - half : y2 + half, tip = { x: xd, y: tipY };
  const baseY = down ? tipY - ARROW.head : tipY + ARROW.head, base = { x: xd, y: baseY };
  const pts = xd - xs < 0.5 ? [{ x: xs, y: y1 }, tip] : [{ x: xs, y: y1 }, { x: xd, y: y1 }, tip];
  return {
    d: roundedD(pts), head: headD(base, tip), kind: "top", pts, tip, run: straightEnd(pts),
    vert: [{ x: xd, y0: Math.min(y1, tipY), y1: Math.max(y1, tipY), half: ARROW.head * ARROW.headSide + 1 }],
  };
}

export interface NameSlot { x: number; anchor: "start" | "end"; /** false: no clear place in the row was found */ clear: boolean }
const PAD = 5;
/** where a phone's name goes: it starts at `want` (the bar's start, or the edge), and slides to the nearest place that no vertical
 *  stretch crosses. `w`: the name's width; `room`: the drawing's width; `y`: the row's top; `lines`: every vertical stretch. */
export function placeName(want: number, w: number, y: number, room: number, lines: { x: number; y0: number; y1: number; half: number }[], end = false): NameSlot {
  const top = y + NAME_TOP, bottom = y + NAME_BOTTOM;
  const hit = (x0: number, v: { x: number; y0: number; y1: number; half: number }) => v.y1 > top && v.y0 < bottom && v.x + v.half + PAD > x0 && v.x - v.half - PAD < x0 + w;
  const here = lines.filter((v) => v.y1 > top && v.y0 < bottom);
  const lo = 4, hi = Math.max(lo, room - 4 - w);
  const start0 = end ? room - 4 - w : Math.max(lo, Math.min(hi, want));
  if (!here.some((v) => hit(start0, v))) return { x: end ? room - 4 : start0, anchor: end ? "end" : "start", clear: true };
  const cands = new Set<number>([lo, hi]);
  for (const v of here) { cands.add(v.x + v.half + PAD + 0.5); cands.add(v.x - v.half - PAD - w - 0.5); }
  // a name stays over its bar: past the line on the side it starts (a name at the right edge: before it, on the edge's side)
  const side = (x: number) => (end ? (x > start0 ? 1 : 0) : x < start0 ? 1 : 0);
  const free = [...cands].filter((x) => x >= lo - 1e-6 && x <= hi + 1e-6 && !here.some((v) => hit(x, v))).sort((p, q) => side(p) - side(q) || Math.abs(p - start0) - Math.abs(q - start0) || p - q);
  if (!free.length) return { x: end ? room - 4 : start0, anchor: end ? "end" : "start", clear: false };
  return { x: free[0] + (end ? w : 0), anchor: end ? "end" : "start", clear: true };
}

/** where the grid lines are not drawn: behind a phone's task names and a section's band (the band hid them; a name on a line is not allowed) */
export interface Gap { x0: number; x1: number; y0: number; y1: number }
export interface Plan { deps: { key: string; line: DepLine }[]; names: Map<string, NameSlot>; verts: { x: number; y0: number; y1: number; half: number }[]; gaps: Gap[] }
/** the pieces of a vertical grid line at x, from y1 to y2, that no gap crosses */
export function cutLine(x: number, y1: number, y2: number, gaps: Gap[]): [number, number][] {
  const here = gaps.filter((g) => g.x0 <= x && x <= g.x1 && g.y1 > y1 && g.y0 < y2).sort((a, b) => a.y0 - b.y0);
  const out: [number, number][] = [];
  let at = y1;
  for (const g of here) { if (g.y0 > at) out.push([at, g.y0]); at = Math.max(at, g.y1); }
  if (at < y2) out.push([at, y2]);
  return out;
}
/** every arrow and (on a phone) every name of one drawing: `nameW` measures a name; `today`: the today line's x, if drawn */
export function planGantt(L: GanttLayout, sched: Sched[], today: number | null, nameW: (label: string) => number, barText: (s: Sched, wd: number) => number = () => 0): Plan {
  const byId = new Map(sched.map((s) => [s.id, s]));
  const rowOf = new Map<string, number>(), topOf = new Map<string, number>();
  for (const r of L.rows) if (r.kind === "task") { rowOf.set(r.s.id, r.cy); topOf.set(r.s.id, r.y); }
  const endOf = (s: Sched): DepEnd => ({ x: xOf(L, s.start), cy: rowOf.get(s.id)!, milestone: s.milestone, wd: Math.max(s.milestone ? 0 : 4, xOf(L, s.end) - xOf(L, s.start)) });
  // the words inside bars (a desktop bar over 90 px wide says its progress at 8 px in): the arrows' vertical stretches keep clear of them
  const words: Word[] = [];
  for (const s of sched) {
    const cy = rowOf.get(s.id), x = xOf(L, s.start), wd = Math.max(s.milestone ? 0 : 4, xOf(L, s.end) - x), w = barText(s, wd);
    if (cy !== undefined && w > 0) words.push({ x0: x + 8, x1: x + 8 + w, y0: cy - 8, y1: cy + 8 });
  }
  const drops = new Map<string, number>();
  const deps: Plan["deps"] = [];
  for (const s of sched) for (const a of s.after) {
    const p = byId.get(a);
    if (!p || !rowOf.has(p.id) || !rowOf.has(s.id)) continue;
    const n = drops.get(s.id) ?? 0, line = routeDep(endOf(p), endOf(s), n, words);
    if (line.kind === "top") drops.set(s.id, n + 1);
    deps.push({ key: `${a}>${s.id}`, line });
  }
  const verts = deps.flatMap((d) => d.line.vert);
  if (today !== null) verts.push({ x: today, y0: 0, y1: L.totalH, half: 0 });
  const names = new Map<string, NameSlot>();
  if (L.phone) for (const s of sched) {
    const y = topOf.get(s.id);
    if (y === undefined) continue;
    const x = xOf(L, s.start), w = nameW(s.label);
    names.set(s.id, placeName(Math.max(4, x), w, y, L.svgW, verts, x + Math.max(4 - x, 0) + w + 4 > L.svgW));
  }
  const gaps: Gap[] = [];
  for (const r of L.rows) if (r.kind === "section") gaps.push({ x0: -1, x1: L.svgW + 1, y0: r.y, y1: r.y + 28 });
  if (L.phone) for (const s of sched) {
    const slot = names.get(s.id), y = topOf.get(s.id);
    if (!slot || y === undefined) continue;
    const w = nameW(s.label), x0 = slot.anchor === "end" ? slot.x - w : slot.x;
    gaps.push({ x0: x0 - 3, x1: x0 + w + 3, y0: y + NAME_TOP - 1, y1: y + NAME_BOTTOM + 1 });
  }
  return { deps, names, verts, gaps };
}

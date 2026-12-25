// The one annotation model (design 4): line, band, point, label, note; every annotation a mark; the theme's --chart-ann-* tokens;
// the reader's "Annotations" switch (off: no prims, no marks; the list stays: ../ann-ui.tsx). Owner: P7.
//
// Two drawers, one result (`AnnOut`: `under` the data, `over` it, and one mark each):
//   - cartesianAnnotations(m, f, ctx, on): every cartesian chart (the core's buildCartesian calls it). An old-words line or band on a
//     plain vertical chart is drawn by ../xy/shared.ts (so every old drawing stays the same); everything else (a point, a label, a note,
//     a horizontal chart, a number x) by the drawer here, with the same classes and keys (`ann:<i>`).
//   - drawAnnotations(frame, anns, ctx, anchors, on): polar, partition and calendar (and any frame): a point, label or note `on:` a
//     named thing (the preset says where it is in `anchors`), a ring or ring band at a value on a polar frame.
// Looks come from the page's tokens (`--chart-ann-line`, `-band`, `-ink`, `-pin`: ./theme.css, ./css/annotations.css); a tone given to
// an annotation paints it in that tone's colour instead.
import { annotations as xyAnnotations, annValue, lineHits, tagText, xWords, yWords, type Line, type Target } from "../xy/shared";
import { tickText } from "../axis";
import type { Ctx, Frame } from "../xy/frame";
import { ANN_ROW } from "../xy/frame";
import type { ChartAnn } from "../../../core/chart-ann";
import type { Ann, XyModel } from "../xy/model";
import { clip } from "../axis";
import type { Annotation, AnnOut, AnyFrame, CartesianFrame, CoreCtx, Mark, PolarFrame, Prim, Rect } from "./types";
import { funnelWordBox } from "../../render/font";

const r2 = (v: number): number => Math.round(v * 100) / 100;
const OLD = ["event", "range", "threshold"];
const EMPTY: AnnOut = { under: [], over: [], marks: [] };
const roleOf = (tone: string): string | null => (!tone ? null : tone === "acc" ? "accent" : tone);
/** a tap shape under a small mark: 44 px square round its centre (a finger), as the legend's help shape */
const help = (cx: number, cy: number, room: Rect): { rect: Rect; hit: string } => {
  const x = Math.max(room.x, Math.min(room.x + room.w - 44, cx - 22)), y = Math.max(room.y, Math.min(room.y + room.h - 44, cy - 22));
  return { rect: { x, y, w: 44, h: 44 }, hit: "M0 0H44V44H0Z" };
};

// ------------------------------------------------------------------ the old words as the one model
/** the old annotation words as the one model (design 4: `at` = an x line, `from`/`to` = an x band, `y` = a y line, `y: [a, b]` = a y band;
 *  the new kinds: a point is `at: [from, y]` or, with no y, `on` a category) */
export function fromOld(a: Ann & { on?: string }): Annotation {
  const base = { label: a.label, text: a.text, tone: a.tone, axis: a.axis, goal: a.goal, fill: a.fill, when: a.when, ...(a.kind === "range" && a.on !== undefined ? { on: a.on } : {}) };
  const k = a.kind as string;
  if (k === "point" || k === "label" || k === "note") return { kind: k, ...(a.on !== undefined && a.from === undefined ? { on: a.on } : a.y !== undefined ? { at: [a.from ?? 0, a.y] as [number, number] } : { x: a.from ?? 0, on: a.on }), ...base };
  if (k === "event") return { kind: "line", x: a.from, ...base };
  if (k === "range") return { kind: "band", x: [a.from ?? 0, a.to ?? 0], ...base };
  return a.y2 !== undefined ? { kind: "band", y: [a.y ?? 0, a.y2], ...base } : { kind: "line", y: a.y, ...base };
}
/** the annotations of a chart spec (the fence reader's `opts.ann` JSON) as the one model: for a preset with its own frame */
export function annotationsOf(opts: Record<string, string>): Annotation[] {
  try { const a = JSON.parse(opts.ann ?? "[]"); return Array.isArray(a) ? a.filter((n) => n && typeof n === "object").map((n) => fromOld({ label: String(n.label ?? ""), text: String(n.text ?? ""), tone: String(n.tone ?? ""), when: String(n.when ?? ""), axis: n.axis === "y2" ? "y2" : "y", ...n })) : []; } catch { return []; }
}

// ------------------------------------------------------------------ pins keep off words (r1b)
/** the boxes the words of a drawing take (text prims; a turned arc label as a square): a note's pin keeps off them */
export function wordBoxes(prims: Prim[], ctx: { measure: (s: string, f: any) => number }): Rect[] {
  const out: Rect[] = [];
  for (const p of prims as any[]) {
    if (p.k !== "text" || !Array.isArray(p.lines)) continue;
    const f = funnelWordBox(p); if (f) { out.push(f); continue; }
    const w = Math.max(0, ...p.lines.map((l: string) => ctx.measure(l, p.font))), h = p.lines.length * 16, turned = /rot|turn/.test(String(p.cls ?? ""));
    const x0 = p.anchor === "middle" ? p.x - w / 2 : p.anchor === "end" ? p.x - w : p.x, y0 = p.y - 13;
    out.push(turned ? { x: p.x - w / 2, y: p.y - w / 2, w, h: w } : { x: x0, y: y0, w, h: h + 1 });
  }
  return out;
}
const hits = (cx: number, cy: number, r: number, bs: Rect[]): boolean => bs.some((b) => cx + r > b.x - 1 && cx - r < b.x + b.w + 1 && cy + r > b.y - 1 && cy - r < b.y + b.h + 1);
/** where a note's pin goes: its place when no word is under it, else the nearest free spot inside the thing it marks (`from`: its rect), else round it, always inside `room` */
export function pinSpot(x: number, y: number, from: Rect | undefined, avoid: Rect[], room: Rect, r = 10): { x: number; y: number } {
  if (!avoid.length || !hits(x, y, r, avoid)) return { x, y };
  const ok = (px: number, py: number): boolean => px - r >= room.x && px + r <= room.x + room.w && py - r >= room.y && py + r <= room.y + room.h && !hits(px, py, r, avoid);
  const cand: [number, number][] = [];
  if (from && from.w >= 2 * r && from.h >= 2 * r) {
    const l = from.x + r + 1, rt = from.x + from.w - r - 1, t = from.y + r + 1, b = from.y + from.h - r - 1, mx = from.x + from.w / 2, my = from.y + from.h / 2;
    cand.push([rt, t], [l, t], [rt, b], [l, b], [mx, t], [mx, b], [rt, my], [l, my]);
  }
  for (const d of [18, 26, 36, 48, 60]) for (const [dx, dy] of [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]]) cand.push([x + dx * d * (dx && dy ? 0.75 : 1), y + dy * d * (dx && dy ? 0.75 : 1)]);
  const best = cand.filter(([px, py]) => ok(px, py)).sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y))[0];
  return best ? { x: best[0], y: best[1] } : { x, y };
}

// ------------------------------------------------------------------ small drawing pieces (one look for every frame)
interface Look { k: string; role: string | null; toned: boolean; ci: number }
/** a ring (a point), its words (chip) above it or below when there is no room */
/** `avoid` (pfix, round and tree charts): words the chip keeps off: above the ring, else below it, else beside it (the first spot that touches none) */
function pointPrims(k: string, x: number, y: number, label: string, lk: Look, room: Rect, ctx: CoreCtx, out: Prim[], avoid?: Rect[]): Rect {
  const un = lk.toned ? "" : " ca-un";
  out.push({ k: "dot", key: `${k}:m`, x: r2(x), y: r2(y), r: 5, role: lk.role, hollow: true, cls: `ca-pt${un}` });
  const words = label, cw = Math.min(room.w - 8, ctx.measure(words, "chip") * 1.15 + 24); // (pass 20 ANNOT: shortened once, by tagText)
  const inX = (c: number): number => Math.max(room.x + cw / 2 + 2, Math.min(room.x + room.w - cw / 2 - 2, c));
  if (avoid?.length) {
    // spots as [chip centre x, chip top y]
    const spots: [number, number][] = [[inX(x), y - 26], [inX(x), y + 12], [inX(x + 12 + cw / 2), y - 9], [inX(x - 12 - cw / 2), y - 9]].filter(([, t]) => t >= room.y && t + 18 <= room.y + room.h) as [number, number][];
    const free = (c: number, t: number): boolean => !avoid.some((o) => c - cw / 2 < o.x + o.w + 2 && c + cw / 2 > o.x - 2 && t < o.y + o.h + 2 && t + 18 > o.y - 2);
    const s = spots.find(([c, t]) => free(c, t));
    if (s) { out.push({ k: "chip", key: `${k}:c`, x: r2(s[0]), y: r2(s[1] + 14), words, role: lk.role, cls: `ca-chip${un}` }); return { x: s[0] - cw / 2, y: s[1], w: cw, h: 18 }; }
  }
  const cx = inX(x), above = y - 24 >= room.y;
  out.push({ k: "chip", key: `${k}:c`, x: r2(cx), y: r2(above ? y - 12 : y + 26), words, role: lk.role, cls: `ca-chip${un}` });
  return { x: cx - cw / 2, y: above ? y - 26 : y + 12, w: cw, h: 18 };
}
/** words with a leader line and a small dot on the place; no ring */
function labelPrims(k: string, x: number, y: number, label: string, lk: Look, room: Rect, ctx: CoreCtx, out: Prim[]): Rect {
  const un = lk.toned ? "" : " ca-un", words = label, w = ctx.measure(words, "sub") * 1.1;
  const right = x + 22 + w <= room.x + room.w || x - 22 - w < room.x, up = y - 22 >= room.y;
  const tx = right ? x + 20 : x - 20, ty = up ? y - 20 : y + 24;
  out.push({ k: "path", key: `${k}:l`, d: `M${r2(x)} ${r2(y)}L${r2(tx + (right ? -3 : 3))} ${r2(ty + (up ? 4 : -9))}`, role: lk.role, width: "thin", cls: `ca-leader${un}` });
  out.push({ k: "dot", key: `${k}:m`, x: r2(x), y: r2(y), r: 2.5, role: lk.role, cls: `ca-dot${un}` });
  out.push({ k: "text", key: `${k}:t`, x: r2(tx), y: r2(ty), lines: [words], font: "sub", anchor: right ? "start" : "end", ink: "ink", cls: `ca-label${un}` });
  return { x: right ? tx - 2 : tx - w - 2, y: ty - 14, w: w + 4, h: 20 };
}
/** a small numbered pin; the words open in the popover */
function pinPrims(k: string, x: number, y: number, n: number, lk: Look, out: Prim[]): void {
  const un = lk.toned ? "" : " ca-un";
  out.push({ k: "dot", key: `${k}:m`, x: r2(x), y: r2(y), r: 9, role: lk.role, cls: `ca-pin${un}` });
  out.push({ k: "text", key: `${k}:n`, x: r2(x), y: r2(y + 4), lines: [String(n)], font: "chip", anchor: "middle", ink: "ink", cls: "ca-pin-n" });
}
/** the mark of a small drawn thing: its box, and a 44 px tap shape under it */
function markOf(a: Annotation, k: string, box: Rect, cx: number, cy: number, room: Rect, meta: string, note?: number): Mark {
  const r = { x: Math.max(0, box.x), y: Math.max(0, box.y), w: Math.max(24, box.w), h: Math.max(24, box.h) };
  return { key: k, kind: "ann", rect: r, title: a.label, meta: note ? `Note ${note}. ${meta}` : meta, text: a.text || undefined, ...(note ? { note } : {}), help: help(cx, cy, room) };
}


// ------------------------------------------------------------------ p21j: a narrow chart: the mark and a numbered pin, the words in the key
/** the chart is narrower than ANN_PIN_W (the page's drawing asks for it: ctx.pins): no tag, no leader; each annotation is its line, band or
 *  point and one small pin with its number (its place in the list: the key under the chart says the same number and the words) */
export const pinsOn = (ctx: unknown): boolean => !!(ctx as { pins?: boolean }).pins;
const PIN_R = 9, PIN_GAP = 2 * PIN_R + 6, AIR = 20; // pins keep 6 px apart (never touch); a pin that may slide along its line looks for a place AIR px off the curves
/** what a pin keeps off, besides words: the chart's box (a pin is always whole inside it) and the data drawn (boxes, bars, dots, curves) */
export interface PinEnv { box: Rect; boxes: Rect[]; lines: Line[]; words: Rect[] }
const sameBox = (a: Rect, b: Rect): boolean => Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < 2 && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < 2 && Math.abs(a.w - b.w) < 4 && Math.abs(a.h - b.h) < 4;
/** a pin keeps whole inside `bounds`, 6 px from the pins already placed, off the words (`avoid`) and off the data drawn (`env`, but not the mark it is for: `own`).
 *  Of the places a caller lists it takes the first that is best: clear of all that, else only touching data, else only touching words, else only apart from the pins;
 *  with none inside the box the first place is nudged inward. */
function pinPlacer(bounds: Rect, avoid: Rect[], env?: PinEnv): (cands: [number, number][], own?: Rect, roomy?: boolean) => { x: number; y: number } {
  const placed: { x: number; y: number }[] = [];
  const inB = (x: number, y: number): boolean => x - PIN_R >= bounds.x - 0.01 && x + PIN_R <= bounds.x + bounds.w + 0.01 && y - PIN_R >= bounds.y - 0.01 && y + PIN_R <= bounds.y + bounds.h + 0.01;
  const apart = (x: number, y: number): boolean => placed.every((q) => Math.hypot(q.x - x, q.y - y) >= PIN_GAP - 0.01);
  const clear = (x: number, y: number): number => Math.min(Infinity, ...placed.map((q) => Math.hypot(q.x - x, q.y - y)));
  const onData = (x: number, y: number, own?: Rect): boolean => {
    if (!env) return false;
    const r = PIN_R - 0.5;
    for (const b of env.boxes) {
      if (own && sameBox(b, own)) continue;
      const dx = Math.max(b.x - x, 0, x - (b.x + b.w)), dy = Math.max(b.y - y, 0, y - (b.y + b.h));
      if (dx * dx + dy * dy < r * r) return true;
    }
    const sq = { x: x - r, y: y - r, w: 2 * r, h: 2 * r };
    return env.lines.some((l) => !(own && sameBox(l.box, own)) && lineHits(l, sq, 2)); // (2 px of air: a pin beside a curve does not touch it)
  };
  /** how far (px, centre to line) the nearest drawn line is, up to AIR */
  const air = (x: number, y: number, own?: Rect): number => {
    let m = AIR;
    for (const l of env?.lines ?? []) {
      if (own && sameBox(l.box, own)) continue;
      for (let j = 1; j < l.pts.length; j++) {
        const [ax, ay] = l.pts[j - 1], [bx, by] = l.pts[j], dx = bx - ax, dy = by - ay, k = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / k));
        m = Math.min(m, Math.hypot(x - ax - u * dx, y - ay - u * dy));
      }
    }
    return m;
  };
  return (cands, own, roomy) => {
    let best = -1, bt = 9, ba = -1;
    cands.forEach(([x, y], j) => {
      if (!inB(x, y)) return;
      const t = !apart(x, y) ? 4 : (() => { const w = hits(x, y, PIN_R, avoid), d = onData(x, y, own); return !w && !d ? 0 : !d ? 1 : !w ? 2 : 3; })();
      // (roomy: along a line the pin may slide on, of the places that are as good, the first with AIR px to the curves, else the one with most)
      if (t < bt) { bt = t; best = j; ba = roomy && t < 4 ? air(x, y, own) : -1; }
      else if (roomy && t === bt && t < 4 && ba < AIR) { const a = air(x, y, own); if (a > ba) { best = j; ba = a; } }
    });
    let c: [number, number];
    if (best < 0) c = [Math.max(bounds.x + PIN_R, Math.min(bounds.x + bounds.w - PIN_R, cands[0][0])), Math.max(bounds.y + PIN_R, Math.min(bounds.y + bounds.h - PIN_R, cands[0][1]))];
    else if (bt === 4) c = cands.filter(([x, y]) => inB(x, y)).sort((a, b) => clear(b[0], b[1]) - clear(a[0], a[1]))[0];
    else c = cands[best];
    const at = { x: r2(c[0]), y: r2(c[1]) };
    placed.push(at);
    return at;
  };
}
/** places along a line or edge from `from`, every `step` px, `len` px long (a vertical line: down it; a horizontal line: along it) */
const slide = (from: [number, number], dir: [number, number], len: number, step = 6): [number, number][] => {
  const out: [number, number][] = [];
  for (let d = 0; d <= len; d += step) out.push([from[0] + dir[0] * d, from[1] + dir[1] * d]);
  return out.length ? out : [from];
};
/** places across an edge of length `lo..hi` round `mid`: the middle, then either side of it (PIN_GAP apart), all inside `lo..hi` */
const across = (mid: number, lo: number, hi: number): number[] => {
  const out = [Math.max(lo, Math.min(hi, mid))];
  for (let d = PIN_GAP; mid - d >= lo - 0.01 || mid + d <= hi + 0.01; d += PIN_GAP) { if (mid + d <= hi + 0.01) out.push(mid + d); if (mid - d >= lo - 0.01) out.push(mid - d); }
  return out;
};
/** places touching a mark's box `b` (a pin never covers what it marks): above it, beside it, the corners, then a pin's width further, below last */
const aroundBox = (b: Rect, x: number, y: number): [number, number][] => {
  const d = PIN_R + 0.5, rx = b.x + b.w + d, lx = b.x - d, ty = b.y - d, k = d * 0.72;
  return [[x, ty], [rx, y], [lx, y], [b.x + b.w + k, b.y - k], [b.x - k, b.y - k], [x, ty - PIN_GAP], [rx, y - PIN_GAP], [lx, y - PIN_GAP], [x, b.y + b.h + d], [b.x + b.w + k, b.y + b.h + k], [b.x - k, b.y + b.h + k]];
};
const dotBox = (x: number, y: number, r: number): Rect => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r });
/** the pin: a numbered dot AT its mark (keys `:pin`, `:pin-n`: `:p` is a pointer's; a pin is not a tag, nothing moves it) */
function numberedPin(k: string, x: number, y: number, n: number, lk: Look, out: Prim[]): void {
  const un = lk.toned ? "" : " ca-un";
  out.push({ k: "dot", key: `${k}:pin`, x: r2(x), y: r2(y), r: PIN_R, role: lk.role, cls: `ca-pin${un}` });
  out.push({ k: "text", key: `${k}:pin-n`, x: r2(x), y: r2(y + 4), lines: [String(n)], font: "chip", anchor: "middle", ink: "ink", cls: "ca-pin-n" });
}
/** the mark of a pin: its 24 px box, a 44 px tap shape, the words and its number (a tap or the key's entry opens the same note); `said`: the laptop tag's words, for the key */
function pinMark(a: { label: string; text?: string }, k: string, x: number, y: number, room: Rect, meta: string, n: number, said?: string): Mark {
  return { ...markOf(a as unknown as Annotation, k, { x: x - 12, y: y - 12, w: 24, h: 24 }, x, y, room, meta, n), ...(said ? { said } : {}) };
}
/** the outline round a heatmap or calendar cell a note marks (as the laptop's pointer draws it): the cell stays whole to see */
const cellOutline = (k: string, cell: Rect, role: string | null, toned: boolean): Prim => ({ k: "rect", key: `${k}:cell`, rect: { x: r2(cell.x - 1), y: r2(cell.y - 1), w: r2(cell.w + 2), h: r2(cell.h + 2) }, fill: "none", role, edge: "role", r: 3, cls: `ca-pointer-cell${toned ? "" : " ca-un"}` });

/** the cartesian drawer at a narrow width: the same lines, bands and points as the wide drawing, each with its pin and no words */
function cartesianPins(m: XyModel, f: CartesianFrame, ctx: Ctx, avoid: Rect[], env?: PinEnv): AnnOut {
  const H = f.horizontal, numberX = !!f.xs && !f.time, p = f.plot, n = Math.max(1, f.n);
  const under: Prim[] = [], over: Prim[] = [], marks: Mark[] = [], to: Record<number, Target> = {};
  const catPx = (v: number): number => (H ? p.y + ((v + 0.5) * p.h) / n : f.time ? f.time(v) : numberX ? f.px(v) : p.x + ((v + 0.5) * p.w) / n);
  const half = f.time || numberX ? 0 : (H ? p.h : p.w) / n / 2;
  const valPx = (axis: "y" | "y2", v: number): number => f.val(axis === "y2" && f.scale.y2 ? "y2" : "y", v);
  const tz = f.time ? ` (${m.tz})` : "";
  const box = env?.box ?? { x: p.x, y: p.y - ANN_ROW, w: p.w, h: p.h + ANN_ROW };
  const place = pinPlacer({ x: box.x, y: box.y, w: box.w, h: p.y + p.h - box.y }, avoid, env);
  const R = PIN_R + 1, topY = p.y - ANN_ROW / 2 - 1; // (the row over the plot the frame keeps for the pins of lines and bands)
  // the thing a note is on: the smallest bar, dot or cell drawn there (never a word): its pin touches it, never covers it
  const ownAt = (x: number, y: number): Rect | undefined => {
    if (!env) return undefined;
    let best: Rect | undefined, ba = Infinity;
    const test = (b: Rect): void => { if (x >= b.x - 1.5 && x <= b.x + b.w + 1.5 && y >= b.y - 1.5 && y <= b.y + b.h + 1.5 && b.w * b.h < ba) { ba = b.w * b.h; best = b; } };
    for (const b of env.boxes) if (!env.words.includes(b)) test(b);
    for (const l of env.lines) if (l.fill) test(l.box);
    return best;
  };
  m.anns.forEach((a0, i) => {
    const a = a0 as unknown as ChartAnn;
    if ((a0.kind as string) === "skip") return;
    const k = `ann:${i}`, role = roleOf(a.tone), lk: Look = { k, role, toned: !!a.tone, ci: i }, meta = a.when + tz, num = i + 1;
    const pin = (at: { x: number; y: number }, said?: string) => { numberedPin(k, at.x, at.y, num, lk, over); marks.push(pinMark(a, k, at.x, at.y, p, meta, num, said)); };
    if (a.kind === "point" || a.kind === "label" || a.kind === "note") {
      if (a.from === undefined) return;
      const c = catPx(a.from), v = a.y !== undefined ? valPx(a.axis, a.y) : (() => { const t = topOf(m, Math.round(a.from!), a.axis); return Number.isFinite(t) ? valPx(a.axis, t) : H ? p.x + p.w / 2 : p.y + p.h / 2; })();
      const lift = a.y === undefined ? 13 : 0, v2 = H ? Math.min(p.x + p.w - 9, v + lift) : Math.max(p.y + 4, v - lift);
      const x = H ? v2 : c, y = H ? c : v2;
      if (x < p.x - 1 || x > p.x + p.w + 1 || y < p.y - 1 || y > p.y + p.h + 1) return;
      // the laptop tag's words: the author's, then the category and its value ("Busy · Tue: 22")
      const cat = numberX || f.time ? xWords(m, a.from, numberX) : m.x[Math.round(a.from)] ?? "", val = a.y !== undefined ? a.y : topOf(m, Math.round(a.from), a.axis);
      const where = Number.isFinite(val) ? (numberX ? `${cat}, ${yWords(m, val, a.axis === "y2" ? "y2" : "y")}` : `${cat}: ${yWords(m, val, a.axis === "y2" ? "y2" : "y")}`) : cat;
      if (a.kind === "point") { over.push({ k: "dot", key: `${k}:m`, x: r2(x), y: r2(y), r: 5, role, hollow: true, cls: `ca-pt${lk.toned ? "" : " ca-un"}` }); to[i] = { pt: { x, y, r: 6 } }; pin(place(aroundBox(dotBox(x, y, 5), x, y)), tagText(a.label, where, 200)); }
      else if (a.kind === "label") { over.push({ k: "dot", key: `${k}:m`, x: r2(x), y: r2(y), r: 2.5, role, cls: `ca-dot${lk.toned ? "" : " ca-un"}` }); to[i] = { pt: { x, y, r: 6 } }; pin(place(aroundBox(dotBox(x, y, 2.5), x, y)), tagText(a.label, where, 200)); }
      else {
        // a note: a heatmap cell is outlined and its pin sits on the cell's top edge (between two numbers, never on one); anything else: the pin touches the bar or dot it marks
        const rows = (m as unknown as { rows?: unknown[] }).rows?.length, cell = m.kind === "heatmap" && rows ? { x: x - f.size / 2, y: y - p.h / rows / 2, w: f.size, h: p.h / rows } : undefined;
        if (cell) {
          over.push(cellOutline(k, cell, role, lk.toned)); to[i] = { cell };
          const cx = cell.x + cell.w / 2;
          pin(place([[cx, cell.y], [cx, cell.y + cell.h], ...aroundBox(cell, cx, cell.y + cell.h / 2)], cell));
        } else {
          to[i] = { pt: { x, y, r: 0 } };
          const own = ownAt(x, y);
          pin(place(aroundBox(own ?? dotBox(x, y, 2.5), x, y), own));
        }
      }
      return;
    }
    // (the laptop tag's words: the author's, then the value or range: "Team target · 20", "Release week · Wed–Thu")
    const said = tagText(a.label, annValue(m.anns[i], m, numberX), 200);
    if (a.kind === "event" && a.from !== undefined) {
      const c = catPx(a.from);
      over.push({ k: "path", key: `${k}:l`, d: H ? `M${r2(p.x)} ${r2(c)}L${r2(p.x + p.w)} ${r2(c)}` : `M${r2(c)} ${r2(p.y)}L${r2(c)} ${r2(p.y + p.h)}`, role, dashed: true, width: "line", cls: "xy-ann" });
      to[i] = { lines: [H ? [[p.x, c], [p.x + p.w, c]] : [[c, p.y], [c, p.y + p.h]]] };
      pin(place(H ? slide([p.x + p.w - R, c], [-1, 0], p.w - 2 * R) : [[c, topY], ...slide([c, p.y + R], [0, 1], p.h - 2 * R)]), said);
    } else if (a.kind === "range" && a.from !== undefined && a.to !== undefined) {
      const c0 = Math.max(H ? p.y : p.x, catPx(a.from) - half), c1 = Math.min(H ? p.y + p.h : p.x + p.w, catPx(a.to) + half), len = Math.max(2, c1 - c0), mid = c0 + len / 2;
      under.push({ k: "rect", key: `${k}:r`, rect: H ? { x: r2(p.x), y: r2(c0), w: r2(p.w), h: r2(len) } : { x: r2(c0), y: r2(p.y), w: r2(len), h: r2(p.h) }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      over.push({ k: "path", key: `${k}:l`, d: H ? `M${r2(p.x)} ${r2(c0)}L${r2(p.x + p.w)} ${r2(c0)}M${r2(p.x)} ${r2(c1)}L${r2(p.x + p.w)} ${r2(c1)}` : `M${r2(c0)} ${r2(p.y)}L${r2(c0)} ${r2(p.y + p.h)}M${r2(c1)} ${r2(p.y)}L${r2(c1)} ${r2(p.y + p.h)}`, role, dashed: true, width: "thin", cls: "xy-ann" });
      to[i] = { box: H ? { x: p.x, y: c0, w: p.w, h: len } : { x: c0, y: p.y, w: len, h: p.h } };
      if (H) { const y0 = len >= 2 * R ? c0 + R : mid; pin(place(slide([p.x + p.w - R, y0], [-1, 0], p.w - 2 * R)), said); }
      else {
        // at the band's top: over it in the pin row (its middle, then either side inside the band, then just past its ends), then along the band's top edge, then down
        const xs = len >= 2 * R ? across(mid, c0 + R, c1 - R) : [mid];
        pin(place([...xs.map((x) => [x, topY] as [number, number]), [c1 + 2, topY], [c0 - 2, topY], ...slide([0, p.y + R], [0, 1], p.h - 2 * R).flatMap(([, y]) => xs.map((x) => [x, y] as [number, number]))]), said);
      }
    } else if (a.kind === "threshold" && a.y !== undefined) {
      const v1 = valPx(a.axis, a.y), v2 = a.y2 !== undefined ? valPx(a.axis, a.y2) : v1;
      const c0 = a.goal && a.from !== undefined ? Math.max(H ? p.y : p.x, catPx(a.from) - half) : H ? p.y : p.x, c1 = a.goal && a.to !== undefined ? Math.min(H ? p.y + p.h : p.x + p.w, catPx(a.to) + half) : H ? p.y + p.h : p.x + p.w;
      const lo = Math.min(v1, v2), hi = Math.max(v1, v2), at = (v: number, d0 = c0, d1 = c1) => (H ? `M${r2(v)} ${r2(d0)}L${r2(v)} ${r2(d1)}` : `M${r2(d0)} ${r2(v)}L${r2(d1)} ${r2(v)}`);
      const rect = (v0: number, v1b: number): Rect => (H ? { x: r2(v0), y: r2(c0), w: r2(v1b - v0), h: r2(c1 - c0) } : { x: r2(c0), y: r2(v0), w: r2(c1 - c0), h: r2(v1b - v0) });
      if (a.y2 !== undefined) under.push({ k: "rect", key: `${k}:r`, rect: rect(lo, hi), fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      else if (a.fill === "above") under.push({ k: "rect", key: `${k}:r`, rect: H ? rect(v1, p.x + p.w) : rect(p.y, v1), fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      else if (a.fill === "below") under.push({ k: "rect", key: `${k}:r`, rect: H ? rect(p.x, v1) : rect(v1, p.y + p.h), fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      over.push({ k: "path", key: `${k}:l`, d: at(v1) + (a.y2 !== undefined ? at(v2) : ""), role, dashed: true, width: "line", cls: "xy-ann" });
      const seg = (v: number): [number, number][] => (H ? [[v, c0], [v, c1]] : [[c0, v], [c1, v]]);
      to[i] = a.y2 !== undefined ? { lines: [seg(v1), seg(v2)], box: rect(lo, hi) } : { lines: [seg(v1)] };
      if (H) pin(place([[(lo + hi) / 2, topY], ...slide([(lo + hi) / 2, c0 + R], [0, 1], c1 - c0 - 2 * R)]), said);
      else { const y0 = hi - lo >= 2 * R + 4 ? lo + R + 2 : (lo + hi) / 2; pin(place(slide([c1 - R - 3, y0], [-1, 0], c1 - c0 - 2 * R - 3), undefined, true), said); } // (3 px in from the plot's edge, 2 px under the band's top line)
    }
  });
  void ctx;
  return { under, over, marks, to };
}

/** a polar note's pin: just outside the wedge's outer arc (touching it, never half on it), straight out from the middle, then a pin's width to either side */
const outside = (frame: AnyFrame, at: { x: number; y: number }): [number, number][] => {
  if (frame.coord !== "polar") return [];
  const pf = frame as PolarFrame, dx = at.x - pf.cx, dy = at.y - pf.cy, d = Math.hypot(dx, dy);
  if (d < 1) return [];
  return [0, 1, -1, 2, -2].map((n) => { const a = (n * PIN_GAP) / d, c = Math.cos(a), s = Math.sin(a), ux = dx / d, uy = dy / d; return [pf.cx + (ux * c - uy * s) * (d + PIN_R + 2), pf.cy + (ux * s + uy * c) * (d + PIN_R + 2)] as [number, number]; });
};
/** polar, partition and calendar at a narrow width: a ring, an outline, a ring, a dot or nothing, and the pin */
function framePins(frame: AnyFrame, anns: Annotation[], ctx: CoreCtx, anchors: Record<string, Anchor>, avoid: Rect[]): AnnOut {
  const under: Prim[] = [], over: Prim[] = [], marks: Mark[] = [], to: Record<number, Target> = {};
  const room = frame.plot, R = PIN_R + 1;
  const place = pinPlacer(room, avoid);
  const circle = (cx: number, cy: number, r: number): [number, number][] => Array.from({ length: 49 }, (_, q) => [cx + r * Math.sin((q * Math.PI) / 24), cy - r * Math.cos((q * Math.PI) / 24)] as [number, number]);
  void ctx;
  anns.forEach((a, i) => {
    const k = `ann:${i}`, role = roleOf(a.tone), lk: Look = { k, role, toned: !!a.tone, ci: i }, meta = a.when ?? "", num = i + 1;
    const pin = (at: { x: number; y: number }, said?: string) => { numberedPin(k, at.x, at.y, num, lk, over); marks.push(pinMark(a, k, at.x, at.y, room, meta, num, said)); };
    if (frame.coord === "polar" && (a.kind === "line" || a.kind === "band") && a.y !== undefined) {
      const pf = frame as PolarFrame, ys = Array.isArray(a.y) ? a.y : [a.y];
      const r = pf.radius(ys[0]), r2v = ys.length > 1 ? pf.radius(ys[1]) : r;
      if (ys.length > 1) under.push({ k: "path", key: `${k}:r`, d: ringPath(pf.cx, pf.cy, Math.max(r, r2v), 1) + ringPath(pf.cx, pf.cy, Math.min(r, r2v), 0), role, fill: "soft", width: "thin", cls: "xy-ann-fill ca-ring-band" });
      over.push({ k: "path", key: `${k}:l`, d: ringPath(pf.cx, pf.cy, r, 1) + (ys.length > 1 ? ringPath(pf.cx, pf.cy, r2v, 1) : ""), role, dashed: true, width: "line", cls: "xy-ann ca-ring" });
      to[i] = { lines: [circle(pf.cx, pf.cy, r), ...(ys.length > 1 ? [circle(pf.cx, pf.cy, r2v)] : [])] };
      // on the ring, off the 12 o'clock spoke where the scale's numbers are: upper right first
      const rr = Math.max(r, r2v), said = tagText(a.label, ys.length > 1 ? `${tickText(Math.min(ys[0], ys[1]))}–${tickText(Math.max(ys[0], ys[1]))}` : tickText(ys[0]), 200);
      pin(place([45, -45, 70, -70, 25, -25, 100, -100, 135, -135, 160, -160].map((d) => [pf.cx + rr * Math.sin((d * Math.PI) / 180), pf.cy - rr * Math.cos((d * Math.PI) / 180)] as [number, number])), said);
      return;
    }
    if (a.kind === "band" && a.on !== undefined && anchors[a.on]?.rect) {
      const r = anchors[a.on].rect!;
      over.push({ k: "rect", key: `${k}:o`, rect: { x: r2(r.x - 2), y: r2(r.y - 2), w: r2(r.w + 4), h: r2(r.h + 4) }, fill: "none", role, edge: "role", r: 4, cls: "ca-outline" + (lk.toned ? "" : " ca-un") });
      to[i] = { box: r };
      // at the band's top: on its top edge, then just inside it
      const xs = across(r.x + r.w / 2, r.x + R, r.x + r.w - R);
      pin(place([r.y, ...slide([0, r.y + R], [0, 1], Math.max(0, r.h - 2 * R)).map((q) => q[1])].flatMap((y) => xs.map((x) => [x, y] as [number, number]))), tagText(a.label, a.on.split("|").join("–"), 200));
      return;
    }
    if ((a.kind === "point" || a.kind === "label" || a.kind === "note") && a.on !== undefined) {
      const at = anchors[a.on];
      if (!at) return;
      const said = a.kind === "note" ? undefined : tagText(a.label, a.on, 200);
      if (a.kind === "point") { over.push({ k: "dot", key: `${k}:m`, x: r2(at.x), y: r2(at.y), r: 5, role, hollow: true, cls: `ca-pt${lk.toned ? "" : " ca-un"}` }); to[i] = { pt: { x: at.x, y: at.y, r: 6 } }; pin(place(aroundBox(dotBox(at.x, at.y, 5), at.x, at.y)), said); }
      else if (a.kind === "label") { over.push({ k: "dot", key: `${k}:m`, x: r2(at.x), y: r2(at.y), r: 2.5, role, cls: `ca-dot${lk.toned ? "" : " ca-un"}` }); to[i] = { pt: { x: at.x, y: at.y, r: 6 } }; pin(place(aroundBox(dotBox(at.x, at.y, 2.5), at.x, at.y)), said); }
      else if (at.rect && frame.coord === "calendar") { over.push(cellOutline(k, at.rect, role, lk.toned)); to[i] = { cell: at.rect }; pin(place(aroundBox(at.rect, at.rect.x + at.rect.w / 2, at.rect.y + at.rect.h / 2))); }
      else { to[i] = at.rect ? { box: at.rect } : { pt: { x: at.x, y: at.y, r: 0 } }; const sp = pinSpot(at.x, at.y, at.rect, avoid, room); pin(place([...outside(frame, at), [sp.x, sp.y], ...aroundBox(dotBox(at.x, at.y, 2), at.x, at.y)])); }
    }
  });
  return { under, over, marks, to };
}


// ------------------------------------------------------------------ cartesian
/** the top of the data at category `i` (what a point on a category with no y sits on) */
function topOf(m: XyModel, i: number, axis: "y" | "y2"): number {
  const vs = m.sers.filter((s) => !s.hidden && (s.axis === axis || axis === "y") && s.kind !== "scatter" && s.kind !== "bubble");
  const pos = vs.map((s) => (s.candles ? s.candles[i]?.[1] : s.y[i])).filter((v): v is number => Number.isFinite(v as number));
  if (!pos.length) return NaN;
  return m.stacked ? pos.filter((v) => v > 0).reduce((a, b) => a + b, 0) : Math.max(...pos);
}
/** S16: an annotation whose place does not reach a finite pixel (x: 1e308, y: 1e308) is left out of the drawing; the list still has it.
 *  It becomes a "skip" (so every other `ann:<i>` keeps its key). */
function finiteOnly(m: XyModel, f: CartesianFrame): XyModel {
  const n = Math.max(1, f.n), p = f.plot, H = f.horizontal, numberX = !!f.xs && !f.time;
  const along = (v: number): number => (H ? p.y + ((v + 0.5) * p.h) / n : f.time ? f.time(v) : numberX ? f.px(v) : p.x + ((v + 0.5) * p.w) / n);
  const across = (axis: "y" | "y2", v: number): number => f.val(axis === "y2" && f.scale.y2 ? "y2" : "y", v);
  const ok = (a: Ann): boolean => {
    for (const v of [a.from, a.to]) if (v !== undefined && !Number.isFinite(along(v))) return false;
    for (const v of [a.y, a.y2]) if (v !== undefined && !Number.isFinite(across(a.axis, v))) return false;
    return true;
  };
  return m.anns.every(ok) ? m : { ...m, anns: m.anns.map((a) => (ok(a) ? a : ({ ...a, kind: "skip" } as unknown as Ann))) };
}
/** the cartesian annotations of an xy model: under the data (bands), over it (lines, tags) and their marks. `on` false (the reader's
 *  switch, writer: `annotations-on: false`): nothing is drawn and there is no mark; the list under the chart stays. */
export function cartesianAnnotations(m0: XyModel, f: CartesianFrame, ctx: Ctx, on = true, avoid: Rect[] = [], env?: PinEnv): AnnOut {
  const m = finiteOnly(m0, f);
  if (!on || !m.anns.length) return on ? xyAnnotations(m, f as unknown as Frame, ctx) : { under: [], over: [], marks: [] };
  if (pinsOn(ctx)) return cartesianPins(m, f, ctx, avoid, env); // p21j: a narrow chart: marks and numbered pins, the words in the key
  const H = f.horizontal, numberX = !!f.xs && !f.time;
  // the old drawer keeps every old-words annotation of a plain vertical chart (the same drawing as before)
  const oldOk = (a: Ann): boolean => OLD.includes(a.kind) && !H && !(numberX && a.kind !== "threshold");
  const old = xyAnnotations({ ...m, anns: m.anns.map((a) => (oldOk(a) ? a : ({ ...a, kind: "skip" } as unknown as Ann))) }, f as unknown as Frame, ctx);
  if (m.anns.every(oldOk)) return old;
  const under = [...old.under], over = [...old.over], marks: Mark[] = [...old.marks], to: Record<number, Target> = { ...old.to };
  const cc = ctx as unknown as CoreCtx, anns = m.anns as unknown as ChartAnn[];
  const p = f.plot, n = Math.max(1, f.n);
  const catPx = (v: number): number => (H ? p.y + ((v + 0.5) * p.h) / n : f.time ? f.time(v) : numberX ? f.px(v) : p.x + ((v + 0.5) * p.w) / n);
  const half = f.time || numberX ? 0 : (H ? p.h : p.w) / n / 2;
  const valPx = (axis: "y" | "y2", v: number): number => f.val(axis === "y2" && f.scale.y2 ? "y2" : "y", v);
  const tz = f.time ? ` (${m.tz})` : "";
  let tagRow = 0, topRow = 0; // a horizontal chart's value-line chips stack at the plot's top, one row each (at most 3), so two never touch
  // pass 20 ANNOT: the row nearest the plot first (a tag's pointer then never runs past the rows under it)
  const tagTop = (): number => { const n = f.annH ? Math.max(1, Math.min(3, Math.floor(f.annH / ANN_ROW + 1e-6))) : 3, r = tagRow++ % n; return f.annH ? p.y - (r + 1) * ANN_ROW + 1 : p.y + 4 + r * ANN_ROW; };
  // a point on a category with no y sits on top of the data there
  const topAt = (i: number, axis: "y" | "y2"): number => topOf(m, i, axis);
  // pfix: a frame that packs its tags (a histogram) puts each event tag on its line, in the first row where it touches no other
  const pack = new Map<number, number>();
  if ((f as { annPack?: boolean }).annPack && !H) {
    const at: number[] = [], boxes: { x: number; w: number }[] = [];
    anns.forEach((a, i) => { if (oldOk(m.anns[i]) || a.kind !== "event" || a.from === undefined) return; const w = tagW(tagText(a.label, annValue(m.anns[i], m, numberX), 24), ctx, p.w); at.push(i); boxes.push({ x: tagLeft(catPx(a.from), w, p), w }); });
    packTags(boxes).forEach((r, j) => pack.set(at[j], r));
  }
  let note = 0;
  const notes = anns.map((a) => (a.kind === "note" ? ++note : 0));
  anns.forEach((a, i) => {
    if (oldOk(m.anns[i])) return;
    const k = `ann:${i}`, role = roleOf(a.tone), lk: Look = { k, role, toned: !!a.tone, ci: i };
    const meta = a.when + tz;
    const mk = (r0: Rect) => marks.push({ key: k, kind: "ann", rect: { ...r0, x: Math.max(0, Math.min(r0.x, p.x + p.w - r0.w)), y: Math.max(0, r0.y) }, title: a.label, meta, text: a.text || undefined });
    const chipAt = (cx: number, cy: number, label: string, cls: string, w: number) => over.push({ k: "chip", key: `${k}:c`, x: r2(cx + w / 2), y: r2(cy + 14), words: label, role, cls });
    // pass 20 ANNOT: the tag's words with the value or range it is pinned to (an event's place, a range's ends, a goal's value)
    const said = tagText(a.label, annValue(m.anns[i], m, numberX), a.kind === "threshold" ? 28 : 24);
    if (a.kind === "point" || a.kind === "label" || a.kind === "note") {
      if (a.from === undefined) return;
      const c = catPx(a.from), v = a.y !== undefined ? valPx(a.axis, a.y) : (() => { const t = topAt(Math.round(a.from!), a.axis); return Number.isFinite(t) ? valPx(a.axis, t) : H ? p.x + p.w / 2 : p.y + p.h / 2; })();
      // a point on a category sits a little past the data there (not on the bar's edge), and never off the plot's top or end
      const lift = a.y === undefined ? 13 : 0, v2 = H ? Math.min(p.x + p.w - 9, v + lift) : Math.max(p.y + 4, v - lift);
      const x = H ? v2 : c, y = H ? c : v2;
      if (x < p.x - 1 || x > p.x + p.w + 1 || y < p.y - 1 || y > p.y + p.h + 1) return; // off the plot: the list still has it
      // pass 20 ANNOT: a point's and a label's words say where they are: the category and its value ("Tue: 22"), or both numbers
      const cat = numberX || f.time ? xWords(m, a.from, numberX) : m.x[Math.round(a.from)] ?? "", val = a.y !== undefined ? a.y : topAt(Math.round(a.from), a.axis);
      const where = Number.isFinite(val) ? (numberX ? `${cat}, ${yWords(m, val, a.axis === "y2" ? "y2" : "y")}` : `${cat}: ${yWords(m, val, a.axis === "y2" ? "y2" : "y")}`) : cat;
      let box: Rect;
      if (a.kind === "point") { box = pointPrims(k, x, y, tagText(a.label, where, 24), lk, p, cc, over); to[i] = { pt: { x, y, r: 6 } }; }
      else if (a.kind === "label") box = labelPrims(k, x, y, tagText(a.label, where, 28), lk, p, cc, over);
      else {
        // a heatmap cell is the thing a pin marks: it may move to a free corner of its cell, off the number
        const rows = (m as unknown as { rows?: unknown[] }).rows?.length, cell = m.kind === "heatmap" && rows ? { x: x - f.size / 2, y: y - p.h / rows / 2, w: f.size, h: p.h / rows } : undefined;
        const sp = pinSpot(x, y, cell, avoid, p);
        pinPrims(k, sp.x, sp.y, notes[i], lk, over); box = { x: sp.x - 10, y: sp.y - 10, w: 20, h: 20 };
        to[i] = cell ? { cell } : { pt: { x, y, r: 0 } };
      }
      marks.push(markOf(a as unknown as Annotation, k, a.kind === "note" ? box : { x: Math.min(box.x, x - 12), y: Math.min(box.y, y - 12), w: Math.max(box.x + box.w, x + 12) - Math.min(box.x, x - 12), h: Math.max(box.y + box.h, y + 12) - Math.min(box.y, y - 12) }, x, y, p, meta, a.kind === "note" ? notes[i] : undefined));
      return;
    }
    if (a.kind === "event" && a.from !== undefined) {
      const c = catPx(a.from);
      over.push({ k: "path", key: `${k}:l`, d: H ? `M${r2(p.x)} ${r2(c)}L${r2(p.x + p.w)} ${r2(c)}` : `M${r2(c)} ${r2(p.y)}L${r2(c)} ${r2(p.y + p.h)}`, role, dashed: true, width: "line", cls: "xy-ann" });
      const cw = Math.min(p.w - 8, ctx.measure(said, "chip") * 1.15 + 24);
      to[i] = { lines: [H ? [[p.x, c], [p.x + p.w, c]] : [[c, p.y], [c, p.y + p.h]]] };
      if (H) {
        const cx = p.x + p.w - cw - 4, cy = c - 20 < p.y ? c + 3 : c - 20;
        chipAt(cx, cy, said, "xy-ann-chip", cw); mk({ x: cx, y: cy, w: cw, h: 18 });
      } else {
        over.push({ k: "box", key: `${k}:m`, shape: "diamond", rect: { x: c - 5, y: p.y + p.h - 12, w: 10, h: 10 }, role, tone: null, cls: "xy-ann-mark" });
        if (pack.has(i)) chipAt(tagLeft(c, cw, p), p.y - (f.annH ?? 0) + pack.get(i)! * ANN_ROW + 1, said, "xy-ann-chip", cw);
        else {
        const right = c + 6 + cw <= p.x + p.w, cx = right ? c + 6 : c - 6 - cw;
        chipAt(cx, tagTop(), said, "xy-ann-chip", cw);
        } mk({ x: c - 12, y: p.y + p.h - 24, w: 24, h: 24 });
      }
    } else if (a.kind === "range" && a.from !== undefined && a.to !== undefined) {
      const c0 = Math.max(H ? p.y : p.x, catPx(a.from) - half), c1 = Math.min(H ? p.y + p.h : p.x + p.w, catPx(a.to) + half), len = Math.max(2, c1 - c0);
      under.push({ k: "rect", key: `${k}:r`, rect: H ? { x: r2(p.x), y: r2(c0), w: r2(p.w), h: r2(len) } : { x: r2(c0), y: r2(p.y), w: r2(len), h: r2(p.h) }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      over.push({ k: "path", key: `${k}:l`, d: H ? `M${r2(p.x)} ${r2(c0)}L${r2(p.x + p.w)} ${r2(c0)}M${r2(p.x)} ${r2(c1)}L${r2(p.x + p.w)} ${r2(c1)}` : `M${r2(c0)} ${r2(p.y)}L${r2(c0)} ${r2(p.y + p.h)}M${r2(c1)} ${r2(p.y)}L${r2(c1)} ${r2(p.y + p.h)}`, role, dashed: true, width: "thin", cls: "xy-ann" });
      const cw = Math.min(p.w - 8, ctx.measure(said, "chip") * 1.15 + 24);
      to[i] = { box: H ? { x: p.x, y: c0, w: p.w, h: len } : { x: c0, y: p.y, w: len, h: p.h } };
      if (H) { const cx = p.x + p.w - cw - 4, cy = c0 + 3; chipAt(cx, cy, said, "xy-ann-chip", cw); mk({ x: cx, y: cy, w: cw, h: 18 }); }
      else { const cx = Math.max(p.x + 2, Math.min(p.x + p.w - cw - 2, c0 + 4)); chipAt(cx, tagTop(), said, "xy-ann-chip", cw); mk({ x: c0, y: p.y + p.h - 24, w: Math.max(24, len), h: 24 }); }
    } else if (a.kind === "threshold" && a.y !== undefined) {
      // a horizontal chart's value runs left to right: a threshold is a vertical line (or band) there
      const v1 = valPx(a.axis, a.y), v2 = a.y2 !== undefined ? valPx(a.axis, a.y2) : v1;
      const c0 = a.goal && a.from !== undefined ? Math.max(H ? p.y : p.x, catPx(a.from) - half) : H ? p.y : p.x, c1 = a.goal && a.to !== undefined ? Math.min(H ? p.y + p.h : p.x + p.w, catPx(a.to) + half) : H ? p.y + p.h : p.x + p.w;
      const lo = Math.min(v1, v2), hi = Math.max(v1, v2), at = (v: number, d0 = c0, d1 = c1) => (H ? `M${r2(v)} ${r2(d0)}L${r2(v)} ${r2(d1)}` : `M${r2(d0)} ${r2(v)}L${r2(d1)} ${r2(v)}`);
      const box = (v0: number, v1b: number): Rect => (H ? { x: r2(v0), y: r2(c0), w: r2(v1b - v0), h: r2(c1 - c0) } : { x: r2(c0), y: r2(v0), w: r2(c1 - c0), h: r2(v1b - v0) });
      if (a.y2 !== undefined) under.push({ k: "rect", key: `${k}:r`, rect: box(lo, hi), fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      else if (a.fill === "above") under.push({ k: "rect", key: `${k}:r`, rect: H ? box(v1, p.x + p.w) : box(p.y, v1), fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      else if (a.fill === "below") under.push({ k: "rect", key: `${k}:r`, rect: H ? box(p.x, v1) : box(v1, p.y + p.h), fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      over.push({ k: "path", key: `${k}:l`, d: at(v1) + (a.y2 !== undefined ? at(v2) : ""), role, dashed: true, width: "line", cls: "xy-ann" });
      const w = Math.min(p.w - 8, ctx.measure(said, "chip") * 1.15 + 24);
      const seg = (v: number): [number, number][] => (H ? [[v, c0], [v, c1]] : [[c0, v], [c1, v]]);
      to[i] = a.y2 !== undefined ? { lines: [seg(v1), seg(v2)], box: box(lo, hi) } : { lines: [seg(v1)] };
      const cx = H ? Math.max(p.x, Math.min(p.x + p.w - w - 4, hi + 4)) : Math.max(p.x, Math.min(p.x + p.w - w - 4, c1 - w - 4)), cy = H ? p.y + 3 + (topRow++ % 3) * ANN_ROW : lo - 20 < p.y ? hi + 3 : lo - 20;
      chipAt(cx, cy, said, "xy-ann-chip", w); mk({ x: cx, y: cy, w, h: 18 });
    }
  });
  return { under, over, marks, to };
}

// ------------------------------------------------------------------ polar, partition, calendar
/** where a named thing is: a point (a slice's middle, a node's centre, a day's cell), its radius, or the rect an outline goes round */
export interface Anchor { x: number; y: number; r?: number; rect?: Rect }
const ringPath = (cx: number, cy: number, r: number, dir: 0 | 1): string => `M${r2(cx - r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 ${dir} ${r2(cx + r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 ${dir} ${r2(cx - r)} ${r2(cy)}Z`;

/** The annotations of any frame. Cartesian: `cartesianAnnotations` draws the xy model's; here a cartesian frame takes only what `anns`
 *  holds (points, labels and notes by `x` and `at`). Polar: a ring (`line`, `y`) or ring band (`y: [a, b]`) at values of the radius, and
 *  points, labels and notes `on:` a name. Partition and calendar: `on:` a name (stage, node, day), a calendar band is an outline round
 *  `anchors["<from>|<to>"].rect`. `anchors` is what the preset knows: where each name is. A name with no anchor is left out (the list has it). */
export function drawAnnotations(frame: AnyFrame, anns: Annotation[], ctx: CoreCtx, anchors: Record<string, Anchor> = {}, on = true, avoid0: Rect[] = []): AnnOut {
  let avoid = avoid0;
  if (!on || !anns.length) return EMPTY;
  if (pinsOn(ctx)) return framePins(frame, anns, ctx, anchors, avoid0); // p21j: a narrow chart: marks and numbered pins, the words in the key
  const under: Prim[] = [], over: Prim[] = [], marks: Mark[] = [], to: Record<number, Target> = {};
  const room = frame.plot;
  let note = 0;
  // a ring as a polyline (48 points): what a ring's tag points at
  const circle = (cx: number, cy: number, r: number): [number, number][] => Array.from({ length: 49 }, (_, q) => [cx + r * Math.sin((q * Math.PI) / 24), cy - r * Math.cos((q * Math.PI) / 24)] as [number, number]);
  anns.forEach((a, i) => {
    const k = `ann:${i}`, role = roleOf(a.tone), lk: Look = { k, role, toned: !!a.tone, ci: i }, meta = a.when ?? "";
    const num = a.kind === "note" ? ++note : 0;
    if (frame.coord === "polar" && (a.kind === "line" || a.kind === "band") && a.y !== undefined) {
      const pf = frame as PolarFrame, ys = Array.isArray(a.y) ? a.y : [a.y];
      const r = pf.radius(ys[0]), r2v = ys.length > 1 ? pf.radius(ys[1]) : r;
      if (ys.length > 1) under.push({ k: "path", key: `${k}:r`, d: ringPath(pf.cx, pf.cy, Math.max(r, r2v), 1) + ringPath(pf.cx, pf.cy, Math.min(r, r2v), 0), role, fill: "soft", width: "thin", cls: "xy-ann-fill ca-ring-band" });
      over.push({ k: "path", key: `${k}:l`, d: ringPath(pf.cx, pf.cy, r, 1) + (ys.length > 1 ? ringPath(pf.cx, pf.cy, r2v, 1) : ""), role, dashed: true, width: "line", cls: "xy-ann ca-ring" });
      // pass 20 ANNOT: the ring's words say its value ("Good enough · 4", a band "40–60")
      const said = tagText(a.label, ys.length > 1 ? `${tickText(Math.min(ys[0], ys[1]))}–${tickText(Math.max(ys[0], ys[1]))}` : tickText(ys[0]), 24);
      to[i] = { lines: [circle(pf.cx, pf.cy, r), ...(ys.length > 1 ? [circle(pf.cx, pf.cy, r2v)] : [])] };
      const w = Math.min(room.w - 8, ctx.measure(said, "chip") * 1.15 + 24), top = Math.min(pf.cy - Math.max(r, r2v), pf.cy);
      // pfix: the ring's words keep off the scale's numbers (they sit on the 12 o'clock spoke) and other words: above the ring in the middle, else
      // above it left of the spoke, right of it, then under the ring; the first spot that touches no word
      const inX = (x: number): number => Math.max(room.x + 2, Math.min(room.x + room.w - w - 2, x)), below = pf.cy + Math.max(r, r2v) + 4;
      const spots: [number, number][] = [[pf.cx - w / 2, top - 22], [pf.cx - w - 6, top - 22], [pf.cx + 8, top - 22], [pf.cx - w / 2, below], [pf.cx - w - 6, below]].map(([x, y]) => [inX(x), Math.max(room.y, Math.min(room.y + room.h - 18, y))] as [number, number]);
      const free = (x: number, y: number): boolean => !avoid.some((o) => x < o.x + o.w + 2 && x + w > o.x - 2 && y < o.y + o.h + 2 && y + 18 > o.y - 2);
      const [cx, cy] = spots.find(([x, y]) => free(x, y)) ?? spots[0];
      avoid = [...avoid, { x: cx, y: cy, w, h: 18 }];
      over.push({ k: "chip", key: `${k}:c`, x: r2(cx + w / 2), y: r2(cy + 14), words: said, role, cls: "xy-ann-chip" });
      marks.push({ key: k, kind: "ann", rect: { x: cx, y: cy, w, h: 18 }, title: a.label, meta, text: a.text || undefined });
      return;
    }
    if (a.kind === "band" && a.on !== undefined && anchors[a.on]?.rect) {
      const r = anchors[a.on].rect!;
      over.push({ k: "rect", key: `${k}:o`, rect: { x: r2(r.x - 2), y: r2(r.y - 2), w: r2(r.w + 4), h: r2(r.h + 4) }, fill: "none", role, edge: "role", r: 4, cls: "ca-outline" + (lk.toned ? "" : " ca-un") });
      const said = tagText(a.label, a.on.split("|").join("–"), 28);
      to[i] = { box: r };
      const w = Math.min(room.w - 8, ctx.measure(said, "chip") * 1.15 + 24), cx = Math.max(room.x + 2, Math.min(room.x + room.w - w - 2, r.x)), cy = Math.max(room.y, r.y - 24);
      over.push({ k: "chip", key: `${k}:c`, x: r2(cx + w / 2), y: r2(cy + 14), words: said, role, cls: "xy-ann-chip" });
      marks.push({ key: k, kind: "ann", rect: { x: r.x, y: r.y, w: Math.max(24, r.w), h: Math.max(24, r.h) }, title: a.label, meta, text: a.text || undefined });
      return;
    }
    if ((a.kind === "point" || a.kind === "label" || a.kind === "note") && a.on !== undefined) {
      let at = anchors[a.on];
      if (!at) return;
      let box: Rect;
      // pass 20 ANNOT: a point's and a label's words name the thing they are on ("Quick · Ask"); a pin points at its day cell, node or place
      if (a.kind === "point") { box = pointPrims(k, at.x, at.y, tagText(a.label, a.on, 24), lk, room, ctx, over, avoid); avoid = [...avoid, box]; to[i] = { pt: { x: at.x, y: at.y, r: 6 } }; }
      else if (a.kind === "label") box = labelPrims(k, at.x, at.y, tagText(a.label, a.on, 28), lk, room, ctx, over);
      else { const home = at; to[i] = home.rect ? (frame.coord === "calendar" ? { cell: home.rect } : { box: home.rect }) : { pt: { x: home.x, y: home.y, r: 0 } }; const sp = pinSpot(at.x, at.y, at.rect, avoid, room); at = { ...at, x: sp.x, y: sp.y }; pinPrims(k, at.x, at.y, num, lk, over); box = { x: at.x - 10, y: at.y - 10, w: 20, h: 20 }; }
      const hit = a.kind === "note" ? box : { x: Math.min(box.x, at.x - 12), y: Math.min(box.y, at.y - 12), w: Math.max(box.x + box.w, at.x + 12) - Math.min(box.x, at.x - 12), h: Math.max(box.y + box.h, at.y + 12) - Math.min(box.y, at.y - 12) };
      marks.push(markOf(a, k, hit, at.x, at.y, room, meta, a.kind === "note" ? num : undefined));
    }
  });
  return { under, over, marks, to };
}

// ------------------------------------------------------------------ pfix: tags on their lines, in as few rows as fit
/** the width the drawer gives an event or range tag (its chip) */
export const tagW = (label: string, ctx: { measure: (s: string, f: any) => number }, plotW: number): number => Math.min(plotW - 8, ctx.measure(label, "chip") * 1.15 + 24);
/** where a tag starts when it sits on its line at `c`: the line runs through it 20 px from its start (0.10.0's histogram marks), kept inside the plot */
export const tagLeft = (c: number, w: number, p: Rect): number => Math.max(p.x, Math.min(p.x + p.w - w, c - 20));
/** the row of each tag (in order): the first row where it touches no tag already there (4 px apart), at most `max` rows (the last takes the rest) */
export function packTags(boxes: { x: number; w: number }[], max = 3): number[] {
  const rows: { x: number; w: number }[][] = [];
  return boxes.map((b) => {
    let r = rows.findIndex((row) => row.every((o) => b.x >= o.x + o.w + 4 || b.x + b.w + 4 <= o.x));
    if (r < 0) r = Math.min(rows.length, max - 1);
    (rows[r] ??= []).push(b);
    return r;
  });
}

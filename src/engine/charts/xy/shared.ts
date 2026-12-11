// What every xy kind returns, and the parts they share: the key, the marks (one popover each), and annotations.
import type { Prim, Rect } from "../../types";
import { fullText, keyOf, clip } from "../axis";
import type { Ctx, Frame, KeyItem } from "./frame";
import { ANN_ROW, FIXED_FROM, LEGEND_MAX, keyLayout, keyNo, LINE_PX, r2 } from "./frame";
import type { Ann, XyModel } from "./model";
import { fmtTime } from "../../../core/chart-time";

/** A mark the page can put one popover on: a bar, a point, a candle, a cell, an annotation, a key item. */
export interface Mark { key: string; kind: "bar" | "point" | "candle" | "cell" | "ann" | "key"; rect: Rect; title: string; meta?: string; text?: string; series?: number }
export interface Built { prims: Prim[]; marks: Mark[] }

export const GLYPH_W = 22;

/** the key above the plot: a glyph and the series' name; a hidden series is struck (cls xy-off) */
export function keyPrims(items: KeyItem[], rect: Rect): { prims: Prim[]; marks: Mark[] } {
  const prims: Prim[] = [], marks: Mark[] = [];
  for (const it of items) {
    const x = rect.x + it.rect.x, y = rect.y + it.rect.y, cy = y + LINE_PX / 2 + 1, off = it.hidden ? " xy-off" : "";
    const k = it.shape === "more" ? "key:more" : `key:${keyNo(it.i)}`;
    if (it.shape === "bar") prims.push({ k: "rect", key: `${k}:g`, rect: { x, y: cy - 5, w: 12, h: 10 }, fill: "role", role: it.role, edge: "none", r: 3, cls: `xy-key${off}` });
    else if (it.shape === "up") prims.push({ k: "rect", key: `${k}:g`, rect: { x, y: cy - 5, w: 12, h: 10 }, fill: "soft", role: "good", edge: "role", r: 2, cls: `xy-key xy-up${off}` });
    else if (it.shape === "down") prims.push({ k: "rect", key: `${k}:g`, rect: { x, y: cy - 5, w: 12, h: 10 }, fill: "role", role: "bad", edge: "role", r: 2, cls: `xy-key xy-down${off}` });
    // charts2: an area's swatch is its faint fill with its line round it, as the area is drawn (format/16: a mint fill beside a dark green line swatch)
    else if (it.shape === "area") prims.push({ k: "rect", key: `${k}:g`, rect: { x, y: cy - 5, w: 12, h: 10 }, fill: "soft", role: it.role, edge: "role", r: 2, cls: `xy-key xy-key-area${off}` });
    // charts2: a bubble chart's size key: a small and a large circle, the label names the smallest and largest size (format/26 had no key)
    else if (it.shape === "more") { /* words only: "+N more" */ }
    else if (it.shape === "size") { prims.push({ k: "dot", key: `${k}:g`, x: x + 3, y: cy + 2, r: 2.5, role: "muted", cls: `xy-key xy-bubble${off}` }); prims.push({ k: "dot", key: `${k}:m`, x: x + 11, y: cy, r: 5, role: "muted", cls: `xy-key xy-bubble${off}` }); }
    else if (it.shape === "line") {
      prims.push({ k: "path", key: `${k}:g`, d: `M${r2(x)} ${r2(cy)}L${r2(x + 16)} ${r2(cy)}`, role: it.role, dashed: it.line === "dashed", width: "line", cls: `xy-key ${it.line === "dotted" ? "xy-dotted" : ""}${off}` });
      if (it.marker && it.marker !== "none") prims.push({ k: "dot", key: `${k}:m`, x: x + 8, y: cy, r: 3, role: it.role, cls: `xy-key${off}` });
    } else prims.push({ k: "dot", key: `${k}:g`, x: x + 6, y: cy, r: 4.5, role: it.role, cls: `xy-key${off}` });
    prims.push({ k: "text", key: `${k}:t`, x: x + (it.shape === "more" ? 4 : GLYPH_W), y: cy + 4, lines: [it.label], font: "sub", anchor: "start", ink: "muted", cls: `xy-keytext${off}` });
    if (it.shape !== "more") marks.push({ key: k, kind: "key", rect: { x, y, w: it.rect.w, h: it.rect.h }, title: it.label, series: it.i });
  }
  return { prims, marks };
}

export interface KeyBuild { items: KeyItem[]; h: number }
/** the fixed key items a kind adds after its series: a candlestick's up and down, a bubble chart's size range (over the whole story) */
export function keyExtras(m: XyModel, ctx: Ctx): { label: string; shape: KeyItem["shape"]; role: string }[] {
  if (m.kind === "candlestick") return [{ label: m.words.up, shape: "up", role: "good" }, { label: m.words.down, shape: "down", role: "bad" }];
  if (m.kind !== "bubble") return [];
  // charts2: a bubble chart's key says what a bubble's size means: the smallest and the largest size (over every state, so it never moves)
  const story = ctx.max?.length ? m.sers.flatMap((s) => { const v = ctx.max![s.i] ?? [], r: (number | undefined)[] = []; for (let j = 0; j + 3 <= v.length; j += 3) r.push(v[j + 2]); return r; }) : [];
  const sizes = [...m.sers.flatMap((s) => (s.pts ?? []).map((p) => p.r)), ...story].filter((v): v is number => Number.isFinite(v));
  const plainNum = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return sizes.length ? [{ label: `${m.words.size}: ${plainNum(Math.min(...sizes))} to ${plainNum(Math.max(...sizes))}`, shape: "size", role: "muted" }] : [];
}
export function buildKey(m: XyModel, rect: Rect, ctx: Ctx, extra: { label: string; shape: KeyItem["shape"]; role: string }[] = keyExtras(m, ctx), skip?: ReadonlySet<number>): KeyBuild {
  const every = m.sers.filter((s) => !(s.kind === "candles")).map((s) => ({
    i: s.i, label: s.name, role: s.role, shape: (s.kind === "line" ? "line" : s.kind === "scatter" || s.kind === "bubble" ? "point" : s.kind === "area" ? "area" : "bar") as KeyItem["shape"],
    line: s.line, marker: s.marker, hidden: s.hidden,
  }));
  // a layer a step turned off has no button (its series are `skip`); whether there is a key at all, and its room, are those of the whole chart, so the plot does not move
  const base = skip?.size ? every.filter((s) => !skip.has(s.i)) : every;
  const show = every.length > 1 || extra.length > 0 || every.some((s) => s.marker || s.line !== "solid");
  const fixed = extra.map((e, j) => ({ i: FIXED_FROM + j, label: e.label, role: e.role, shape: e.shape, line: "solid", marker: "", hidden: false }));
  // at most LEGEND_MAX series are listed; the rest are the word "+N more"
  const listing = (xs: typeof every): Omit<KeyItem, "rect">[] => [...(show ? xs.slice(0, LEGEND_MAX) : []), ...(show && xs.length > LEGEND_MAX ? [{ i: FIXED_FROM + 999, label: `+${xs.length - LEGEND_MAX} more`, role: "muted", shape: "more" as const, line: "solid", marker: "", hidden: false }] : []), ...fixed];
  const items = listing(base);
  let k = keyLayout(items, rect.w, ctx);
  if (base !== every) k = { items: k.items, h: Math.max(k.h, keyLayout(listing(every), rect.w, ctx).h) };
  if (m.keyReserve.length < 2) return k;
  const room = keyLayout(m.keyReserve.map((label, i) => ({ i, label, role: "c1", shape: "bar" as const, line: "solid", marker: "", hidden: false })), rect.w, ctx).h;
  return { items: k.items, h: Math.max(k.h, room) };
}

/** `when` words for an annotation, in the chart's zone */
export function whenText(a: Ann, m: XyModel): string {
  if (a.when) return a.when;
  const f = (v: number | undefined) => (v === undefined ? "" : m.xt ? fmtTime(v, "yyyy-MM-dd HH:mm", m.tz) : m.x[Math.round(v)] ?? String(v));
  if (a.kind === "range") return `${f(a.from)} to ${f(a.to)}`;
  if (a.kind === "event") return f(a.from);
  return a.y2 !== undefined ? `${a.y} to ${a.y2}` : String(a.y);
}

/** Goal lines, bands, events and ranges: faint fills under the data, dashed edges over it, a chip for each goal's name.
 *  Returns the two layers so a kind can put the data between them. */
export function annotations(m: XyModel, f: Frame, ctx: Ctx): { under: Prim[]; over: Prim[]; marks: Mark[] } {
  const under: Prim[] = [], over: Prim[] = [], marks: Mark[] = [];
  const p = f.plot, horizontal = f.horizontal;
  // B25: a number x (scatter, bubble: annotations draw there through the core) puts an x line or band at its value, as the points sit
  const xOf = (v: number): number => (f.time ? f.time(v) : f.xs ? f.px(v) : p.x + ((v + 0.5) * p.w) / Math.max(1, f.n));
  const half = f.time || f.xs ? 0 : p.w / Math.max(1, f.n) / 2;
  // charts2: the tag rows sit in the frame's band above the plot (row r of the event and range tags), else at the plot's top as before
  let tagRow = 0;
  const tagTop = (): number => { const r = tagRow++ % 3; return f.annH ? p.y - f.annH + r * 22 + 1 : p.y + 4 + r * 22; };
  m.anns.forEach((a, i) => {
    const k = `ann:${i}`, role = a.tone === "acc" ? "accent" : a.tone;
    // eng-stagebars: a hit area never reaches past the plot's right edge (an event at the edge made the page scroll sideways at 390)
    const mk = (r0: Rect) => { const rect = { ...r0, x: Math.max(0, Math.min(r0.x, p.x + p.w - r0.w)) }; marks.push({ key: k, kind: "ann", rect, title: a.label, meta: whenText(a, m) + (f.time ? ` (${m.tz})` : ""), text: a.text }); };
    if (a.kind === "event" && a.from !== undefined) {
      const x = r2(xOf(a.from));
      over.push({ k: "path", key: `${k}:l`, d: `M${x} ${r2(p.y)}L${x} ${r2(p.y + p.h)}`, role, dashed: true, width: "line", cls: "xy-ann" });
      over.push({ k: "box", key: `${k}:m`, shape: "diamond", rect: { x: x - 5, y: p.y + p.h - 12, w: 10, h: 10 }, role, tone: null, cls: "xy-ann-mark" });
      const cw = Math.min(p.w - 8, ctx.measure(clip(a.label, 24), "chip") * 1.15 + 24), right = x + 6 + cw <= p.x + p.w, cx = right ? x + 6 : x - 6 - cw, cy = tagTop();
      over.push({ k: "chip", key: `${k}:c`, x: r2(cx + cw / 2), y: r2(cy + 14), words: clip(a.label, 24), role, cls: "xy-ann-chip" });
      mk({ x: x - 12, y: p.y + p.h - 24, w: 24, h: 24 });
    } else if (a.kind === "range" && a.from !== undefined && a.to !== undefined) {
      const x0 = Math.max(p.x, xOf(a.from) - half), x1 = Math.min(p.x + p.w, xOf(a.to) + half);
      under.push({ k: "rect", key: `${k}:r`, rect: { x: r2(x0), y: p.y, w: r2(Math.max(2, x1 - x0)), h: p.h }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      over.push({ k: "path", key: `${k}:l`, d: `M${r2(x0)} ${r2(p.y)}L${r2(x0)} ${r2(p.y + p.h)}M${r2(x1)} ${r2(p.y)}L${r2(x1)} ${r2(p.y + p.h)}`, role, dashed: true, width: "thin", cls: "xy-ann" });
      over.push({ k: "box", key: `${k}:m`, shape: "box", rect: { x: r2(x0), y: p.y + p.h - 5, w: r2(Math.max(2, x1 - x0)), h: 5 }, role, tone: null, cls: "xy-ann-mark" });
      const cw = Math.min(p.w - 8, ctx.measure(clip(a.label, 24), "chip") * 1.15 + 24), cx = Math.max(p.x + 2, Math.min(p.x + p.w - cw - 2, x0 + 4)), cy = tagTop();
      over.push({ k: "chip", key: `${k}:c`, x: r2(cx + cw / 2), y: r2(cy + 14), words: clip(a.label, 24), role, cls: "xy-ann-chip" });
      mk({ x: x0, y: p.y + p.h - 24, w: Math.max(24, x1 - x0), h: 24 });
    } else if (a.kind === "threshold" && a.y !== undefined) {
      const ax = a.axis === "y2" && f.scale.y2 ? "y2" : "y";
      const y1 = f.val(ax, a.y), y2 = a.y2 !== undefined ? f.val(ax, a.y2) : y1;
      const x0 = a.goal && a.from !== undefined ? Math.max(p.x, xOf(a.from) - half) : p.x, x1 = a.goal && a.to !== undefined ? Math.min(p.x + p.w, xOf(a.to) + half) : p.x + p.w;
      if (horizontal) return;
      if (a.y2 !== undefined) under.push({ k: "rect", key: `${k}:r`, rect: { x: r2(x0), y: r2(Math.min(y1, y2)), w: r2(x1 - x0), h: r2(Math.abs(y2 - y1)) }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      else if (a.fill === "above") under.push({ k: "rect", key: `${k}:r`, rect: { x: r2(x0), y: p.y, w: r2(x1 - x0), h: r2(Math.max(0, y1 - p.y)) }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      else if (a.fill === "below") under.push({ k: "rect", key: `${k}:r`, rect: { x: r2(x0), y: r2(y1), w: r2(x1 - x0), h: r2(Math.max(0, p.y + p.h - y1)) }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      over.push({ k: "path", key: `${k}:l`, d: `M${r2(x0)} ${r2(y1)}L${r2(x1)} ${r2(y1)}${a.y2 !== undefined ? `M${r2(x0)} ${r2(y2)}L${r2(x1)} ${r2(y2)}` : ""}`, role, dashed: true, width: "line", cls: "xy-ann" });
      const top = Math.min(y1, y2), w = Math.min(p.w - 8, ctx.measure(clip(a.label, 28), "chip") * 1.15 + 24);
      const cx = Math.max(p.x, Math.min(p.x + p.w - w - 4, x1 - w - 4)), cy = top - 20 < p.y ? Math.max(y1, y2) + 3 : top - 20;
      over.push({ k: "chip", key: `${k}:c`, x: r2(cx + w / 2), y: r2(cy + 14), words: clip(a.label, 28), role, cls: "xy-ann-chip" });
      mk({ x: cx, y: cy, w, h: 18 });
    }
  });
  return { under, over, marks };
}

/** pass 19 TAGS (after B1, router lane): an annotation's tag never sits on the chart's data. A goal's, an event's, a range's or a ring's
 *  tag (a chip on its own line), a point's tag, a label's words and a note's pin are each checked after the data is drawn against every
 *  drawn thing: bars, candles, cells, points, markers, value words, series lines and outlines, filled shapes, another annotation's line,
 *  marks and tags (and on a radar its grid rings). One that touches any tries a fixed list of spots in a fixed order (along its own line, or
 *  round its point), at most a few hundred, each checked against bounds first. With none free it goes to the row of tags above the plot
 *  (`row`; the caller opens one when there is none: buildCartesian grows the chart), else to a coarse grid over the room (`grid`); a tag
 *  with no free spot at all stays and is reported (`placeTags` returns it), never moved onto data. */
type Pt = [number, number];
/** a drawn line: one subpath's points and their bounds; `fill`: a filled shape (its inside counts too) */
export interface Line { pts: Pt[]; box: Rect; fill?: boolean }
export interface Obstacles { lines: Line[]; boxes: Rect[]; cells: Rect[] }
/** a path's subpaths as polylines (curves and arcs as points) */
export const polysOf = (d: string): Pt[][] => {
  const t = d.match(/[MLHVCQAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [], all: Pt[][] = []; let out: Pt[] = [], i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0;
  const push = (px: number, py: number) => { out.push([px, py]); x = px; y = py; };
  while (i < t.length) {
    if (/^[A-Za-z]$/.test(t[i])) { cmd = t[i++].toUpperCase(); if (cmd === "Z") { if (out.length) push(sx, sy); continue; } }
    if (cmd === "M") { if (out.length) all.push(out); out = []; push(Number(t[i++]), Number(t[i++])); sx = x; sy = y; cmd = "L"; }
    else if (cmd === "L") push(Number(t[i++]), Number(t[i++]));
    else if (cmd === "H") push(Number(t[i++]), y); else if (cmd === "V") push(x, Number(t[i++]));
    else if (cmd === "C") { const [x1, y1, x2, y2, x3, y3] = t.slice(i, i + 6).map(Number), x0 = x, y0 = y; i += 6; for (let s = 1; s <= 16; s++) { const u = s / 16, v = 1 - u; push(v * v * v * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3, v * v * v * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3); } }
    else if (cmd === "A") { const [rr, , , , sw, x3, y3] = t.slice(i, i + 7).map(Number), x0 = x, y0 = y; i += 7; const cx = (x0 + x3) / 2, cy = (y0 + y3) / 2, half = Math.hypot(x3 - x0, y3 - y0) / 2;
      // a half circle (a ring's arc) as 16 points round its centre; any other arc as its chord
      if (Math.abs(half - rr) < 1) { const a0 = Math.atan2(y0 - cy, x0 - cx), dir = sw ? 1 : -1; for (let q = 1; q <= 16; q++) { const u = a0 + (dir * Math.PI * q) / 16; push(cx + rr * Math.cos(u), cy + rr * Math.sin(u)); } } else push(x3, y3); }
    else if (cmd === "Q") { const [x1, y1, x2, y2] = t.slice(i, i + 4).map(Number), x0 = x, y0 = y; i += 4; for (let s = 1; s <= 12; s++) { const u = s / 12, v = 1 - u; push(v * v * x0 + 2 * v * u * x1 + u * u * x2, v * v * y0 + 2 * v * u * y1 + u * u * y2); } }
    else i++;
  }
  if (out.length) all.push(out);
  return all;
};
/** does a polyline come within m px of r */
export const nearRect = (pts: Pt[], r: Rect, m: number): boolean => {
  const x0 = r.x - m, y0 = r.y - m, x1 = r.x + r.w + m, y1 = r.y + r.h + m;
  for (let j = 1; j < pts.length; j++) {
    const [ax, ay] = pts[j - 1], [bx, by] = pts[j], dx = bx - ax, dy = by - ay; let u0 = 0, u1 = 1, ok = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]] as [number, number][]) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const s = q / p; if (p < 0) { if (s > u1) { ok = false; break; } if (s > u0) u0 = s; } else { if (s < u0) { ok = false; break; } if (s < u1) u1 = s; }
    }
    if (ok && u1 >= u0) return true;
  }
  return pts.length === 1 && pts[0][0] >= x0 && pts[0][0] <= x1 && pts[0][1] >= y0 && pts[0][1] <= y1;
};
const boundsOf = (pts: Pt[]): Rect => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
const meet = (a: Rect, b: Rect, g = 2): boolean => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
const inPoly = (x: number, y: number, pts: Pt[]): boolean => { let c = false; for (let j = 0, k = pts.length - 1; j < pts.length; k = j++) { const [xa, ya] = pts[j], [xb, yb] = pts[k]; if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) c = !c; } return c; };
/** does a drawn line (or filled shape) touch r, m px round it; its bounds first */
export const lineHits = (l: Line, r: Rect, m: number): boolean => meet(l.box, r, m) && (nearRect(l.pts, r, m) || (!!l.fill && inPoly(r.x + r.w / 2, r.y + r.h / 2, l.pts)));
/** the box a small drawn thing takes (a chip, a dot, a mark, words, a bar); null for a path */
export function primBox(q: Prim, ctx: { measure: Ctx["measure"] }): Rect | null {
  if (q.k === "chip") { const w = ctx.measure(q.words, "chip") * 1.15 + 24; return { x: q.x - w / 2, y: q.y - 14, w, h: 18 }; }
  if (q.k === "dot") return { x: q.x - q.r, y: q.y - q.r, w: 2 * q.r, h: 2 * q.r };
  if (q.k === "rect" || q.k === "box") return q.rect;
  if (q.k === "text") { const w = Math.max(...q.lines.map((l) => ctx.measure(l, q.font))), x = q.anchor === "end" ? q.x - w : q.anchor === "middle" ? q.x - w / 2 : q.x; return { x, y: q.y - 11, w, h: 14 * q.lines.length }; }
  return null;
}
/** drawn things as obstacles: every path a line (a filled one, `fill: role`, with its inside), every rect, box, dot, chip and words a box;
 *  a heatmap's cells (keys h:) are also `cells` (a note's pin may sit inside the cell it marks) */
export function dataObstacles(prims: Prim[], ctx: { measure: Ctx["measure"] }): Obstacles {
  const lines: Line[] = [], boxes: Rect[] = [], cells: Rect[] = [];
  for (const q of prims) {
    if (q.k === "path") { for (const pts of polysOf(q.d)) if (pts.length) lines.push({ pts, box: boundsOf(pts), fill: q.fill === "role" || q.fill === "soft" }); continue; } // a filled shape, soft too (a funnel's stage, a radar's area): its inside
    const b = primBox(q, ctx); if (!b) continue;
    boxes.push(b); if (q.k === "rect" && /(^|:)h:/.test(q.key)) cells.push(b);
  }
  return { lines, boxes, cells };
}

interface Spot { r: Rect; set: () => void }
/** Place every annotation tag in `an` off the data (see above). `room`: where a tag may sit (the plot and its row band); `row`: the row band
 *  above the plot (its top and row count); `grid`: try a coarse grid over the room before giving up; `only`: the annotations to place.
 *  Moves prims and marks in place; returns the annotations whose tag found no free spot (left where they were). */
export function placeTags(an: { over: Prim[]; marks: { key: string; rect: Rect }[] }, data: Obstacles, room: Rect, ctx: { measure: Ctx["measure"] },
  opt: { row?: { top: number; rows: number }; grid?: boolean; only?: (i: number) => boolean } = {}): number[] {
  const stuck: number[] = [];
  const ids = [...new Set(an.over.map((q) => /^ann:(\d+):/.exec(q.key)?.[1]).filter((v): v is string => !!v))].map(Number).sort((a, b) => a - b);
  const within = (r: Rect, b: Rect) => r.x >= b.x - 0.5 && r.y >= b.y - 0.5 && r.x + r.w <= b.x + b.w + 0.5 && r.y + r.h <= b.y + b.h + 0.5;
  const strip = opt.row ? { x: room.x, y: opt.row.top, w: room.w, h: opt.row.rows * ANN_ROW } : null, inRoom = (r: Rect) => within(r, room) || (!!strip && within(r, strip));
  for (const i of ids) {
    if (opt.only && !opt.only(i)) continue;
    const at = (s: string) => an.over.findIndex((q) => q.key === `ann:${i}:${s}`);
    const other = dataObstacles(an.over.filter((q) => q.key.startsWith("ann:") && !q.key.startsWith(`ann:${i}:`)), ctx);
    const mi = at("m"), dot = an.over[mi], ci = at("c"), chip = an.over[ci], ti = at("t"), text = an.over[ti], ni = at("n"), num = an.over[ni], li = at("l"), lead = an.over[li];
    const mk = an.marks.findIndex((q) => q.key === `ann:${i}`);
    let cur: Rect, home: Rect | undefined, own: Line[] = [], near: Spot[] = [], moveTo: (r: Rect) => void;
    const inside = (r: Rect, b: Rect) => r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h;
    let leadOf: ((r: Rect) => Pt[]) | null = null, leadAvoid: Rect[] = []; // a label's leader to words at r: it keeps off other annotations' tags too
    const clear = (r: Rect) => inRoom(r) && (!home || inside(r, home) || !meet(r, home, 0)) && !data.lines.some((l) => lineHits(l, r, 1)) && !data.boxes.some((b) => b !== home && meet(r, b))
      && !(leadOf && leadAvoid.some((b) => nearRect(leadOf!(r), b, 1))) && !other.lines.some((l) => lineHits(l, r, 1)) && !other.boxes.some((b) => meet(r, b)) && !own.some((l) => lineHits(l, r, 0));
    const ring = (x: number, y: number, w: number, h: number, ds: number[]): Rect[] => ds.flatMap((d) => [[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]].map(([dx, dy]) => { const k = dx && dy ? 0.75 : 1; return { x: x + dx * (d + w / 2) * k - w / 2, y: y + dy * (d + h / 2) * k - h / 2, w, h }; }));
    if (dot && dot.k === "dot" && /ca-pin/.test(dot.cls ?? "") && num && num.k === "text") {
      // a note's numbered pin: round its place, eight ways, a step further each round; inside the heatmap cell it marks it may sit on that cell
      const R = dot.r + 1; cur = { x: dot.x - R, y: dot.y - R, w: 2 * R, h: 2 * R };
      home = data.cells.find((b) => dot.x > b.x && dot.x < b.x + b.w && dot.y > b.y && dot.y < b.y + b.h && b.w >= 2 * R && b.h >= 2 * R);
      moveTo = (r) => { const nx = r.x + R, ny = r.y + R; an.over[mi] = { ...dot, x: r2(nx), y: r2(ny) }; an.over[ni] = { ...num, x: r2(nx), y: r2(ny + 4) }; if (mk >= 0) an.marks[mk] = { ...an.marks[mk], rect: { x: Math.max(0, nx - 12), y: Math.max(0, ny - 12), w: 24, h: 24 } }; };
      near = ring(dot.x, dot.y, 2 * R, 2 * R, [8, 16, 26, 38, 52]).map((r) => ({ r, set: () => moveTo(r) }));
    } else if (text && text.k === "text" && /ca-label/.test(text.cls ?? "") && dot && dot.k === "dot" && lead && lead.k === "path") {
      // a label's words: the four corners round its dot, a step further each round; the leader follows
      const w = ctx.measure(text.lines[0] ?? "", text.font) * 1.1, x = dot.x, y = dot.y;
      const boxAt = (right: boolean, tx: number, ty: number): Rect => ({ x: right ? tx - 2 : tx - w - 2, y: ty - 14, w: w + 4, h: 20 });
      const put = (right: boolean, tx: number, ty: number) => { const r = boxAt(right, tx, ty), up = ty < y; an.over[ti] = { ...text, x: r2(tx), y: r2(ty), anchor: right ? "start" : "end" }; an.over[li] = { ...lead, d: `M${r2(x)} ${r2(y)}L${r2(tx + (right ? -3 : 3))} ${r2(ty + (up ? 4 : -9))}` }; if (mk >= 0) { const x0 = Math.min(r.x, x - 12), y0 = Math.min(r.y, y - 12); an.marks[mk] = { ...an.marks[mk], rect: { x: Math.max(0, x0), y: Math.max(0, y0), w: Math.max(r.x + r.w, x + 12) - x0, h: Math.max(r.y + r.h, y + 12) - y0 } }; } };
      cur = boxAt(text.anchor === "start", text.x, text.y);
      // (not a dot it starts in: two labels on one point share their dot, each leader starts in the other's)
      leadAvoid = other.boxes.filter((b) => !(x >= b.x - 1 && x <= b.x + b.w + 1 && y >= b.y - 1 && y <= b.y + b.h + 1));
      leadOf = (r) => { const right = r.x + 2 >= x, up = r.y + 14 < y, tx = right ? r.x + 2 : r.x + r.w - 2, ty = r.y + 14; return [[x, y], [tx + (right ? -3 : 3), ty + (up ? 4 : -9)]]; };
      for (const d of [20, 32, 44, 56, 68]) for (const [right, up] of [[true, true], [false, true], [true, false], [false, false]] as [boolean, boolean][]) { const tx = right ? x + d : x - d, ty = up ? y - d : y + d + 4; near.push({ r: boxAt(right, tx, ty), set: () => put(right, tx, ty) }); }
      moveTo = (r) => { const right = r.x + 2 >= x; put(right, right ? r.x + 2 : r.x + r.w - 2, r.y + 14); };
    } else if (chip && chip.k === "chip") {
      const b = primBox(chip, ctx)!, w = Math.min(b.w, room.w - 4), h = 18; cur = { x: chip.x - w / 2, y: chip.y - 14, w, h };
      const inX = (x: number) => Math.max(room.x + 2, Math.min(room.x + room.w - w - 2, x));
      const point = dot && dot.k === "dot" ? dot : null, curMark = mk >= 0 ? an.marks[mk].rect : null;
      moveTo = (r) => {
        an.over[ci] = { ...chip, x: r2(r.x + w / 2), y: r2(r.y + 14) };
        if (mk < 0) return;
        if (point) { const x0 = Math.min(r.x, point.x - 12), y0 = Math.min(r.y, point.y - 12); an.marks[mk] = { ...an.marks[mk], rect: { x: Math.max(0, x0), y: Math.max(0, y0), w: Math.max(r.x + r.w, point.x + 12) - x0, h: Math.max(r.y + h, point.y + 12) - y0 } }; }
        else if (curMark && curMark.h === h) an.marks[mk] = { ...an.marks[mk], rect: { x: r.x, y: r.y, w, h } }; // a mark that was the tag's own box follows it
      };
      if (point) {
        // a point's tag: above, below, right, left of its ring, a step further each round
        for (const d of [0, 8, 16, 24, 36, 50]) near.push(...[{ x: inX(point.x - w / 2), y: point.y - 26 - d }, { x: inX(point.x - w / 2), y: point.y + 12 + d }, { x: inX(point.x + 12 + d), y: point.y - 9 }, { x: inX(point.x - 12 - d - w), y: point.y - 9 }].map((p) => ({ r: { ...p, w, h }, set: () => moveTo({ ...p, w, h }) })));
      } else if (lead && lead.k === "path") {
        // a tag on its own line (a goal, an event or range on a sideways chart, a radar's ring): along the line, above, below, right or
        // left of it, nearest its place first; it never crosses its own line
        own = polysOf(lead.d).filter((p) => p.length > 1).map((pts) => ({ pts, box: boundsOf(pts) }));
        const segs = own.flatMap((l) => l.pts.slice(1).map((p, j) => [l.pts[j], p] as [Pt, Pt])), len = segs.reduce((s, [a, c]) => s + Math.hypot(c[0] - a[0], c[1] - a[1]), 0);
        const samples: Pt[] = [];
        for (let n = 0; n <= 24 && len > 0; n++) { let t = (len * n) / 24; for (const [a, c] of segs) { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (t <= l + 1e-6) { const u = l ? t / l : 0; samples.push([a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u]); break; } t -= l; } }
        const cands = samples.flatMap(([sx, sy]) => [{ x: inX(sx - w / 2), y: sy - 20 }, { x: inX(sx - w / 2), y: sy + 3 }, { x: inX(sx + 4), y: sy - 9 }, { x: inX(sx - w - 4), y: sy - 9 }]);
        const dist = (p: { x: number; y: number }) => Math.abs(p.x - cur.x) + 3 * Math.abs(p.y - cur.y);
        near = cands.map((p, n) => [p, n] as const).sort((a, c) => dist(a[0]) - dist(c[0]) || a[1] - c[1]).map(([p]) => ({ r: { ...p, w, h }, set: () => moveTo({ ...p, w, h }) }));
      } else near = ring(chip.x, chip.y - 5, w, h, [8, 20, 34]).map((r) => ({ r, set: () => moveTo(r) }));
    } else continue;
    if (clear(cur)) continue;
    const hit = near.find((s) => clear(s.r));
    if (hit) { hit.set(); continue; }
    // the margin: the row band above the plot, from its right end leftwards (at most 40 spots a row)
    let far: Rect | null = null;
    if (opt.row?.rows) { const step = Math.max(8, room.w / 40); for (let r0 = 0; r0 < opt.row.rows && !far; r0++) for (let x = room.x + room.w - cur.w - 2; x >= room.x && !far; x -= step) { const r = { x, y: opt.row.top + r0 * ANN_ROW + 1, w: cur.w, h: cur.h }; if (clear(r)) far = r; } }
    // else a coarse grid over the room (at most 16 x 16 spots), nearest the tag's place first
    if (!far && opt.grid) {
      const gx = Math.max(8, room.w / 16), gy = Math.max(8, room.h / 16), cs: Rect[] = [];
      for (let y = room.y; y + cur.h <= room.y + room.h + 0.5; y += gy) for (let x = room.x; x + cur.w <= room.x + room.w + 0.5; x += gx) cs.push({ x, y, w: cur.w, h: cur.h });
      const d = (r: Rect) => Math.hypot(r.x - cur.x, r.y - cur.y);
      far = cs.map((r, n) => [r, n] as const).sort((a, c) => d(a[0]) - d(c[0]) || a[1] - c[1]).map(([r]) => r).find(clear) ?? null;
    }
    if (far) moveTo(far); else stuck.push(i);
  }
  return stuck;
}
/** pass 19 TAGS: an event line's foot mark (the diamond at the plot's base) never covers a bar, a point or a line: on data it moves just under
 *  the axis line (`base`), into the tick band, when no axis word is there; else it is left out (its line and its tag stay). Free: it stays. */
export function footMarksOff(over: Prim[], data: Obstacles, words: Rect[], base: number, ctx: { measure: Ctx["measure"] }): Prim[] {
  // one after another: a diamond already moved (or kept) is in the next one's way (two events at one x moved to one spot)
  const cur: (Prim | null)[] = [...over];
  cur.forEach((q, i) => {
    if (!q || q.k !== "box" || q.shape !== "diamond" || !/xy-ann-mark/.test(q.cls ?? "")) return;
    // (another annotation's line, marks and tags count too: an event next to a range's edge)
    const own = q.key.replace(/:m$/, ":"), other = dataObstacles(cur.filter((o): o is Prim => !!o && o.key.startsWith("ann:") && !o.key.startsWith(own)), ctx);
    const on = (r: Rect) => [data, other].some((d) => d.boxes.some((b) => meet(r, b, 0)) || d.lines.some((l) => lineHits(l, r, 0)));
    if (!on(q.rect)) return;
    const r = { ...q.rect, y: base + 2 };
    cur[i] = !on(r) && !words.some((b) => meet(r, b, 0)) ? { ...q, rect: r } : null;
  });
  return cur.filter((q): q is Prim => !!q);
}
/** the old xy drawers' entry (category, others): a goal's tag keeps off the data drawn, the row band above the plot as its margin */
export function tagsOffData<K extends { key: string; rect: Rect }>(m: XyModel, f: Frame, ctx: Ctx, an: { over: Prim[]; marks: K[] }, data: Prim[]): void {
  const p = f.plot, a = f.annH ?? 0;
  // (what the old drawers pass also holds the frame's grid, axis words and key: those are not data)
  const drawn = data.filter((q) => !q.key.startsWith("key:") && !/xy-(grid|axis|tick|cat|title|key)/.test(q.cls ?? "")), obs = dataObstacles(drawn, ctx);
  const words = data.filter((q) => q.k === "text" && /xy-(tick|cat)/.test(q.cls ?? "")).map((q) => primBox(q, ctx)!);
  an.over.splice(0, an.over.length, ...footMarksOff(an.over, obs, words, p.y + p.h, ctx));
  placeTags(an, obs, { x: p.x, y: p.y - a, w: p.w, h: p.h + a }, ctx, { only: (i) => m.anns[i]?.kind === "threshold", row: a ? { top: p.y - a, rows: Math.round(a / ANN_ROW) } : undefined, grid: true });
}

/** a value as a popover shows it */
export const valueText = (m: XyModel, v: number, axis: "x" | "y" | "y2" = "y"): string => fullText(v, m.ax[axis].format, m.ax[axis].currency);
export const catTitle = (m: XyModel, i: number): string => m.x[i] ?? "";
export { keyOf };

/** the class a mark gets when the step lights some categories: the lit ones `xy-lit`, the rest `xy-dim` */
export const litCls = (ctx: { lit?: string[] }, cat: string): string => (ctx.lit?.length ? (ctx.lit.includes(cat) ? " xy-lit" : " xy-dim") : "");

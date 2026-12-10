// What every xy kind returns, and the parts they share: the key, the marks (one popover each), and annotations.
import type { Prim, Rect } from "../../types";
import { fullText, keyOf, clip } from "../axis";
import type { Ctx, Frame, KeyItem } from "./frame";
import { FIXED_FROM, LEGEND_MAX, keyLayout, keyNo, LINE_PX, r2 } from "./frame";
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

/** B1 (pass 19, router lane): a goal's or threshold's name tag never sits on the data. annotations() puts it at the band's right
 *  end, over its top line, before the data is drawn; the greenhouse's "Growing range" sat on the Inside line at 390. After the data
 *  (lines, markers, bars, value words) is drawn, a tag that touches any of it slides along its band: over the top line, inside under it,
 *  inside over the bottom line, under the bottom line, from the right end leftwards, the nearest free spot. With none it stays. */
const polyOf = (d: string): [number, number][] => {
  const t = d.match(/[MLHVCQZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [], out: [number, number][] = []; let i = 0, cmd = "", x = 0, y = 0;
  const push = (px: number, py: number) => { out.push([px, py]); x = px; y = py; };
  while (i < t.length) {
    if (/^[A-Za-z]$/.test(t[i])) cmd = t[i++];
    if (cmd === "M" || cmd === "L") push(Number(t[i++]), Number(t[i++]));
    else if (cmd === "H") push(Number(t[i++]), y); else if (cmd === "V") push(x, Number(t[i++]));
    else if (cmd === "C") { const [x1, y1, x2, y2, x3, y3] = t.slice(i, i + 6).map(Number), x0 = x, y0 = y; i += 6; for (let s = 1; s <= 16; s++) { const u = s / 16, v = 1 - u; push(v * v * v * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3, v * v * v * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3); } }
    else if (cmd === "Q") { const [x1, y1, x2, y2] = t.slice(i, i + 4).map(Number), x0 = x, y0 = y; i += 4; for (let s = 1; s <= 12; s++) { const u = s / 12, v = 1 - u; push(v * v * x0 + 2 * v * u * x1 + u * u * x2, v * v * y0 + 2 * v * u * y1 + u * u * y2); } }
    else i++;
  }
  return out;
};
/** does a polyline come within m px of r */
const nearRect = (pts: [number, number][], r: Rect, m: number): boolean => {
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
export function tagsOffData<K extends { key: string; rect: Rect }>(m: XyModel, f: Frame, ctx: Ctx, an: { over: Prim[]; marks: K[] }, data: Prim[]): void {
  const p = f.plot, meet = (a: Rect, b: Rect, g = 2) => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
  const lines = data.filter((q): q is Extract<Prim, { k: "path" }> => q.k === "path" && /(^|:)l:/.test(q.key)).map((q) => polyOf(q.d));
  const boxes: Rect[] = data.flatMap((q): Rect[] => {
    if (q.k === "dot") return [{ x: q.x - q.r, y: q.y - q.r, w: 2 * q.r, h: 2 * q.r }];
    if ((q.k === "rect" || q.k === "box") && /(^|:)(b|m):/.test(q.key)) return [q.rect];
    if (q.k === "path" && /(^|:)m:/.test(q.key)) { const pts = polyOf(q.d), xs = pts.map((v) => v[0]), ys = pts.map((v) => v[1]); return [{ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }]; }
    if (q.k === "text") { const w = Math.max(...q.lines.map((l) => ctx.measure(l, q.font))), x = q.anchor === "end" ? q.x - w : q.anchor === "middle" ? q.x - w / 2 : q.x; return [{ x, y: q.y - 11, w, h: 14 * q.lines.length }]; }
    return [];
  });
  const placed: Rect[] = [];
  m.anns.forEach((a, i) => {
    if (a.kind !== "threshold" || a.y === undefined || f.horizontal) return;
    const ci = an.over.findIndex((q) => q.key === `ann:${i}:c`), chip = an.over[ci]; if (!chip || chip.k !== "chip" || !a.label || !a.label.startsWith(chip.words.replace(/…$/, ""))) return;
    const w = Math.min(p.w - 8, ctx.measure(chip.words, "chip") * 1.15 + 24), h = 18, at: Rect = { x: chip.x - w / 2, y: chip.y - 14, w, h };
    const free = (r: Rect) => r.x >= p.x - 0.5 && r.x + r.w <= p.x + p.w + 0.5 && r.y >= p.y - (f.annH ?? 0) - 0.5 && r.y + r.h <= p.y + p.h + 0.5 && !lines.some((l) => nearRect(l, r, 2)) && !boxes.some((b) => meet(r, b)) && !placed.some((b) => meet(r, b));
    if (free(at)) { placed.push(at); return; }
    const ax = a.axis === "y2" && f.scale.y2 ? "y2" : "y", y1 = f.val(ax, a.y), y2 = a.y2 !== undefined ? f.val(ax, a.y2) : y1, top = Math.min(y1, y2), bot = Math.max(y1, y2);
    const ys = [at.y, top - 20, top + 3, bot - 21, bot + 3].filter((y, j, all) => all.indexOf(y) === j && (j === 0 || bot - top >= 44 || y === top - 20 || y === bot + 3));
    let best: Rect | null = null, bd = Infinity;
    for (const y of ys) for (let x = p.x + p.w - w - 4; x >= p.x; x -= 4) { const r = { x, y, w, h }, d = Math.abs(x - at.x) + Math.abs(y - at.y) * 3; if (d < bd && free(r)) { best = r; bd = d; } }
    if (!best) { placed.push(at); return; }
    placed.push(best);
    an.over[ci] = { ...chip, x: r2(best.x + w / 2), y: r2(best.y + 14) };
    const mi = an.marks.findIndex((q) => q.key === `ann:${i}`); if (mi >= 0) an.marks[mi] = { ...an.marks[mi], rect: { x: best.x, y: best.y, w, h } };
  });
}

/** a value as a popover shows it */
export const valueText = (m: XyModel, v: number, axis: "x" | "y" | "y2" = "y"): string => fullText(v, m.ax[axis].format, m.ax[axis].currency);
export const catTitle = (m: XyModel, i: number): string => m.x[i] ?? "";
export { keyOf };

/** the class a mark gets when the step lights some categories: the lit ones `xy-lit`, the rest `xy-dim` */
export const litCls = (ctx: { lit?: string[] }, cat: string): string => (ctx.lit?.length ? (ctx.lit.includes(cat) ? " xy-lit" : " xy-dim") : "");

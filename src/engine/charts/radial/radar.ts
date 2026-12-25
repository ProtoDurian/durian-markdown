// radar (lane chradial): the x list names the axes (at least three), each series is one outline. The scale starts at 0 (or
// `min`), tops at a round number (or `max`), and has up to four rings. A series outline is one path with the same
// commands whatever its numbers, and each point a dot with its own key, so a change glides.
// B25: cut in pieces (geometry, decor, data, ring numbers, key) so the radar preset (core/presets/round.ts) and the old ChartDraw
// below draw with the same code, in the same order.
import type { ChartDraw, ChartSpec, Prim, Rect } from "../../types";
import { type DrawCtx, optN, TAU, cats, key, legend, legendCols, niceTicks, num, polyPath, pt, roleOf, tickText } from "./common";

const PAD = 8, PITCH = 20, LH = 14;
/** an axis name on at most two lines (cut at spaces), each no wider than `w` */
function lines(name: string, w: number, ctx: DrawCtx): string[] {
  if (ctx.measure(name, "sub") <= w) return [name];
  const out: string[] = []; let cur = "";
  for (const word of name.split(" ")) { if (cur && ctx.measure(`${cur} ${word}`, "sub") > w) { out.push(cur); cur = word; } else cur = cur ? `${cur} ${word}` : word; }
  if (cur) out.push(cur);
  return out.length > 2 ? [out[0], out.slice(1).join(" ")] : out;
}

export interface RadarGeom {
  n: number; names: string[]; rows: number[][]; lo: number; ticks: number[]; span: number; many: boolean; keyH: number;
  maxLabel: number; R: number; cx: number; cy: number; rect: Rect; hidden: Set<number>;
}
export const radarAng = (g: Pick<RadarGeom, "n">, i: number): number => (i / g.n) * TAU;
const radarAt = (g: RadarGeom, v: number, i: number): [number, number] => pt(g.cx, g.cy, ((v - g.lo) / g.span) * g.R, radarAng(g, i));
const seriesName = (spec: ChartSpec, s: number): string => spec.series[s]?.name ?? `series ${s + 1}`;
/** the radar's axes, scale, room for the axis names and the key, and where its centre is */
export function radarGeom(spec: ChartSpec, values: number[][], rect: Rect, ctx: DrawCtx, o: { hidden?: Set<number>; noKey?: boolean } = {}): RadarGeom {
  const n = Math.max(3, spec.x.length, ...values.map((v) => v.length)), names = cats(spec, n), rows = values.length ? values : [[]];
  const all = rows.flat().map((v) => num(v)), lo = Math.min(optN(spec, "min", 0), ...all), top0 = Math.max(optN(spec, "max", -Infinity), ...all, ...ctx.max.flat(), lo + 1e-9);
  const ticks = niceTicks(lo, top0, 4), hiT = ticks[ticks.length - 1], span = hiT - lo || 1;
  const many = rows.length > 1;
  const keyH = many && !o.noKey ? Math.ceil(rows.length / legendCols(rows.map((_, s) => seriesName(spec, s)), rect.w - 2 * PAD, ctx, 3)) * PITCH + PAD : 0;
  // room for the axis names round the outline: as wide as the widest name (at most a third of the width), two lines tall
  const maxLabel = Math.min(rect.w / 3, Math.max(...names.map((nm) => ctx.measure(nm, "sub"))));
  const lw = lines(names.reduce((a, b) => (ctx.measure(b, "sub") > ctx.measure(a, "sub") ? b : a), ""), maxLabel, ctx);
  const ph = (lw.length - 1) * LH, R = Math.max(40, Math.min(rect.w / 2 - PAD - maxLabel - 6, (rect.h - keyH) / 2 - PAD - LH - ph - 4));
  return { n, names, rows, lo, ticks, span, many, keyH, maxLabel, R, cx: rect.x + rect.w / 2, cy: rect.y + PAD + LH + ph + R, rect, hidden: o.hidden ?? new Set<number>() };
}
/** the rings, the spokes and the axis names (behind the outlines) */
export function radarDecor(g: RadarGeom, ctx: DrawCtx): Prim[] {
  const prims: Prim[] = [], { cx, cy, R, n } = g;
  g.ticks.slice(1).forEach((t, i) => prims.push({ k: "path", key: key("ring", i), d: polyPath(Array.from({ length: n }, (_, i) => pt(cx, cy, ((t - g.lo) / g.span) * R, radarAng(g, i)))), role: null, width: "thin", fill: "none", cls: "ch-grid" }));
  for (let i = 0; i < n; i++) { const [x, y] = pt(cx, cy, R, radarAng(g, i)); prims.push({ k: "path", key: key("spoke", i), d: `M${cx} ${cy}L${x} ${y}`, role: null, width: "thin", fill: "none", cls: "ch-grid" }); }
  g.names.forEach((nm, i) => {
    const a = radarAng(g, i), [x, y] = pt(cx, cy, R + 8, a), s = Math.sin(a), c = Math.cos(a), ls = lines(nm, g.maxLabel, ctx);
    const anchor = s > 0.3 ? "start" : s < -0.3 ? "end" : "middle", dy = c > 0.5 ? -(ls.length - 1) * LH : c < -0.5 ? LH - 2 : -((ls.length - 1) * LH) / 2 + 4;
    prims.push({ k: "text", key: key("axis", i), x, y: y + dy, lines: ls, font: "sub", anchor, ink: "ink" });
  });
  return prims;
}
/** one outline and its points per series */
export function radarData(spec: ChartSpec, g: RadarGeom): Prim[] {
  const prims: Prim[] = [];
  g.rows.forEach((row, s) => {
    if (g.hidden.has(s)) return; // the scale stays fitted to every series; a hidden outline is not drawn
    const role = spec.series[s]?.role ?? roleOf(s), ps = g.names.map((_, i) => radarAt(g, num(row[i], g.lo), i));
    prims.push({ k: "path", key: key("area", s), d: polyPath(ps), role, fill: "soft", cls: "ch-area" });
    ps.forEach((p, i) => prims.push({ k: "dot", key: key("pt", s, i), x: p[0], y: p[1], r: 3.5, role }));
  });
  return prims;
}
/** charts2: the ring numbers sit half way between the first two spokes, on the ring's edge, drawn over the outlines (a point is on a
 *  spoke, so a number on the first spoke hid under it) */
export function radarTicks(spec: ChartSpec, g: RadarGeom, ctx: DrawCtx): Prim[] {
  const half = Math.PI / g.n, prims: Prim[] = [];
  // pass 20 ANNOT: a number sits just inside its ring's edge (it never sits on the ring line): its box's reach across the edge, 2 px more, in.
  // Rings too close for that (a small radar on a phone): the outermost number sits just outside the outer ring, the others are left blank
  // (their keys stay, a step still glides)
  const ts = g.ticks.slice(1), edge = (t: number) => ((t - g.lo) / g.span) * g.R * Math.cos(half);
  ts.forEach((t, i) => {
    const words = tickText(spec, t, ctx), w = ctx.measure(words, "sub"), ext = (w / 2) * Math.abs(Math.sin(half)) + 5.5 * Math.abs(Math.cos(half)) + 2;
    const e = edge(t), inner = edge(g.ticks[i]), fits = e - inner >= 2 * ext, last = i === ts.length - 1, r = fits ? Math.max(ext, e - ext) : e + ext, [x, y] = pt(g.cx, g.cy, r, half);
    prims.push({ k: "text", key: key("tick", i), x, y: y + 4, lines: [fits || last ? words : ""], font: "sub", anchor: "middle", ink: "muted", cls: "ch-halo" });
  });
  return prims;
}
/** the key of a radar of several series (none for one) */
export function radarKey(spec: ChartSpec, g: RadarGeom, ctx: DrawCtx): Prim[] {
  if (!g.many) return [];
  const names = g.rows.map((_, s) => seriesName(spec, s));
  return legend(g.rows.map((_, s) => ({ id: String(s), label: names[s], role: spec.series[s]?.role ?? roleOf(s) })), { x: g.rect.x + PAD, y: g.cy + g.R + 2 * LH + 10, w: g.rect.w - 2 * PAD, h: g.keyH }, legendCols(names, g.rect.w - 2 * PAD, ctx, 3), ctx, PITCH).prims;
}

function draw(spec: ChartSpec, values: number[][], rect: Rect, ctx: DrawCtx): Prim[] {
  const g = radarGeom(spec, values, rect, ctx);
  return [...radarDecor(g, ctx), ...radarData(spec, g), ...radarTicks(spec, g, ctx), ...radarKey(spec, g, ctx)];
}

export const RADAR: ChartDraw = {
  kind: "radar", draw,
  llm: (spec, values) => {
    const n = Math.max(spec.x.length, ...values.map((v) => v.length)), names = cats(spec, n);
    return [`Radar${spec.title ? `: ${spec.title}` : ""}, ${n} axes (${names.join(", ")}).`, ...values.map((row, s) => `${spec.series[s]?.name ?? `Series ${s + 1}`}: ${names.map((nm, i) => `${nm} ${num(row[i])}`).join(", ")}.`)];
  },
};

/** where each axis' name is for the annotations' `on:`: the first shown outline's point on that axis */
export function radarAnchors(g: RadarGeom): Record<string, { x: number; y: number }> {
  const s = g.rows.findIndex((_, k) => !g.hidden.has(k)), out: Record<string, { x: number; y: number }> = {};
  if (s < 0) return out;
  g.names.forEach((nm, i) => { if (nm in out) return; const [x, y] = radarAt(g, num(g.rows[s][i], g.lo), i); out[nm] = { x, y }; });
  return out;
}

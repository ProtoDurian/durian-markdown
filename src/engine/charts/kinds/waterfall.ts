// waterfall as primitives (lane chwire; port of the Waterfall of src/parts/chart-kinds/view.tsx). Keys: `wf:<name>` a bar, `wf:<name>:c` the
// dashed link to the next bar, `wf:<name>:v` its value (only where it has the room). The scale keeps still through `ctx.max` row 1
// (the largest running total of the story).
import type { Prim, Rect } from "../../types";
import type { View } from "../../../parts/chart-kinds/compute";
import { frame, type Frame, fullOf, nameLines, nameWords, paint, r2, tickOf, uniqKeys, LINE } from "./axisframe";
import type { KBuilt, KCtx, KMark, KindImpl } from "./common";

type W = Extract<View, { kind: "waterfall" }>;
const BASE_H = 340;

/** the value range a waterfall axis must reach (the running totals, 0, and the story's largest total: `max` = ctx.max). `cut`: every total
 *  stays well above 0, so the axis starts at a round value under the lowest one (charts2) */
export function wfRange(v: W, max?: number[][]): { lo: number; hi: number; cut: boolean } {
  const vals = v.rows.flatMap((r) => [r.from, r.to]).concat(0);
  let hi = Math.max(...vals);
  for (const x of max?.[1] ?? []) if (Number.isFinite(x) && x > hi) hi = x;
  const low = Math.min(...v.rows.map((r) => (r.type === "total" || r.type === "start" ? r.to : Math.min(r.from, r.to))));
  const cut = low > 0 && (hi - low) / hi < 0.6;
  return { lo: cut ? low - (hi - low) * 0.35 : Math.min(...vals), hi, cut };
}
/** the names and sizes a waterfall draws with on a plot (a bar never reaches under the axis: `y` is clamped to the plot) */
/** `row` (p19 wf): px kept over the plot for the values (the frame's `topRow`): label room, on top of the 14 px a value may pass the plot's top */
export function wfGeoOf(v: W, plot: Rect, y0: (x: number) => number, ctx: KCtx, cut: boolean, rect: Rect, row = 0): WfDrawGeo {
  const names = v.rows.map((r) => r.name), band = plot.w / Math.max(1, v.rows.length);
  return { plot, y: (x: number): number => Math.max(plot.y, Math.min(plot.y + plot.h, y0(x))), band, cx: (i: number): number => plot.x + band * (i + 0.5), bw: Math.max(10, Math.min(60, band * (ctx.phone ? 0.52 : 0.62))), cut, names, keys: uniqKeys(names), lines: nameLines(names), rect, row };
}
export type WfDrawGeo = Omit<WfGeo, "fr">;
export interface WfGeo { fr: Frame; plot: Rect; y: (x: number) => number; band: number; cx: (i: number) => number; bw: number; cut: boolean; names: string[]; keys: string[]; lines: number; rect: Rect; row?: number }
/** the frame of a waterfall (the core's frame hook and the old build share it) */
export function wfFrame(v: W, rect: Rect, ctx: KCtx, keyH = 0): WfGeo {
    const f = v.fmt, n = v.rows.length;
    const names = v.rows.map((r) => r.name), keys = uniqKeys(names), lines = nameLines(names);
    const vals = v.rows.flatMap((r) => [r.from, r.to]).concat(0);
    let hi = Math.max(...vals);
    for (const x of ctx.max?.[1] ?? []) if (Number.isFinite(x) && x > hi) hi = x;
    // charts2: when every running total stays well above 0 the axis starts at a round value under the lowest one (the changes get the
    // height, not the top 15%); the base bars (start, totals) then carry a break mark so nobody reads them as from zero
    const low = Math.min(...v.rows.map((r) => (r.type === "total" || r.type === "start" ? r.to : Math.min(r.from, r.to))));
    const cut = low > 0 && (hi - low) / hi < 0.6;
    const fr = frame({ rect, ctx, fmt: f, lo: cut ? low - (hi - low) * 0.35 : Math.min(...vals), hi, zero: !cut, yLabel: v.yLabel, xLabel: v.xLabel, lines, keyH });
    const { plot, y: y0 } = fr, y = (x: number): number => Math.max(plot.y, Math.min(plot.y + plot.h, y0(x))) /* charts2: a bar never reaches under the axis */, band = plot.w / Math.max(1, n), cx = (i: number): number => plot.x + band * (i + 0.5), bw = Math.max(10, Math.min(60, band * (ctx.phone ? 0.52 : 0.62)));
    return { fr, plot, y, band, cx, bw, cut, names, keys, lines, rect };
}
/** the legend item a row belongs to (core/legend.ts: 0 rise, 1 fall, 2 total; the start bar is a total) */
export const wfItem = (r: W["rows"][number]): number => (r.type === "up" ? 0 : r.type === "down" ? 1 : 2);
/** the bars, links, break marks, value words and names of a waterfall on its frame. `hidden`: the legend items the reader has hidden (their bars, links,
 *  values and cards are left out; the frame, fitted to every bar, stays still) */
export function wfDraw(v: W, g: WfDrawGeo, ctx: KCtx, words0 = true, hidden?: ReadonlySet<number>, /** pass 20: the grid lines' y (a value keeps off them when it can) */ gridYs: number[] = []): KBuilt {
    const hid = (i: number): boolean => !!hidden?.has(wfItem(v.rows[i]));
    const f = v.fmt, n = v.rows.length, { plot, y, band, cx, bw, cut, names, keys, lines, rect } = g, row = g.row ?? 0;
    const prims: Prim[] = [], marks: KMark[] = [];
    const zero = Math.max(plot.y, Math.min(plot.y + plot.h, y(0)));
    prims.push({ k: "path", key: "axis:zero", d: `M${r2(plot.x)} ${r2(zero)}L${r2(plot.x + plot.w)} ${r2(zero)}`, role: null, width: "thin", cls: "kd-axis kd-zero" });
    const rects = v.rows.map((r, i) => { const t = y(Math.max(r.from, r.to)), h = Math.max(2, Math.abs(y(r.from) - y(r.to))); return { x: cx(i) - bw / 2 - 2, y: t - 2, w: bw + 4, h: h + 4 }; });
    // the value over each bar: kept only where it has the room (totals first); the others are in the card and the LLM view
    const labels = v.rows.map((r) => (r.type === "total" || r.type === "start" ? tickOf(f, r.type === "total" ? r.total : r.change) : `${r.change >= 0 ? "+" : "−"}${tickOf(f, Math.abs(r.change))}`));
    // charts2: a value is kept where its box clears every bar and every value already placed (totals first, then the larger changes). It tries
    // its words in full over its own bar, then without the unit ("+12.5k"), then on the other side of the bar, before it is left out.
    const shortOf = (t: string): string => t.replace(/[^\d.,kMBT+−-]/g, "");
    // pass 20 ANNOT: placed twice when there are grid lines, preferring spots whose words keep off them and as before; the first wins when it
    // shows every value the second does
    const place = (pref: boolean) => {
    const shown = v.rows.map(() => false), words = labels.slice(), at = v.rows.map(() => 0), atX = v.rows.map((_, i) => cx(i)), boxes: { x: number; y: number; w: number; h: number }[] = [];
    const hit = (p: { x: number; y: number; w: number; h: number }, q: { x: number; y: number; w: number; h: number }): boolean => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
    const order = v.rows.map((_, i) => i).sort((i, j) => (+(v.rows[j].type === "total" || v.rows[j].type === "start") - +(v.rows[i].type === "total" || v.rows[i].type === "start")) || Math.abs(v.rows[j].change) - Math.abs(v.rows[i].change));
    // p19 wf: the dashed links to the next bar are obstacles too (a value never crosses one): their boxes, a little taller than the line
    const linkBoxes = v.rows.flatMap((r, i) => (i < n - 1 && !hid(i) && !hid(i + 1) ? [{ x: cx(i) + bw / 2, y: y(r.to) - 2, w: Math.max(0, cx(i + 1) - bw / 2 - (cx(i) + bw / 2)), h: 4 }] : []));
    for (const i of order) {
      if (hid(i)) continue;
      const r = v.rows[i], top = y(Math.max(r.from, r.to)), bot = y(Math.min(r.from, r.to)), base = r.type === "total" || r.type === "start";
      const above = top - 8, below = bot + 16, first = r.type === "down" ? below : above;
      const spots = base ? [above] : [first, first === above ? below : above];
      // p19 wf: every bar's value shows. After its own spots (centred over or under the bar) it slides sideways along them, then sits beside
      // the bar at its middle (right, then left); it is never drawn on a bar or another value. 0.10.0 had the room a 390 px phone now lacks.
      const t2 = [labels[i], shortOf(labels[i])], mid = (top + bot) / 2 + 4, half = bw / 2;
      const tries: { yy: number; dx: (w: number) => number; side?: boolean }[] = [...spots.map((yy) => ({ yy, dx: () => 0 }))];
      for (const yy of spots) for (let s = 2; s <= band * 0.75; s += 2) tries.push({ yy, dx: () => -s }, { yy, dx: () => s });
      tries.push({ yy: mid, dx: (w) => half + 3 + w / 2, side: true }, { yy: mid, dx: (w) => -(half + 3 + w / 2), side: true });
      // last resort: a row further over (then under) its bar, in its own column first, then slid along that row; off every bar, link and value
      for (let k = 1; k * 15 < plot.h + 30; k++) for (const yy of [above - 15 * k, below + 15 * k]) {
        tries.push({ yy, dx: () => 0, side: true });
        for (let s = 2; s <= band * 0.75; s += 2) tries.push({ yy, dx: () => -s, side: true }, { yy, dx: () => s, side: true });
      }
      // pass 20 ANNOT: first the same spots where the value's words also keep off the grid lines (its own spots nudged a little up or down
      // first); then, so no value is lost, the spots as before
      const lines = gridYs.map((gy) => ({ x: plot.x, y: gy - 0.5, w: plot.w, h: 1 })), nudged: typeof tries = spots.flatMap((yy) => [-3, 3, -6, 6, -9, 9].map((d) => ({ yy: yy + d, dx: () => 0 })));
      for (const clean of pref && lines.length ? [true, false] : [false]) {
      if (shown[i]) break;
      done: for (const tr of clean ? [...tries.slice(0, spots.length), ...nudged, ...tries.slice(spots.length)] : tries) for (const t of tr.dx(0) === 0 && !tr.side ? t2 : [t2[1], t2[0]]) {
        const w = ctx.measure(t, "small-b") + 4, x = cx(i) + tr.dx(w), box = { x: x - w / 2, y: tr.yy - 12, w, h: 15 };
        // p19 wf: inside the plot (14 px over its top at most, plus the row kept there for values) and always inside the card, both ways
        if (box.y < Math.max(rect.y, plot.y - 14 - row) || box.y + box.h > Math.min(rect.y + rect.h, plot.y + plot.h + 2) || box.x < rect.x || box.x + box.w > rect.x + rect.w) continue;
        if (rects.some((q, j) => (tr.side || j !== i) && !hid(j) && hit(box, q)) || boxes.some((q) => hit(box, q)) || linkBoxes.some((q) => hit(box, q))) continue;
        if (clean && lines.some((q) => hit({ x: box.x, y: tr.yy - 10, w: box.w, h: 12 }, q))) continue; // (its letters: cap height over the baseline, the descent)
        boxes.push(box); shown[i] = true; words[i] = t; at[i] = tr.yy; atX[i] = x; break done;
      }
      }
    }
    return { shown, words, at, atX };
    };
    const clean = place(true), plain = gridYs.length ? place(false) : clean;
    const { shown, words, at, atX } = plain.shown.every((v, i) => !v || clean.shown[i]) ? clean : plain;
    const links: Prim[] = [], values: Prim[] = [], breaks: Prim[] = [];
    v.rows.forEach((r, i) => {
      if (hid(i)) return;
      const K = `wf:${keys[i]}`, tone = r.type === "up" ? "good" : r.type === "down" ? "bad" : "acc", p = paint(tone);
      const top = y(Math.max(r.from, r.to)), h = Math.max(2, Math.abs(y(r.from) - y(r.to)));
      prims.push({ k: "rect", key: K, rect: { x: r2(cx(i) - bw / 2), y: r2(top), w: r2(bw), h: r2(h) }, fill: "role", role: p.role, tone: p.tone, edge: "role", r: 4, cls: `kd-wfbar ${p.cls}` });
      // charts2: the break mark of a base bar on a cut axis: a slanted band in the card's colour across the bar, a little above its foot
      if (cut && (r.type === "total" || r.type === "start")) { const yb = Math.min(plot.y + plot.h - 8, top + h - 12); breaks.push({ k: "path", key: `${K}:brk`, d: `M${r2(cx(i) - bw / 2 - 3)} ${r2(yb + 3)}L${r2(cx(i) + bw / 2 + 3)} ${r2(yb - 3)}`, role: null, width: "line", cls: "kd-wf-break" }); }
      if (i < n - 1 && !hid(i + 1)) links.push({ k: "path", key: `${K}:c`, d: `M${r2(cx(i) + bw / 2)} ${r2(y(r.to))}L${r2(cx(i + 1) - bw / 2)} ${r2(y(r.to))}`, role: null, dashed: true, width: "thin", cls: "kd-conn" });
      if (shown[i]) values.push({ k: "text", key: `${K}:v`, x: r2(atX[i]), y: r2(at[i]), lines: [words[i]], font: "small-b", anchor: "middle", ink: "ink", cls: "kd-wf-val" });
      marks.push({
        key: K, kind: "bar", rect: { x: r2(plot.x + band * i), y: r2(plot.y), w: r2(band), h: r2(plot.h) },
        title: r.name,
        meta: r.type === "total" ? `Total ${fullOf(f, r.total)}` : r.type === "start" ? `Start ${fullOf(f, r.change)}` : `${r.change >= 0 ? "+" : ""}${fullOf(f, r.change)} → ${fullOf(f, r.total)}`,
        text: r.type === "up" || r.type === "down" ? `Running total goes from ${fullOf(f, r.from)} to ${fullOf(f, r.to)}.` : undefined,
      });
    });
    prims.push(...links, ...breaks, ...values, ...(!words0 ? [] : nameWords(names, keys, cx, plot.y + plot.h + LINE, band, ctx, lines, [rect.x, rect.x + rect.w]))); // charts2: inside the edges (the core's frame draws them itself)
    return { prims, marks };
}
export const waterfall: KindImpl = {
  kind: "waterfall",
  height: (view) => BASE_H + (nameLines((view as W).rows.map((r) => r.name)) - 1) * LINE,
  build(view, rect, ctx) {
    const v = view as W, g = wfFrame(v, rect, ctx), d = wfDraw(v, g, ctx);
    return { prims: [...g.fr.decor, ...d.prims], marks: d.marks };
  },
};

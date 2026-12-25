// P1 (B25): the one cartesian frame in the kinds' look. A model with `look` (what P2's presets' `model()` will give) draws through
// `cartesianFrame` exactly the frame of 0.10.0's histogram, box plot, violin and waterfall: the grid, the y ticks (duration steps, bare
// ms on a phone), the axis titles, the base line, the names under the bands and a histogram's bin words. Every sample chart of the
// four kinds, at 390 and 1280, every step, with the story's largest numbers.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import type { View } from "../../../src/parts/chart-kinds/compute";
import { kindBuild, kindHeight, specOfView } from "../../../src/engine/charts/kinds";
import { numbersOf } from "../../../src/engine/charts/kinds/common";
import { nameLines, seriesKey, uniqKeys } from "../../../src/engine/charts/kinds/axisframe";
import { cartesianFrame, type KindsFrame } from "../../../src/engine/charts/core/cartesian";
import { readXy, type KindsLook, type XyModel } from "../../../src/engine/charts/xy/model";
import type { Prim } from "../../../src/engine/types";
import { fences } from "../chwire/axis-kinds-fences";

const KINDS4 = ["histogram", "boxplot", "violin", "waterfall"];
const ctxOf = (w: number, all: View[]) => {
  const phone = w < 480; setPhoneFont(phone);
  const max = all.map((v) => numbersOf(v)).reduce((a, b) => a.map((row, i) => row.map((x, j) => Math.max(x, b[i]?.[j] ?? -Infinity))));
  return { phone, look: "stage" as const, measure, step: 0, prev: null, max, lit: [] as string[], w };
};
const model = (yLabel: string, xLabel: string, look: KindsLook): XyModel => {
  const m = readXy({ kind: "bar", title: "", unit: null, x: [], series: [], flags: [], opts: {} } as any, []);
  return { ...m, ax: { ...m.ax, y: { ...m.ax.y, label: yLabel }, x: { ...m.ax.x, label: xLabel } }, look };
};

/** what P2's presets will say for a View: the look, the y domain (as the layers' extent) and the legend's height */
function lookOf(v: any, ctx: ReturnType<typeof ctxOf>): { m: XyModel; lo: number; hi: number; keyH: number } {
  if (v.kind === "histogram") {
    const e = v.edges, n = e.length - 1;
    let maxC = 1;
    for (const s of v.series) for (const c of s.counts) if (c > maxC) maxC = c;
    for (const row of ctx.max ?? []) for (const c of row) if (Number.isFinite(c) && c > maxC) maxC = c;
    const bare = ctx.phone && v.fmt.format === "duration-ms" && e[n] < 1000, xLabel = bare && v.xLabel && !/\(ms\)/.test(v.xLabel) ? `${v.xLabel} (ms)` : v.xLabel;
    // the old kind drew its own key (seriesKey); the core's legend gives its height the same way: the frame leaves that room
    const keyH = v.series.length > 1 ? seriesKey(v.series, { x: 0, y: 0, w: ctx.w, h: 0 }, ctx as any).h : 0;
    return { m: model(v.yLabel, xLabel, { fmt: v.fmt, tick: "number", zero: true, whole: true, topExtra: v.marks.length ? 22 : 0, lines: 1, x: { lo: e[0], hi: e[n], fmt: v.fmt, bare } }), lo: 0, hi: maxC, keyH };
  }
  if (v.kind === "waterfall") {
    const names = v.rows.map((r: any) => r.name), vals = v.rows.flatMap((r: any) => [r.from, r.to]).concat(0);
    let hi = Math.max(...vals);
    for (const x of ctx.max?.[1] ?? []) if (Number.isFinite(x) && x > hi) hi = x;
    const low = Math.min(...v.rows.map((r: any) => (r.type === "total" || r.type === "start" ? r.to : Math.min(r.from, r.to))));
    const cut = low > 0 && (hi - low) / hi < 0.6;
    return { m: model(v.yLabel, v.xLabel, { fmt: v.fmt, zero: !cut, lines: nameLines(names), x: { names, keys: uniqKeys(names) } }), lo: cut ? low - (hi - low) * 0.35 : Math.min(...vals), hi, keyH: 0 };
  }
  const names = v.stats.map((s: any) => s.name);
  let lo = Math.min(...v.stats.map((s: any) => s.min), ...v.marks.map((m: any) => m.value));
  let hi = Math.max(...v.stats.map((s: any) => s.max), ...v.marks.map((m: any) => m.value));
  for (const x of ctx.max?.[4] ?? []) if (Number.isFinite(x) && x > hi) hi = x;
  if (lo < hi) { const under = lo - (hi - lo) * 0.06; lo = lo >= 0 ? Math.max(0, under) : under; }
  return { m: model(v.yLabel, v.xLabel, { fmt: v.fmt, topExtra: v.marks.length ? 6 : 0, lines: nameLines(names), x: { names } }), lo, hi, keyH: 0 };
}

const all = fences().filter((f) => KINDS4.includes(f.kind));

describe("the kinds' look of the one cartesian frame draws 0.10.0's kinds frame", () => {
  test("there are samples of the four kinds", () => { for (const k of KINDS4) expect(all.some((f) => f.kind === k)).toBe(true); });
  for (const f of all) for (const w of [390, 1280]) for (let s = 0; s < f.views.length; s++) {
    test(`${f.name} step ${s + 1} at ${w}`, () => {
      const v = f.views[s] as any, ctx = ctxOf(w, f.views);
      const { spec } = specOfView(v), rect = { x: 0, y: 0, w, h: kindHeight(spec, w) };
      const own = lookOf(v, ctx);
      const old = kindBuild(spec, rect, ctx as any).prims;
      const fr = cartesianFrame({ m: own.m, rect, ctx: ctx as any, keyH: own.keyH, zeroBase: true, bandBars: false, extent: () => [own.lo, own.hi] }) as KindsFrame;
      expect(fr.look).toBe("kinds");
      const byKey = new Map(old.map((p) => [p.key, p] as [string, Prim]));
      const words = (p: Prim) => p.key.startsWith("c:") || p.key.startsWith("t:x:");
      // every frame prim is in the old drawing, the same
      for (const p of fr.decor) expect(JSON.stringify(byKey.get(p.key))).toBe(JSON.stringify(p));
      // and every old frame prim is in the frame (grid, ticks, titles, base line, names, bin words)
      const frameKeys = old.filter((p) => /^(g:y:|t:y:|axis:base$|title:|c:|t:x:)/.test(p.key)).map((p) => p.key);
      expect(fr.decor.map((p) => p.key).sort()).toEqual(frameKeys.sort());
      // the plot: the names' band and the bin scale are the kinds' own
      if (v.kind !== "histogram") expect(fr.n).toBe(v.kind === "waterfall" ? v.rows.length : v.stats.length);
      else expect(fr.px(v.edges[0])).toBe(fr.plot.x);
      expect(old.some(words) || !fr.decor.some(words)).toBe(true);
    });
  }
});

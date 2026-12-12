// B25 lane P3: stage bars, dots (columns), spans and the sparkline are presets on the core. They draw through `buildChart` and `CHART`
// (animations) exactly as their own old drawings did, with today's keys; the sparkline's shapes are the same numbers as the 0.10.0 view.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { coreBuild, ported } from "../../../src/engine/charts/core/build";
import { layersOf } from "../../../src/engine/charts/core/read";
import { PRESETS } from "../../../src/engine/charts/core/presets/index";
import { buildChart } from "../../../src/engine/charts/build";
import { CHART } from "../../../src/engine/charts/index";
import { drawStageBars } from "../../../src/engine/charts/xy/stagebars";
import { DOTS } from "../../../src/engine/charts/radial/dots";
import { SPANS } from "../../../src/engine/charts/radial/spans";
import { sparkGeometry, SPARKLINE } from "../../../src/parts/spark/preset";
import { sparkShapes } from "../../../src/parts/spark/inline-view";
import type { ChartCtx, ChartSpec } from "../../../src/engine/types";

const spec = (kind: string, series: [string, number[]][], opts: Record<string, string> = {}, x = ["Mon", "Tue", "Wed", "Thu"], title = ""): ChartSpec =>
  ({ kind: kind as any, title, unit: null, x, series: series.map(([name, values]) => ({ name, role: null, values })), flags: [], opts });
const ctxAt = (w: number, extra: Partial<ChartCtx> = {}): ChartCtx => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [], ...extra } as ChartCtx; };
const rect = (w: number) => ({ x: 0, y: 0, w, h: w < 480 ? 300 : 340 });

const STEPS = JSON.stringify({ 1: { head: ["Requests per second", "one bar per server"], big: ["412", "peak"], peak: "the busiest hour" }, 2: { limit: { v: 300, s: "the limit" }, bar: { i: 1, s: "here" }, moves: [{ from: 1, to: 2, k: 2 }] } });
const BARS = spec("bar", [["a", [120, 412, 90, 250]]], { stage: "bars", axis: "0, 200, 400", tabs: "Before: 1..1; After: 2..2", "bar-steps": STEPS });
const DOTS_S = spec("dots", [["a", [3, 7, 0, 5]]], {}, ["Mon", "Tue", "Wed", "Thu"], "Orders");
const SPANS_S = spec("spans", [["start", [0, 2, 5, 9]], ["end", [3, 6, 5, 12]]], { unit: "s" });

describe("the animation presets are registered and ported", () => {
  test("stagebars, dots, spans, sparkline are in PRESETS, cartesian", () => {
    for (const k of ["stagebars", "dots", "spans", "sparkline"] as const) { expect(PRESETS[k]).toBeDefined(); expect(PRESETS[k]!.coord).toBe("cartesian"); }
  });
  test("the stage's bars, a dots chart and a spans chart are each one layer of their own preset", () => {
    expect(layersOf(BARS).map((l) => l.kind)).toEqual(["stagebars"]);
    expect(layersOf(DOTS_S).map((l) => l.kind)).toEqual(["dots"]);
    expect(layersOf(SPANS_S).map((l) => l.kind)).toEqual(["spans"]);
    for (const s of [BARS, DOTS_S, SPANS_S]) expect(ported(s)).toBe(true);
  });
  test("an ordinary bar chart is still the bar preset (a stage's bars are told apart by opts.stage only)", () => {
    expect(layersOf(spec("bar", [["a", [1, 2, 3, 4]]])).map((l) => l.kind)).toEqual(["bar"]);
  });
});

describe("through the core = the old drawing, prim for prim", () => {
  for (const w of [1280, 390]) for (const step of [0, 1, 2]) {
    test(`stage bars at ${w}, step ${step}`, () => {
      const values = BARS.series.map((x) => x.values), ctx = ctxAt(w, { step, max: values, prev: step ? values.map((r) => r.map((v) => v * 0.8)) : null });
      const core = coreBuild(BARS, values, rect(w), ctx)!;
      expect(core).not.toBeNull();
      expect(JSON.stringify(core.prims)).toBe(JSON.stringify(drawStageBars(BARS, values, rect(w), ctx)));
      expect(JSON.stringify(CHART.bar.draw(BARS, values, rect(w), ctx))).toBe(JSON.stringify(core.prims));
      expect(core.marks).toEqual([]);
    });
  }
  for (const w of [1280, 390]) {
    test(`dots at ${w}, lit and prev`, () => {
      const values = DOTS_S.series.map((x) => x.values), ctx = ctxAt(w, { max: [[9, 9, 9, 9]], prev: [[3, 4, 0, 5]], lit: ["Tue"] });
      const core = coreBuild(DOTS_S, values, rect(w), ctx)!;
      expect(JSON.stringify(core.prims)).toBe(JSON.stringify(DOTS.draw(DOTS_S, values, rect(w), ctx)));
      expect(JSON.stringify(CHART.dots.draw(DOTS_S, values, rect(w), ctx))).toBe(JSON.stringify(core.prims));
      expect(core.prims.some((p) => p.key.startsWith("dot:"))).toBe(true);
    });
    test(`spans at ${w}`, () => {
      const values = SPANS_S.series.map((x) => x.values), ctx = ctxAt(w);
      const core = coreBuild(SPANS_S, values, rect(w), ctx)!;
      expect(JSON.stringify(core.prims)).toBe(JSON.stringify(SPANS.draw(SPANS_S, values, rect(w), ctx)));
      expect(core.prims.some((p) => p.key.startsWith("span:"))).toBe(true);
    });
    test(`buildChart (the page's entry) gives the same for dots and spans at ${w}`, () => {
      for (const s of [DOTS_S, SPANS_S]) {
        const values = s.series.map((x) => x.values), ctx = ctxAt(w), b = buildChart(s, values, rect(w), ctx);
        expect(JSON.stringify(b.prims)).toBe(JSON.stringify(CHART[s.kind as "dots"].draw(s, values, rect(w), ctx)));
      }
    });
  }
  test("a step glides: the same keys at every step (the scale stays still)", () => {
    const values = BARS.series.map((x) => x.values), keys = (step: number) => coreBuild(BARS, values, rect(1280), ctxAt(1280, { step, max: values }))!.prims.map((p) => p.key).filter((k) => /^(b|g|t):/.test(k));
    expect(keys(0)).toEqual(keys(2));
  });
});

describe("sparkline", () => {
  const S = { values: [3, 5, 2, 8, 9], style: "line" as const, colour: "acc" };
  /** the 0.10.0 view's own formula, copied here as the reference */
  const old = (v: number[], style: string) => {
    const W = 64, H = 16, PAD = 2, lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
    const y = (x: number) => H - PAD - ((x - lo) / span) * (H - PAD * 2), xs = (i: number) => PAD + (v.length > 1 ? i / (v.length - 1) : 0) * (W - PAD * 2);
    if (style === "bar") { const bw = (W - PAD * 2) / v.length; return { bars: v.map((x, i) => { const h = Math.max(1.5, H - PAD - y(x)); return { x: PAD + i * bw + bw * 0.15, y: H - PAD - h, w: bw * 0.7, h }; }), points: "", last: null }; }
    return { bars: [], points: v.map((x, i) => `${xs(i).toFixed(1)},${y(x).toFixed(1)}`).join(" "), last: { x: xs(v.length - 1), y: y(v[v.length - 1]) } };
  };
  test("the geometry is the 0.10.0 numbers", () => {
    for (const v of [[3, 5, 2, 8, 9], [5, 5, 5], [1, 2], [-4, 0.5, 7e2, 3, 3, 9, -1]]) for (const style of ["line", "bar"] as const) {
      expect(JSON.stringify(sparkShapes({ values: v, style, colour: "acc" }))).toBe(JSON.stringify(old(v, style)));
    }
    expect(sparkGeometry([5, 5, 5], "bar").bars.every((b) => Number.isFinite(b.y) && b.h > 0)).toBe(true);
  });
  test("the preset draws the same shapes as primitives", () => {
    const spec2 = spec("sparkline", [["", S.values]], { style: "line" }, [], "");
    const b = SPARKLINE.own!({ spec: spec2, values: [S.values], layers: [], opts: {} as any, coord: "cartesian" }, { x: 0, y: 0, w: 64, h: 16 }, ctxAt(390));
    expect(b.prims.map((p) => p.k)).toEqual(["path", "dot"]);
    const bars = SPARKLINE.own!({ spec: { ...spec2, opts: { style: "bar" } }, values: [S.values], layers: [], opts: {} as any, coord: "cartesian" }, { x: 0, y: 0, w: 64, h: 16 }, ctxAt(390));
    expect(bars.prims.length).toBe(5);
    expect(bars.prims.every((p) => p.k === "rect")).toBe(true);
  });
  test("it imports only types: the inline sparkline never loads the chart core, popover or legend", () => {
    const src = readFileSync(new URL("../../../src/parts/spark/preset.ts", import.meta.url), "utf8");
    const imports = [...src.matchAll(/^import .*$/gm)].map((m) => m[0]);
    expect(imports.length).toBeGreaterThan(0);
    expect(imports.every((l) => l.startsWith("import type"))).toBe(true);
  });
});

// ------------------------------------------------------------------ the new :spark words (design 4)
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import spark, { parseSpark } from "../../../src/parts/spark/inline";
import SparkInline from "../../../src/parts/spark/inline-view";
import { parse, check } from "../../../src/index";

describe("spark words: last, min, max, ref=, band=", () => {
  test("parse: points, a reference and a band; a plain sparkline's data has no extra keys", () => {
    expect(parseSpark("3,5,2,8,9 bar good max min ref=5 band=3..6", 200).spark).toEqual({ values: [3, 5, 2, 8, 9], style: "bar", colour: "good", points: ["max", "min"], ref: 5, band: [3, 6] });
    expect(Object.keys(parseSpark("3,5,2", 200).spark!)).toEqual(["values", "style", "colour"]);
    expect(parseSpark("1,2 band=6..3 ref=-1.5 last last", 200).spark).toEqual({ values: [1, 2], style: "line", colour: "acc", points: ["last"], ref: -1.5, band: [3, 6] });
  });
  test("every refusal names the fix", () => {
    expect(parseSpark("1,2 ref=x", 200).error).toMatch(/"ref=x" needs a number, like ref=5/);
    expect(parseSpark("1,2 ref=", 200).error).toMatch(/needs a number/);
    expect(parseSpark("1,2 band=3", 200).error).toMatch(/needs two numbers, like band=3\.\.6/);
    expect(parseSpark("1,2 band=3..", 200).error).toMatch(/needs two numbers/);
    expect(parseSpark("1,2 band=1..2..3", 200).error).toMatch(/needs two numbers/);
    expect(parseSpark("1,2 top", 200).error).toMatch(/"top" is not a style or colour.*last, min, max, ref=5/);
    const errs = check(parse("# P\n\ntext :spark[1,2 ref=x] more\n", { path: "p.md" })).filter((p) => p.level === "error");
    expect(errs.length).toBe(1); expect(errs[0].line).toBe(3);
  });
  test("the LLM view adds the reference and band, and nothing else", () => {
    expect(spark.llm!({ values: [3, 4], style: "line", colour: "acc" }, "")).toBe("(3, 4)");
    expect(spark.llm!({ values: [3, 4], style: "line", colour: "acc", ref: 5, band: [1, 2], points: ["max"] }, "")).toBe("(3, 4; reference 5; band 1 to 2)");
  });
  test("geometry: the scale holds the reference and band; min and max dots; hot bars", () => {
    const g = sparkGeometry([3, 5, 2, 9, 6], "line", 64, 16, 2, { points: ["min", "max", "last"], ref: 12, band: [0, 4] });
    expect(g.ref!).toBeCloseTo(2, 5);                          // 12 is the top of the scale: the top margin
    expect(g.band!.y).toBeGreaterThan(g.ref!);
    expect(g.dots!.map((d) => d.kind)).toEqual(["min", "max"]);
    const bar = sparkGeometry([3, 5, 2, 8, 9], "bar", 64, 16, 2, { points: ["last", "min"] });
    expect(bar.hot).toEqual([2, 4]);
    expect(sparkGeometry([3, 5, 2, 8, 9], "line", 64, 16, 2, { points: ["max"] }).dots).toBeUndefined();   // the highest is the last: the last dot is there already
    expect(JSON.stringify(sparkGeometry([3, 5, 2], "line"))).not.toContain("ref");
  });
  const el = (d: any) => renderToStaticMarkup(React.createElement(SparkInline, { text: "t", data: d, ui: {} as any, static: undefined }));
  test("view: extras are drawn; a plain one is the same markup as before", () => {
    const h = el({ values: [3, 5, 2, 8, 6], style: "line", colour: "good", points: ["min", "max"], ref: 5, band: [3, 6] });
    expect(h).toContain("stroke-dasharray"); expect(h).toContain('opacity="0.16"'); expect((h.match(/<circle/g) ?? []).length).toBe(3);
    expect(h).toContain("Trend: 3, 5, 2, 8, 6. reference 5, band 3 to 6, highest 8, lowest 2");
    const b = el({ values: [3, 5, 2], style: "bar", colour: "acc", points: ["max"] });
    expect((b.match(/opacity="0.4"/g) ?? []).length).toBe(2);
    const plain = el({ values: [3, 5, 2], style: "line", colour: "acc" });
    expect(plain).not.toContain("stroke-dasharray"); expect(plain).not.toContain("opacity"); expect(plain).toContain('aria-label="Trend: 3, 5, 2"');
  });
  test("the preset draws the extras as primitives", () => {
    const s2 = spec("sparkline", [["", [3, 5, 2, 8, 6]]], { style: "line", ref: "5", band: "3..6", points: "min max" });
    const b = SPARKLINE.own!({ spec: s2, values: [[3, 5, 2, 8, 6]], layers: [], opts: {} as any, coord: "cartesian" }, { x: 0, y: 0, w: 64, h: 16 }, ctxAt(390));
    expect(b.prims.map((p) => p.key)).toEqual(["band:0", "ref:0", "l:0", "m:0:last", "m:0:min", "m:0:max"]);
  });
});

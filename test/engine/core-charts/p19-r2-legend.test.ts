// Pass 19, lane r2 (Kirin's review of 0.10.0): the legend. Every test starts from a real ```chart fence (YAML text), goes through the
// reader (chartFrom, or parseChartKinds for the eight kinds) and the drawing (buildChart), as a page does.
//   M5 waterfall legend (Rise / Fall / Total)      M6 44 px tap height when the legend wraps on a phone
//   M7 a layer a step turns off leaves no button   S15 long names are trimmed before measuring
//   S17 cap on legend items, fixed items apart     S18 no aria-pressed on fixed items, no jump on first hide, no button outside the box
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Budget } from "../../../src/core/budget";
import { LIMITS } from "../../../src/index";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { buildChart, type PMark } from "../../../src/engine/charts/build";
import { chartFrom } from "../../../src/engine/charts/legacy";
import { specOfView } from "../../../src/engine/charts/kinds";
import { Marks, tapPads, TAP_PX } from "../../../src/engine/charts/marks";
import { FIXED_FROM, LEGEND_MAX, SHOW_ALL } from "../../../src/engine/charts/core/legend";
import { startHidden } from "../../../src/engine/charts/legend-state";
import type { ChartSpec } from "../../../src/engine/types";

const yaml = (s: string) => Bun.YAML.parse(s) as any;
const at = (w: number) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure } as any; };
const draw = (spec: ChartSpec, values: number[][], w: number, h = 340) => buildChart(spec, values, { x: 0, y: 0, w, h }, at(w));
const fence = (src: string, w: number, h = 340, step = 0, controls?: any) => { const lg = chartFrom(yaml(src), controls, step)!; return { lg, b: draw(lg.spec, lg.values, w, h) }; };
const keys = (ms: PMark[]) => ms.filter((m) => m.kind === "key");
const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
const kinds = (body: string) => { const d = specOfView(parseChartKinds(body, 1, 1, LIMITS, big()).steps[0].view); return d; };
/** how tall a button is to a finger: its own box and the tap area the page gives it (marks.tsx), in the chart's box */
const tapHeights = (ms: PMark[], boxH: number) => { const k = keys(ms), p = tapPads(k, boxH); return k.map((m, i) => m.rect.h + p[i].up + p[i].down); };
const html = (ms: PMark[], hidden: number[] = []) => renderToStaticMarkup(React.createElement(Marks, { marks: ms, pop: { bind: () => ({}), hide: () => {} } as any, hidden }));

// ------------------------------------------------------------------ M5
describe("M5: the waterfall has a legend (Rise, Fall, Total)", () => {
  const BODY = "kind: waterfall\nx: { values: [Start, Sales, Costs, Refunds, Total] }\ny: { format: money }\ndata: [100, 40, -30, 25, \"=\"]";
  for (const w of [1000, 358]) {
    test(`at ${w}: one button each for Rise, Fall and Total`, () => {
      const d = kinds(BODY), b = draw(d.spec, d.values, w);
      expect(keys(b.marks).map((m) => [m.title, m.series])).toEqual([["Rise", 0], ["Fall", 1], ["Total", 2]]);
    });
  }
  test("a hidden item is skipped: its bars, links, words and cards go; the scale stays", () => {
    const d = kinds(BODY), all = draw(d.spec, d.values, 640, 340);
    const spec = { ...d.spec, opts: { ...d.spec.opts, hidden: "1" } }, b = draw(spec, d.values, 640, 340);
    expect(all.prims.some((p) => p.key === "wf:Costs")).toBe(true);
    expect(b.prims.some((p) => p.key === "wf:Costs")).toBe(false);
    expect(b.prims.some((p) => p.key === "wf:Sales")).toBe(true);
    expect(b.marks.some((m) => m.key === "wf:Costs")).toBe(false);
    expect(b.prims.filter((p) => /^wf:Costs/.test(p.key))).toEqual([]);
    // the scale stays: a bar that is still drawn is exactly where it was
    expect((b.prims.find((p) => p.key === "wf:Sales") as any).rect).toEqual((all.prims.find((p) => p.key === "wf:Sales") as any).rect);
    expect(keys(b.marks).some((m) => m.series === SHOW_ALL)).toBe(true);
  });
  test("the writer's names (`legend: { hidden: [Rise] }`) are ids 0 / 1 / 2", () => {
    const d = kinds(BODY);
    expect(startHidden(d.spec, ["Rise", "total"])).toEqual([0, 2]);
    const b = draw({ ...d.spec, opts: { ...d.spec.opts, hidden: "0" } }, d.values, 640);
    expect(b.prims.some((p) => p.key === "wf:Sales")).toBe(false);
    expect(b.prims.some((p) => p.key === "wf:Costs")).toBe(true);
  });
  test("a waterfall of rises only has no legend of one", () => {
    const d = kinds("kind: waterfall\nx: { values: [Start, A, B] }\ndata: [10, 5, 5]");
    expect(keys(draw(d.spec, d.values, 640).marks).map((m) => m.title)).toEqual(["Rise", "Total"]);
  });
});

// ------------------------------------------------------------------ M6
describe("M6: a legend that wraps keeps a 44 px tap height on a phone", () => {
  const BAR = "kind: bar\nx: [Mon, Tue, Wed]\nseries:\n" + ["North team", "South team", "East coast", "West coast", "Central hub", "Overseas"].map((n) => `  - { name: ${n}, data: [1, 2, 3] }`).join("\n");
  const PIE = "kind: pie\nx: [North team, South team, East coast, West coast, Central hub, Overseas]\nseries:\n  - { name: Sales, data: [4, 5, 12, 5, 7, 3] }\nlegend: { at: bottom }";
  test("6 series in a bar chart at 358 (cartesian key)", () => {
    const { b } = fence(BAR, 358), k = keys(b.marks);
    expect(new Set(k.map((m) => m.rect.y)).size).toBeGreaterThan(1); // it does wrap
    for (const t of tapHeights(b.marks, b.h ?? 340)) expect(t).toBeGreaterThanOrEqual(TAP_PX - 0.01); // pfix: the box the page gives is the chart's own height (it grows for the legend)
  });
  test("6 slices in a pie at 358 (the generic legend)", () => {
    const { b } = fence(PIE, 358, 420), k = keys(b.marks);
    expect(new Set(k.map((m) => m.rect.y)).size).toBeGreaterThan(1);
    for (const t of tapHeights(b.marks, b.h ?? 420)) expect(t).toBeGreaterThanOrEqual(TAP_PX - 0.01);
  });
  test("a pie with its legend at the right on a phone: a column, 44 px apart", () => {
    const { b } = fence(PIE.replace("at: bottom", "at: right"), 358, 420);
    for (const t of tapHeights(b.marks, 420)) expect(t).toBeGreaterThanOrEqual(TAP_PX - 0.01);
  });
  test("the rows of a wrapped phone legend sit at least 44 px apart; a laptop's stay close", () => {
    const rows = (b: { marks: PMark[] }) => [...new Set(keys(b.marks).map((m) => m.rect.y))].sort((a, c) => a - c);
    const ph = rows(fence(BAR, 358).b);
    for (let i = 1; i < ph.length; i++) expect(ph[i] - ph[i - 1]).toBeGreaterThanOrEqual(TAP_PX - 0.01);
    const lap = rows(fence(BAR, 520, 340).b); // 520 px: still wraps, not a phone
    for (let i = 1; i < lap.length; i++) expect(lap[i] - lap[i - 1]).toBeLessThan(TAP_PX);
  });
  test("one row on a phone is as before (the pads reach 44 on their own)", () => {
    const { b } = fence("kind: bar\nx: [A, B]\nseries:\n  - { name: Ab, data: [1, 2] }\n  - { name: Cd, data: [2, 3] }", 358);
    expect(new Set(keys(b.marks).map((m) => m.rect.y)).size).toBe(1);
    for (const t of tapHeights(b.marks, 340)) expect(t).toBeGreaterThanOrEqual(TAP_PX - 0.01);
  });
  test("hiding a series never moves the plot of a wrapped phone legend", () => {
    const plotTop = (hidden: string) => { const { lg } = fence(BAR, 358); const spec = hidden ? { ...lg.spec, opts: { ...lg.spec.opts, hidden } } : lg.spec; const b = draw(spec, lg.values, 358); return b.marks.find((m) => m.kind === "bar")!.rect.y; };
    expect(plotTop("1")).toBe(plotTop(""));
  });
});

// ------------------------------------------------------------------ M7
describe("M7: a layer a step turns off leaves no legend button", () => {
  const SRC = readFileSync(join(import.meta.dir, "../../../fixtures/charts13/p1-step-switch.dh.md"), "utf8").match(/```chart\n([\s\S]*?)```/)![1];
  for (const w of [1000, 358]) {
    test(`p1-step-switch at ${w}: step 3 has Revenue only, and the plot has not moved`, () => {
      const titles = (k: number) => keys(fence(SRC, w, 340, k).b.marks).map((m) => m.title);
      expect(titles(0)).toEqual(["Revenue", "Cost"]);
      expect(titles(1)).toEqual(["Revenue", "Cost"]);
      expect(titles(2)).toEqual(["Revenue"]);
      const top = (k: number) => fence(SRC, w, 340, k).b.marks.find((m) => m.kind === "bar")!.rect;
      expect(top(2).y).toBe(top(1).y); expect(top(2).h).toBe(top(1).h);
    });
  }
  test("the layer comes back with its button", () => {
    const src = SRC + "  - title: Both again\n    off: []\n";
    expect(keys(fence(src, 640, 340, 3).b.marks).map((m) => m.title)).toEqual(["Revenue", "Cost"]);
  });
});

// ------------------------------------------------------------------ S15
describe("S15: a long name is trimmed before it is measured", () => {
  test("a pie with a 20,000-character slice name builds fast and shows a short word", () => {
    const long = "x".repeat(20000);
    const src = `kind: pie\nx: ["${long}", Small, Other]\nseries:\n  - { name: Sales, data: [5, 3, 2] }`;
    const t0 = performance.now(), { b } = fence(src, 640), dt = performance.now() - t0;
    expect(dt).toBeLessThan(800);
    const words = b.prims.filter((p) => p.k === "text" && /^key:c0:t$/.test(p.key)).map((p: any) => p.lines.join(""));
    expect(words.length).toBe(1); expect(words[0].length).toBeLessThanOrEqual(90); expect(words[0].endsWith("...")).toBe(true);
  });
  test("a name of ordinary length is not touched", () => {
    const { b } = fence("kind: pie\nx: [North, South]\nseries:\n  - { name: Sales, data: [5, 3] }", 640);
    expect(b.prims.filter((p) => /^key:c\d:t$/.test(p.key)).map((p: any) => p.lines[0].split("  ")[0])).toEqual(["North", "South"]);
  });
});

// ------------------------------------------------------------------ S17
describe("S17: a legend has a cap; fixed items have their own id range", () => {
  const many = (n: number) => `kind: pie\nx: [${Array.from({ length: n }, (_, i) => `s${i}`).join(", ")}]\nseries:\n  - { name: Sales, data: [${Array.from({ length: n }, (_, i) => i + 1).join(", ")}] }\nlegend: { at: bottom }`;
  test("1,400 slices: at most LEGEND_MAX buttons, then a word that says how many are not listed", () => {
    const { b } = fence(many(1400), 640, 700), k = keys(b.marks).filter((m) => m.series !== SHOW_ALL);
    expect(LEGEND_MAX).toBe(60);
    expect(k.length).toBe(LEGEND_MAX);
    const more = b.prims.find((p) => p.k === "text" && /^key:more:t$/.test(p.key)) as any;
    expect(more?.lines[0]).toBe("+1340 more");
  });
  test("a slice past 1,000 that the writer hid still has a Show all button", () => {
    const { lg } = fence(many(1400), 640, 700), spec = { ...lg.spec, opts: { ...lg.spec.opts, hidden: "1200" } };
    const b = draw(spec, lg.values, 640, 700);
    expect(keys(b.marks).some((m) => m.series === SHOW_ALL)).toBe(true);
  });
  test("fixed items sit well above any slice number", () => {
    expect(FIXED_FROM).toBeGreaterThan(100000);
  });
  test("60 slices or fewer: no 'more' word", () => {
    const { b } = fence(many(60), 640, 700);
    expect(b.prims.some((p) => /^key:more/.test(p.key))).toBe(false);
    expect(keys(b.marks).length).toBe(60);
  });
});

// ------------------------------------------------------------------ S18
describe("S18: small legend faults", () => {
  test("(1) a candlestick's Up and Down and a bubble's size key are not pressed buttons", () => {
    const c = fence("kind: candlestick\nx: [Mon, Tue, Wed]\nseries:\n  - { name: Price, data: [[10, 14, 9, 12], [12, 15, 11, 11], [11, 13, 10, 13]] }", 640);
    const fixedC = keys(c.b.marks).filter((m) => (m.series ?? 0) >= FIXED_FROM);
    expect(fixedC.length).toBe(2);
    const h = html(c.b.marks);
    for (const m of fixedC) expect(h.match(new RegExp(`aria-label="${m.title}"[^>]*>`))![0]).not.toContain("aria-pressed");
    // an ordinary item still says it is pressed
    const bub = fence("kind: bubble\nseries:\n  - { name: A, data: [{ x: 1, y: 2, r: 3 }, { x: 2, y: 3, r: 9 }] }\n  - { name: B, data: [{ x: 2, y: 1, r: 4 }] }", 640);
    const fixedB = keys(bub.b.marks).filter((m) => (m.series ?? 0) >= FIXED_FROM), hb = html(bub.b.marks);
    expect(fixedB.length).toBe(1);
    expect(hb.match(new RegExp(`aria-label="${fixedB[0].title}"[^>]*>`))![0]).not.toContain("aria-pressed");
    expect(hb).toContain('aria-label="A" aria-pressed="true"');
  });
  test("(2) a round chart's right legend column does not move on the first hide", () => {
    const src = "kind: pie\nx: [North, South, East, West, Centre]\nseries:\n  - { name: Sales, data: [4, 5, 12, 5, 7] }";
    const { lg } = fence(src, 900, 340), place = (hidden: string) => {
      const b = draw(hidden ? { ...lg.spec, opts: { ...lg.spec.opts, hidden } } : lg.spec, lg.values, 900, 340);
      return keys(b.marks).filter((m) => m.series !== SHOW_ALL).map((m) => [m.rect.x, m.rect.y]);
    };
    expect(place("1")).toEqual(place(""));
  });
  test("(3) no legend button sits below the chart's box (a 20-slice pie at 640 x 340)", () => {
    const n = 20, src = `kind: pie\nx: [${Array.from({ length: n }, (_, i) => `Slice number ${i}`).join(", ")}]\nseries:\n  - { name: Sales, data: [${Array.from({ length: n }, (_, i) => i + 1).join(", ")}] }\nlegend: { at: right }`;
    const { b } = fence(src, 640, 340);
    for (const m of keys(b.marks)) expect(m.rect.y + m.rect.h).toBeLessThanOrEqual(340 + 0.01);
    expect(b.prims.some((p) => /^key:more:t$/.test(p.key))).toBe(true);
  });
});

// P2: histogram, boxplot, violin, waterfall and heatmap are cartesian presets on the chart core. A chart drawn through the core is
// the old drawing, prim for prim (the frame hook keeps the kinds' own axes), and a histogram's series are legend buttons that hide.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { Budget } from "../../../src/core/budget";
import { LIMITS } from "../../../src/index";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { buildChart } from "../../../src/engine/charts/build";
import { kindBuild, kindHeight, specOfView } from "../../../src/engine/charts/kinds";
import { PRESETS } from "../../../src/engine/charts/core/presets/index";
import { buildHeat } from "../../../src/engine/charts/xy/others";
import { ported } from "../../../src/engine/charts/core/build";
import type { ChartSpec } from "../../../src/engine/types";

const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
const views = (body: string) => parseChartKinds(body, 1, 1, LIMITS, big()).steps.map((s) => s.view);
const BODIES: Record<string, string> = {
  histogram: "kind: histogram\nx: { label: latency, format: duration-ms }\nbins: 5\nmarks: [p50]\ndata: [10, 20, 20, 30, 30, 30, 40, 50, 80, 120]",
  "histogram 2 series": "kind: histogram\nbins: 4\nseries:\n  - { name: a, data: [1, 2, 2, 3, 3, 3, 4, 5] }\n  - { name: b, data: [2, 3, 4, 4, 5, 6, 7, 8] }",
  boxplot: "kind: boxplot\nx: { values: [north, south] }\ny: { label: ms }\nmarks: [mean]\ndata: [[10, 12, 15, 18, 40], [8, 9, 20, 22, 30]]",
  violin: "kind: violin\nx: { values: [north, south] }\ndata: [[10, 12, 15, 18, 40, 11, 13], [8, 9, 20, 22, 30, 21, 19]]",
  waterfall: "kind: waterfall\nx: { values: [Start, Sales, Costs, Total] }\ny: { format: money }\ndata: [100, 40, -30, \"=\"]",
};
// the frame (P1) now draws the words under the plot with the axes, before the bars: the same prims, in the same set (by key)
const plain = (ps: any[]) => JSON.parse(JSON.stringify(ps)).sort((a: any, b: any) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
const at = (w: number, extra: Record<string, unknown> = {}) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [], ...extra } as any; };

describe("p2: the kinds draw through the core", () => {
  test("every kind has a preset and is ported", () => {
    for (const k of ["histogram", "boxplot", "violin", "waterfall", "heatmap"]) expect(!!PRESETS[k as keyof typeof PRESETS]).toBe(true);
  });
  for (const [name, body] of Object.entries(BODIES)) for (const w of [1000, 640, 358]) {
    test(`${name} at ${w}: same prims and marks as the old drawing`, () => {
      const v = views(body)[0], d = specOfView(v);
      expect(ported(d.spec)).toBe(true);
      const rect = { x: 0, y: 0, w, h: kindHeight(d.spec, w) };
      const ctx = at(w);
      const old = kindBuild(d.spec, rect, ctx), now = buildChart(d.spec, d.values, rect, ctx);
      if (name === "histogram 2 series") {
        // the key is now the clickable xy key: the bars, words and bin places are the old ones
        const bars = (p: any[]) => p.filter((x) => /^(bin|t:x|mark|g:|t:y|axis)/.test(x.key));
        expect(plain(bars(now.prims))).toEqual(plain(bars(old.prims)));
        expect(now.marks.filter((m) => m.kind === "key").length).toBe(2);
        return;
      }
      if (name === "waterfall") {
        // 0.11.0, on purpose (pass 19, M5): the waterfall has a legend (Rise, Fall, Total), so its plot is lower. The same bars, links, words and cards are drawn, by key.
        const keysOf = (xs: { key: string }[]) => xs.map((x) => x.key).filter((k) => !/^key/.test(k)).sort();
        expect(keysOf(now.prims)).toEqual(keysOf(old.prims));
        expect(keysOf(now.marks)).toEqual(keysOf(old.marks));
        expect(now.marks.filter((m) => m.kind === "key").map((m) => m.title)).toEqual(["Rise", "Fall", "Total"]);
        return;
      }
      // `marks: [...]` are annotations now (an x line on a histogram, a y line on a box plot): the old dashed lines and chips (`mark:`) become `ann:`
      const hasMarks = /marks:/.test(body), noMarks = (ps: any[]) => ps.filter((p) => !/^(mark|ann):/.test(p.key));
      expect(plain(noMarks(now.prims))).toEqual(plain(noMarks(old.prims)));
      expect(JSON.parse(JSON.stringify(noMarks(now.marks)))).toEqual(JSON.parse(JSON.stringify(noMarks(old.marks))));
      if (hasMarks) {
        const n = (ps: any[], re: RegExp) => ps.filter((p) => re.test(p.key)).length;
        expect(n(now.marks, /^ann:\d+$/)).toBe(n(old.marks, /^mark:\d+$/));
        expect(n(now.prims, /^ann:\d+:l$/)).toBe(n(old.prims, /^mark:\d+:l$/));
        expect(now.marks.find((m) => /^ann:/.test(m.key))?.kind).toBe("ann");
      }
    });
  }
  test("a histogram series can be hidden: its bars go, the popover lists the rest", () => {
    const d = specOfView(views(BODIES["histogram 2 series"])[0]);
    const spec = { ...d.spec, opts: { ...d.spec.opts, hidden: "0" } };
    const b = buildChart(spec, d.values, { x: 0, y: 0, w: 640, h: 320 }, at(640));
    expect(b.prims.some((p) => /^bin:\d+:0$/.test(p.key))).toBe(false);
    expect(b.prims.some((p) => /^bin:\d+:1$/.test(p.key))).toBe(true);
    expect(b.marks.find((m) => m.key === "bin:0")?.text).not.toContain("a:");
  });
  test("a step glides: the bars keep their keys from step to step", () => {
    const vs = views("kind: histogram\nbins: 4\nfrom: 0\nto: 10\nsteps:\n  - { data: [1, 2, 2, 3, 9, 9, 9, 9] }\n  - { data: [1, 2, 3, 4, 5, 6, 7, 8] }");
    expect(vs.length).toBe(2);
    const keys = vs.map((v) => { const d = specOfView(v); return buildChart(d.spec, d.values, { x: 0, y: 0, w: 640, h: 320 }, at(640)).prims.filter((p) => p.key.startsWith("bin:")).map((p) => p.key).join(); });
    expect(keys[0]).toBe(keys[1]);
  });
  test("a heatmap draws the old grid, with no key buttons", () => {
    const spec: ChartSpec = { kind: "heatmap", title: "", unit: null, x: ["Mon", "Tue", "Wed"], series: [{ name: "am", role: null, values: [1, 5, 3] }, { name: "pm", role: null, values: [4, 2, 9] }], flags: [], opts: {} };
    const values = [[1, 5, 3], [4, 2, 9]];
    for (const w of [1000, 358]) {
      const rect = { x: 0, y: 0, w, h: 300 }, ctx = at(w), old = buildHeat(spec, values, rect, ctx), now = buildChart(spec, values, rect, ctx);
      expect(JSON.parse(JSON.stringify(now.prims))).toEqual(JSON.parse(JSON.stringify(old.prims)));
      expect(JSON.parse(JSON.stringify(now.marks))).toEqual(JSON.parse(JSON.stringify(old.marks)));
    }
  });
  test("a heatmap takes a point on a cell (at: [column, row])", () => {
    const spec: ChartSpec = { kind: "heatmap", title: "", unit: null, x: ["Mon", "Tue", "Wed"], series: [{ name: "am", role: null, values: [1, 5, 3] }, { name: "pm", role: null, values: [4, 2, 9] }], flags: [], opts: { ann: JSON.stringify([{ kind: "point", label: "peak", text: "the busiest cell", from: 2, y: 1 }]) } };
    const b = buildChart(spec, [[1, 5, 3], [4, 2, 9]], { x: 0, y: 0, w: 640, h: 300 }, at(640));
    const ring = b.prims.find((p) => p.key === "ann:0:m") as any, cell = b.prims.find((p) => p.key === "h:pm:Wed") as any;
    expect(ring).toBeTruthy();
    expect(Math.abs(ring.x - (cell.rect.x + cell.rect.w / 2))).toBeLessThan(2);
    expect(Math.abs(ring.y - (cell.rect.y + cell.rect.h / 2))).toBeLessThan(2);
    expect(b.marks.some((m) => m.key === "ann:0" && m.kind === "ann")).toBe(true);
  });
  test("three marks on a histogram: every tag sits above the bars, in the room the frame keeps for them", () => {
    const d = specOfView(views("kind: histogram\nbins: 8\nmarks: [p50, p95, p99]\ndata: [10, 20, 20, 30, 30, 30, 40, 50, 80, 120, 130, 200]")[0]);
    const b = buildChart(d.spec, d.values, { x: 0, y: 0, w: 640, h: 320 }, at(640));
    const chips = b.prims.filter((p) => p.k === "chip" && /^ann:\d+:c$/.test(p.key)) as any[];
    expect(chips.length).toBe(3);
    // pass 20 ANNOT: the tags say their value ("p99 · 192"); one with no room in the row sits in a free spot by its line, never on a bar
    const bins = b.prims.filter((p) => /^bin:/.test(p.key)).map((p: any) => p.rect), w = (c: any) => measure(c.words, "chip") * 1.15 + 24;
    for (const c of chips) for (const r of bins) expect(c.x - w(c) / 2 < r.x + r.w && r.x < c.x + w(c) / 2 && c.y - 14 < r.y + r.h && r.y < c.y + 4).toBe(false);
  });
});

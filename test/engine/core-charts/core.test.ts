// B25 chart framework core: bar, line and area draw through layers on the cartesian coordinate system exactly as the old
// buildCategory did (old syntax), a `layers:` overlay (bar + line on y2) draws with `L1:` keys, and a step glides (same keys,
// scales fitted to the whole story).
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { buildCategory } from "../../../src/engine/charts/xy/category";
import { coreBuild, ported, readModel, byZ } from "../../../src/engine/charts/core/build";
import { layersOf, keyPrefix } from "../../../src/engine/charts/core/read";
import { buildChart } from "../../../src/engine/charts/build";
import { chartFrom } from "../../../src/engine/charts/legacy";
import { bandScale, colourScale, linearScale, timeScale } from "../../../src/engine/charts/core/scales";
import type { ChartSpec, Prim } from "../../../src/engine/types";

const spec = (kind: string, series: [string, number[]][], opts: Record<string, string> = {}, flags: string[] = [], x = ["Mon", "Tue", "Wed", "Thu"]): ChartSpec =>
  ({ kind: kind as any, title: "", unit: null, x, series: series.map(([name, values]) => ({ name, role: null, values })), flags, opts });
const at = (w: number, extra: Record<string, unknown> = {}) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, ...extra } as any; };
const rect = (w: number) => ({ x: 0, y: 0, w, h: w < 480 ? 300 : 340 });

const CASES: [string, ChartSpec][] = [
  ["bar", spec("bar", [["a", [3, 5, 2, 8]]])],
  ["grouped", spec("bar", [["a", [3, 5, 2, 8]], ["b", [4, 1, 6, 2]]], {}, ["values"])],
  ["stacked", spec("bar", [["a", [3, 5, 2, 8]], ["b", [4, 1, 6, 2]]], {}, ["stacked"])],
  ["percent", spec("bar", [["a", [3, 5, 2, 8]], ["b", [4, 1, 6, 2]]], {}, ["stacked", "percent", "values"])],
  ["horizontal", spec("bar", [["a", [3, 5, -2, 8]], ["b", [4, 1, 6, 2]]], {}, ["horizontal", "values"])],
  ["floating", spec("bar", [["a", [1, 3, 2, 5, 0, 4, 3, 9]]], { "s0.range": "1" })],
  ["mixed y2", spec("bar", [["Revenue", [120, 150, 90, 200]], ["Margin", [12, 18, 9, 22]]], { "s1.kind": "line", "s1.axis": "y2", "y2.label": "Margin" })],
  ["line only", spec("line", [["a", [760, 820, 900, 1000]], ["b", [800, 810, 950, 990]]], { "s1.line": "dashed", "s1.marker": "square" })],
  ["stacked area", spec("area", [["a", [3, 5, 2, 8]], ["b", [4, 1, 6, 2]], ["c", [1, 1, 1, 1]]], {}, ["stacked"])],
  ["area + line", spec("area", [["a", [3, 5, 2, 8]], ["b", [4, 1, 6, 2]], ["c", [2, 6, 3, 4]]], { "s1.kind": "line" })],
  ["line + bars", spec("line", [["a", [3, 5, 2, 8]], ["b", [4, 1, 6, 2]], ["c", [2, 6, 3, 4]]], { "s1.kind": "bar", "s2.kind": "bar" }, ["stacked"])],
  ["time", spec("line", [["a", [3, 5, 2, 8]]], { "x.scale": "time", tz: "UTC" }, [], ["2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06"])],
  ["time bars + ann", spec("bar", [["a", [3, 5, 2, 8]]], { "x.scale": "time", tz: "UTC", ann: JSON.stringify([{ kind: "event", label: "Deploy", from: Date.UTC(2026, 10, 3) }, { kind: "threshold", label: "Goal", y: 6 }]) }, [], ["2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06"])],
  ["hidden", spec("bar", [["a", [3, 5, 2, 8]], ["b", [4, 1, 6, 2]]], { hidden: "0" })],
  ["log", spec("line", [["a", [3, 50, 200, 8000]]], { "y.scale": "log" })],
];

describe("old syntax through the core draws exactly as before", () => {
  for (const [name, s] of CASES) for (const w of [1000, 358]) for (const moving of [false, true]) {
    test(`${name} at ${w}${moving ? " with the story's max" : ""}`, () => {
      expect(ported(s)).toBe(true);
      const values = s.series.map((x) => x.values);
      const ctx = at(w, moving ? { max: values.map((r) => r.map((v) => v * 1.5)) } : {});
      const { h: grownH, ...core } = coreBuild(s, values, rect(w), ctx)!;
      // 0.11.0, on purpose (pass 19, lane tags): a band of event tags above the plot grows the chart by its height, so the plot keeps its size;
      // the same as the old drawing of the grown chart
      const old = buildCategory(s, values, grownH ? { ...rect(w), h: grownH } : rect(w), ctx);
      if (/ann/.test(name)) expect(grownH).toBeGreaterThan(rect(w).h);
      expect(core).not.toBeNull();
      if (name === "hidden") {
        // 0.11.0: a hidden series adds the legend's "Show all" button (P6); everything else draws as before
        expect(core.marks.some((m) => m.key === "key:all")).toBe(true);
        // and the scales stay still (design 3; P1): the same things are drawn as 0.10.0 drew, the value ticks are the unhidden chart's
        const keys = (b: { prims: { key: string }[]; marks: { key: string }[] }) => [...b.prims.map((p) => p.key), ...b.marks.map((m) => m.key)].filter((k) => !k.startsWith("key:all") && !/^(g|t):/.test(k));
        const ticks = (b: { prims: { key: string }[] }) => b.prims.map((p) => p.key).filter((k) => /^(t:y|t:y2|t:x):/.test(k));
        const open = { ...s, opts: { ...s.opts } }; delete (open.opts as Record<string, string>).hidden;
        expect(keys(core)).toEqual(keys(old));
        expect(ticks(core)).toEqual(ticks(coreBuild(open, values, rect(w), ctx)!));
      } else expect(JSON.stringify(core)).toBe(JSON.stringify(old));
    });
  }
  test("keys stay today's: b:<cat>:<series>, l:<series>, cat:<cat>, key:<i>", () => {
    const s = CASES[6][1], b = coreBuild(s, s.series.map((x) => x.values), rect(1000), at(1000))!;
    const keys = b.prims.map((p) => p.key);
    expect(keys).toContain("b:Mon:Revenue");
    expect(keys).toContain("l:Margin");
    expect(keys.some((k) => k.startsWith("L"))).toBe(false);
    expect(b.marks.map((m) => m.key)).toEqual(["key:0", "key:1", "cat:Mon", "cat:Tue", "cat:Wed", "cat:Thu"]);
  });
});

describe("layers", () => {
  test("old syntax: layer 0 is the chart's kind (it takes stacked), each other kind its own layer", () => {
    expect(layersOf(CASES[10][1])).toEqual([{ kind: "line", series: [0], stacked: true, opts: {} }, { kind: "bar", series: [1, 2], stacked: false, opts: {} }]);
    expect(layersOf(CASES[6][1]).map((l) => l.kind)).toEqual(["bar", "line"]);
    expect(keyPrefix(CASES[6][1], 1)).toBe("");
  });
  // design 5a: a bar layer and a line layer on y2, written as a `layers:` list (opts.layers, the fence reader's output)
  const overlay = spec("bar", [["Volume", [12000, 9000, 15000, 11000]], ["Average", [60, 105, 90, 40]]], {
    layers: JSON.stringify([{ kind: "bar", series: [0] }, { kind: "line", series: [1], axis: "y2" }]), "y2.label": "Price",
  });
  test("a bar layer and a line layer on y2: both drawn, the line's keys are L1:, y2 has its own ticks", () => {
    const values = overlay.series.map((x) => x.values);
    const b = coreBuild(overlay, values, rect(1000), at(1000))!;
    const keys = b.prims.map((p) => p.key);
    expect(keys).toContain("b:Mon:Volume");
    expect(keys).toContain("L1:l:Average");
    expect(keys.filter((k) => k.startsWith("t:y2:")).length).toBeGreaterThan(1);
    // the line sits on y2: its points span the plot, not squashed at the bottom of the volume axis
    const line = b.prims.find((p) => p.key === "L1:l:Average") as Extract<Prim, { k: "path" }>;
    const ys = (line.d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number).filter((_, i) => i % 2 === 1);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(60);
    // one popover per category lists both layers' series, in series order
    expect(b.marks.find((m) => m.key === "cat:Mon")!.text).toBe("Volume: 12,000\nAverage: 60");
    // the line paints over the bars
    expect(keys.indexOf("L1:l:Average")).toBeGreaterThan(keys.indexOf("b:Thu:Volume"));
  });
  test("a step glides: the same keys at every step, and the scales (fitted to the whole story) do not move", () => {
    const s0 = [[12000, 9000, 15000, 11000], [60, 105, 90, 40]], s1 = [[8000, 14000, 9000, 16000], [101, 108, 103, 110]];
    const max = s0.map((r, i) => r.map((v, j) => Math.max(v, s1[i][j])));
    const a = coreBuild(overlay, s0, rect(1000), at(1000, { max, step: 0 }))!, b = coreBuild(overlay, s1, rect(1000), at(1000, { max, step: 1, prev: s0 }))!;
    expect(a.prims.map((p) => p.key)).toEqual(b.prims.map((p) => p.key));
    const ticks = (x: typeof a) => x.prims.filter((p) => /^(g|t):y2?:/.test(p.key)).map((p) => JSON.stringify(p));
    expect(ticks(a)).toEqual(ticks(b));
    const bar = (x: typeof a) => (x.prims.find((p) => p.key === "b:Mon:Volume") as any).rect.h;
    expect(bar(a)).toBeGreaterThan(bar(b));
  });
  test("the page's chart fence reaches the core: a mixed bar + line fence draws the same through buildChart", () => {
    const d = Bun.YAML.parse("kind: bar\nx: [Q1, Q2, Q3]\ny2: { label: Margin }\nseries:\n  - { name: Revenue, data: [120, 150, 90] }\n  - { name: Margin, kind: line, axis: y2, data: [12, 18, 9] }\n");
    const lg = chartFrom(d)!;
    const b = buildChart(lg.spec, lg.values, rect(640), at(640));
    expect(b.prims.some((p) => p.key === "l:Margin")).toBe(true);
    expect(readModel(lg.spec, lg.values)!.layers.map((l) => [l.kind, l.series])).toEqual([["bar", [0]], ["line", [1]]]);
  });
});

describe("scales and paint order", () => {
  test("band, time, linear, colour", () => {
    expect(bandScale(["a", "b"]).at(1)).toBe(0.75);
    expect(timeScale(0, 1000).at(500)).toBe(0.5);
    expect(linearScale(0, 93, 5).ticks.at(-1)).toBeGreaterThanOrEqual(93);
    const c = colourScale(0, 10, 5);
    expect([c.cls(10), c.cls(0), c.cls(5)]).toEqual(["xy-hp19", "xy-hn19", "xy-hp0"]);
  });
  test("byZ sorts by z, then series, then emit order", () => {
    expect(byZ([{ z: 20, s: 0, v: "l0" }, { z: 10, s: 1, v: "b1" }, { z: 10, s: 0, v: "b0" }, { z: 20, s: 0, v: "m0" }]).map((t) => t.v)).toEqual(["b0", "b1", "l0", "m0"]);
  });
});

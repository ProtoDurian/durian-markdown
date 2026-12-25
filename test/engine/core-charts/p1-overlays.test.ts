// P1 (B25, design 2b): overlays on the cartesian coordinate system, written as a `layers:` list (opts.layers; the fence reader is P8's).
// Each row of design 2b that is cartesian and not a kinds chart: bars, lines, areas, points and floating bars on a band or time x;
// candles with an average line, volume bars on y2 and a band; a scatter with a trend line and another scatter; a bubble with points.
// Every overlay draws all its layers, keeps keys unique (`L<n>:` for layer n >= 1), fits one set of scales to every layer, paints in
// the contract's order, and a step that switches a layer between bar and line, or takes a layer away, leaves the scales where they were.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { coreBuild, ported } from "../../../src/engine/charts/core/build";
import type { ChartSpec, Prim } from "../../../src/engine/types";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const spec = (kind: string, series: [string, number[]][], layers: unknown[], opts: Record<string, string> = {}, x: string[] = DAYS): ChartSpec =>
  ({ kind: kind as any, title: "", unit: null, x, series: series.map(([name, values]) => ({ name, role: null, values })), flags: [], opts: { ...opts, layers: JSON.stringify(layers) } });
const at = (w: number, extra: Record<string, unknown> = {}) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, ...extra } as any; };
const rect = (w: number) => ({ x: 0, y: 0, w, h: w < 480 ? 300 : 340 });
const build = (s: ChartSpec, w = 1000, extra: Record<string, unknown> = {}) => coreBuild(s, s.series.map((x) => x.values), rect(w), at(w, extra))!;
const keys = (ps: Prim[]) => ps.map((p) => p.key);
const nums = (p: Prim): number[] => {
  switch (p.k) {
    case "text": case "chip": case "dot": return [p.x, p.y];
    case "rect": case "box": return [p.rect.x, p.rect.y, p.rect.w, p.rect.h];
    case "path": return [...(p.d.match(/-?\d+\.?\d*(?:e-?\d+)?/g) ?? [])].map(Number);
    default: return [];
  }
};
/** the y tick words a chart shows (the value scale) */
const ticks = (ps: Prim[], axis = "y") => ps.filter((p) => p.key.startsWith(`t:${axis}:`)).map((p) => (p as Extract<Prim, { k: "text" }>).lines[0]);

const CANDLES = [100, 108, 98, 105, 105, 110, 101, 102, 102, 104, 95, 96, 96, 103, 94, 101, 101, 109, 100, 108];
const OVERLAYS: [string, ChartSpec, string[]][] = [
  ["bars + line + area + points + floating bars (band x)",
    spec("bar", [["Plan", [10, 12, 14, 16, 18]], ["Actual", [9, 13, 15, 14, 20]], ["Trend", [8, 11, 13, 15, 17]], ["Forecast", [11, 12, 15, 17, 21]], ["Range", [5, 9, 6, 10, 8, 13, 9, 14, 12, 19]]],
      [{ kind: "bar", series: [0] }, { kind: "line", series: [1] }, { kind: "area", series: [2] }, { kind: "scatter", series: [3] }, { kind: "bar", series: [4] }], { "s4.range": "1" }),
    ["b:Mon:Plan", "L1:l:Actual", "L2:a:Trend", "L3:p:Forecast:0", "L4:b:Mon:Range"]],
  ["bars + line on a time axis",
    spec("bar", [["Signups", [3, 5, 2, 8]], ["Rate", [0.2, 0.4, 0.3, 0.5]]], [{ kind: "bar", series: [0] }, { kind: "line", series: [1], axis: "y2" }], { "x.scale": "time", tz: "UTC", "y2.format": "percent" }, ["2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06"]),
    ["b:2026-11-02:Signups", "L1:l:Rate"]],
  ["candles + average line + volume bars on y2 + a band",
    spec("candlestick", [["Price", CANDLES], ["3-day average", [NaN, NaN, 103, 101, 102]], ["Volume", [12000, 9000, 15000, 7000, 11000]], ["Range", [97, 106, 99, 109, 95, 105, 94, 104, 98, 110]]],
      [{ kind: "candlestick", series: [0] }, { kind: "line", series: [1] }, { kind: "bar", series: [2], axis: "y2" }, { kind: "area", series: [3] }], { "s3.range": "1", "y2.label": "Volume" }),
    ["c:Mon", "w:Fri", "L1:l:3-day_average", "L2:b:Mon:Volume", "L3:a:Range"]],
  ["scatter + trend line + another scatter",
    spec("scatter", [["Runs", [1, 12, 3, 35, 10, 120, 30, 340]], ["Trend", [0, 0, 30, 360]], ["Cached", [2, 5, 8, 30, 20, 90]]],
      [{ kind: "scatter", series: [0] }, { kind: "line", series: [1] }, { kind: "scatter", series: [2] }], {}, []),
    ["p:Runs:0", "L1:l:Trend", "L2:p:Cached:2"]],
  ["bubble + points",
    spec("bubble", [["Templates", [3, 8, 120, 6, 14, 480, 9, 30, 60]], ["Targets", [4, 10, 8, 20]]], [{ kind: "bubble", series: [0] }, { kind: "scatter", series: [1] }], {}, []),
    ["p:Templates:1", "L1:p:Targets:1"]],
];

describe("design 2b overlays on cartesian", () => {
  for (const [name, s, want] of OVERLAYS) for (const w of [1000, 358]) {
    test(`${name} at ${w}`, () => {
      expect(ported(s)).toBe(true);
      const b = build(s, w);
      const ks = keys(b.prims);
      for (const k of want) expect(ks).toContain(k);
      expect(new Set(ks).size).toBe(ks.length);
      expect(new Set(b.marks.map((m) => m.key)).size).toBe(b.marks.length);
      for (const p of b.prims) for (const v of nums(p)) expect(Number.isFinite(v)).toBe(true);
      for (const m of b.marks) { expect(m.rect.x).toBeGreaterThanOrEqual(-8); expect(m.rect.x + m.rect.w).toBeLessThanOrEqual(w + 8); }
    });
  }

  test("one scale fits every layer: the floating bars' top (19) and the points (21) are under the top tick", () => {
    const b = build(OVERLAYS[0][1]);
    expect(Math.max(...ticks(b.prims).map(Number))).toBeGreaterThanOrEqual(21);
  });
  test("paint order: bars, then candles, then lines and areas, then points (contract z 10, 15, 20, 30)", () => {
    const c = keys(build(OVERLAYS[2][1]).prims);
    expect(c.indexOf("L2:b:Mon:Volume")).toBeLessThan(c.indexOf("c:Mon"));
    expect(c.indexOf("c:Fri")).toBeLessThan(c.indexOf("L1:l:3-day_average"));
    const a = keys(build(OVERLAYS[0][1]).prims);
    expect(a.indexOf("L4:b:Fri:Range")).toBeLessThan(a.indexOf("L1:l:Actual"));
    expect(a.indexOf("L2:a:Trend")).toBeLessThan(a.indexOf("L3:p:Forecast:0"));
  });
  test("volume bars on y2 start at 0 there; the candles' axis does not take 0 in", () => {
    const b = build(OVERLAYS[2][1]);
    expect(ticks(b.prims, "y2")[0]).toBe("0");
    expect(Number(ticks(b.prims)[0])).toBeGreaterThan(50);
  });
  test("each category's popover lists every layer there, in series order", () => {
    const b = build(OVERLAYS[0][1]), mon = b.marks.find((m) => m.key === "cat:Mon")!;
    expect(mon.text!.split("\n").map((l) => l.split(":")[0])).toEqual(["Plan", "Actual", "Trend", "Forecast", "Range"]);
    const c = build(OVERLAYS[2][1]).marks.find((m) => m.key === "cat:Wed")!;
    expect(c.text).toBe("Open: 102\nHigh: 104\nLow: 95\nClose: 96\n3-day average: 103\nVolume: 15,000\nRange: 95 to 105");
  });
  test("a trend line over a scatter sits at its x on the number axis, and says (x, y)", () => {
    const b = build(OVERLAYS[3][1]);
    const line = b.prims.find((p) => p.key === "L1:l:Trend") as Extract<Prim, { k: "path" }>;
    const first = b.prims.find((p) => p.key === "p:Runs:0") as Extract<Prim, { k: "dot" }>;
    expect(nums(line)[0]).toBeLessThan(first.x); // x = 0 is left of x = 1
    expect(b.marks.find((m) => m.key === "L1:pt:Trend:1")!.text).toBe("(30, 360)");
  });
  test("a band (an area with a low end) is filled between its low and high lines, not down to 0", () => {
    const b = build(OVERLAYS[2][1]), band = b.prims.find((p) => p.key === "L3:a:Range") as Extract<Prim, { k: "path" }>;
    const ys = nums(band).filter((_, i) => i % 2 === 1);
    const zeroY = (b.prims.find((p) => p.key === "axis:base") as Extract<Prim, { k: "path" }>);
    expect(Math.max(...ys)).toBeLessThan(nums(zeroY)[1] - 5);
  });
});

describe("steps", () => {
  const two = (k0: string, off = false) => spec("bar", [["Revenue", [120, 150, 90, 200, 170]], ["Cost", [80, 95, 70, 110, 120]]],
    [{ kind: k0, series: [0] }, { kind: "line", series: [1], ...(off ? { opts: { off: "1" } } : {}) }]);
  const max = [[130, 160, 100, 210, 180], [90, 100, 80, 120, 130]];
  test("a step that switches a layer from bar to line: the scales and the frame stay; bars leave, a line comes in at their tops' places", () => {
    const a = build(two("bar"), 1000, { max }), b = build(two("line"), 1000, { max });
    const frame = (ps: Prim[]) => JSON.stringify(ps.filter((p) => /^(g|t|axis|c):/.test(p.key)));
    expect(frame(b.prims)).toBe(frame(a.prims));
    expect(keys(a.prims)).toContain("b:Mon:Revenue");
    expect(keys(b.prims)).not.toContain("b:Mon:Revenue");
    expect(keys(b.prims)).toContain("l:Revenue");
    expect(b.marks.map((m) => m.key)).toEqual(a.marks.map((m) => m.key));
    // the line's point on Mon is the bar's top
    const bar = a.prims.find((p) => p.key === "b:Mon:Revenue") as Extract<Prim, { k: "rect" }>;
    const line = b.prims.find((p) => p.key === "l:Revenue") as Extract<Prim, { k: "path" }>;
    expect(Math.abs(nums(line)[1] - bar.rect.y)).toBeLessThan(0.02);
  });
  test("a step that takes a layer away (off): it draws nothing and nothing else moves", () => {
    const on = build(two("bar"), 1000, { max }), off = build(two("bar", true), 1000, { max });
    expect(keys(off.prims).some((k) => k.startsWith("L1:"))).toBe(false);
    expect(ticks(off.prims)).toEqual(ticks(on.prims));
    const bars = (ps: Prim[]) => JSON.stringify(ps.filter((p) => p.key.startsWith("b:")));
    expect(bars(off.prims)).toBe(bars(on.prims));
  });
  test("hiding a series keeps the scales still (design 3)", () => {
    const s = two("bar"), h = { ...s, opts: { ...s.opts, hidden: "0" } };
    expect(ticks(build(h).prims)).toEqual(ticks(build(s).prims));
  });
});

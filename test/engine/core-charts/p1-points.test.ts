// P1 (B25): scatter, bubble and candlestick draw through the core exactly as 0.10.0's buildPoints and buildCandles did (old syntax),
// at two widths, still and in a story (ChartCtx.max), with a hidden series. The one change: a candle category's popover mark is of
// kind "bar" (the core's one category mark), not "candle"; no style or test reads that kind. And a hidden line on a candlestick chart
// leaves the category's popover (as on a bar chart).
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { buildCandles, buildPoints } from "../../../src/engine/charts/xy/others";
import { coreBuild, ported } from "../../../src/engine/charts/core/build";
import { layersOf } from "../../../src/engine/charts/core/read";
import { cartesianLegendRoom, FIXED_FROM } from "../../../src/engine/charts/core/legend";
import { readXy } from "../../../src/engine/charts/xy/model";
import type { ChartSpec } from "../../../src/engine/types";

const spec = (kind: string, series: [string, number[]][], opts: Record<string, string> = {}, x: string[] = []): ChartSpec =>
  ({ kind: kind as any, title: "", unit: null, x, series: series.map(([name, values]) => ({ name, role: null, values })), flags: [], opts });
const at = (w: number, extra: Record<string, unknown> = {}) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, ...extra } as any; };
const rect = (w: number) => ({ x: 0, y: 0, w, h: w < 480 ? 300 : 340 });
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const CANDLES = [100, 108, 98, 105, 105, 110, 101, 102, 102, 104, 95, 96, 96, 103, 94, 101, 101, 109, 100, 108];

const CASES: [string, ChartSpec, "points" | "candles"][] = [
  ["scatter", spec("scatter", [["init calls", [0, 40, 1, 92, 2, 139, 3, 190, 4, 236, 5, 288]]], { "x.label": "answers", "y.label": "bytes" }), "points"],
  ["scatter, two series", spec("scatter", [["a", [0, 40, 1, 92, 2, 139]], ["b", [1, 20, 2, 60, 4, 30]]], { "s1.marker": "square" }), "points"],
  ["scatter on log scales", spec("scatter", [["runs", [1, 12, 3, 35, 10, 120, 30, 340, 100, 1200, 300, 3500]]], { "x.scale": "log", "y.scale": "log" }), "points"],
  ["scatter, money y, x bounds", spec("scatter", [["a", [0, 4, 10, 9, 20, 2]]], { "x.min": "0", "x.max": "30", "y.format": "money" }), "points"],
  ["bubble", spec("bubble", [["templates", [3, 8, 120, 6, 14, 480, 9, 30, 60, 12, 41, 900, 15, 52, 240]]]), "points"],
  ["bubble, two series", spec("bubble", [["a", [3, 8, 120, 6, 14, 480]], ["b", [9, 30, 60, 12, 41, 900]]]), "points"],
  ["candlestick", spec("candlestick", [["price", CANDLES]], { "y.min": "90" }, DAYS), "candles"],
  ["candlestick + average", spec("candlestick", [["price", CANDLES], ["avg", [NaN, NaN, 103, 101, 102]]], { "s1.kind": "line", "s1.tone": "c6" }, DAYS), "candles"],
  ["candlestick + 2 lines, y2", spec("candlestick", [["price", CANDLES], ["avg", [104, 103, 103, 101, 102]], ["volume", [12, 9, 15, 7, 11]]], { "s1.kind": "line", "s2.kind": "line", "s2.axis": "y2", "y2.label": "Volume" }, DAYS), "candles"],
  ["candlestick, a gap", spec("candlestick", [["price", [...CANDLES.slice(0, 8), NaN, NaN, NaN, NaN, ...CANDLES.slice(12)]]], {}, DAYS), "candles"],
  ["candlestick, time axis", spec("candlestick", [["price", CANDLES]], { "x.scale": "time", tz: "UTC" }, ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"]), "candles"],
  ["candlestick + annotations", spec("candlestick", [["price", CANDLES]], { ann: JSON.stringify([{ kind: "threshold", label: "Stop loss", y: 97, tone: "bad" }, { kind: "event", label: "Earnings", from: 2 }, { kind: "range", label: "Week", from: 1, to: 3 }]) }, DAYS), "candles"],
  ["candlestick, words", spec("candlestick", [["price", CANDLES]], { "word.open": "Ouverture", "word.up": "Hausse" }, DAYS), "candles"],
];

/** rounded to 0.01 px as the golden check does (the core clamps a category mark to the plot: the same place up to 1e-13 px) */
const r2 = (v: unknown): unknown => (typeof v === "number" ? Math.round(v * 100) / 100 : Array.isArray(v) ? v.map(r2) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r2(x)])) : v);
const normal = (b: unknown) => r2(JSON.parse(JSON.stringify(b).replaceAll('"kind":"candle"', '"kind":"bar"')));

describe("old syntax through the core draws exactly as 0.10.0", () => {
  for (const [name, s, how] of CASES) for (const w of [1000, 358]) for (const moving of [false, true]) for (const hide of [false, true]) {
    if (hide && s.series.length < 2) continue;
    test(`${name} at ${w}${moving ? ", in a story" : ""}${hide ? ", series 1 hidden" : ""}`, () => {
      const sp = hide ? { ...s, opts: { ...s.opts, hidden: "1" } } : s;
      expect(ported(sp)).toBe(true);
      const values = sp.series.map((x) => x.values);
      const ctx = at(w, moving ? { max: values.map((r) => r.map((v) => v * 1.5)) } : {});
      const built = coreBuild(sp, values, rect(w), ctx);
      expect(built).not.toBeNull();
      // 0.11.0, on purpose (pass 19, lane tags): a band of event tags above the plot grows the chart by its height (the plot keeps its size):
      // compared with the old drawing of the grown chart
      const { h: grownH, ...core } = built!, R = grownH ? { ...rect(w), h: grownH } : rect(w);
      // 0.11.0, on purpose (pass 19, M6): a legend that wraps on a phone gives each row a 44 px slot, so the plot starts lower; the same chart then is not the 0.10.0 one
      // (the rows of buttons, "Show all" included: its room is kept from the start)
      const room = cartesianLegendRoom(readXy(sp, values), rect(w), ctx, { off: false, at: "auto", hidden: [] });
      const rowsAt = [...new Set([...room.items.filter((it) => it.i < FIXED_FROM).map((it) => it.rect.y), ...(room.all ? [room.all.y] : [])])].sort((a, b) => a - b);
      if (w < 480 && rowsAt.length > 1) { for (let i = 1; i < rowsAt.length; i++) expect(rowsAt[i] - rowsAt[i - 1]).toBeGreaterThanOrEqual(44 - 0.01); return; }
      const old = (how === "points" ? buildPoints : buildCandles)(sp, values, R, ctx);
      // better on purpose: a hidden line on a candlestick chart leaves the category popover too (0.10.0 still listed it; bar charts do not)
      if (hide && how === "candles") for (const m of old.marks) if (m.text) m.text = m.text.split("\n").filter((l) => !l.startsWith(`${sp.series[1].name}: `)).join("\n");
      const drop = (b: { prims: { key: string }[]; marks: { key: string }[] }) => ({ prims: b.prims.filter((x) => !x.key.startsWith("key:all")), marks: b.marks.filter((x) => !x.key.startsWith("key:all")) });
      // 0.12.0, on purpose (pass 21g, Kirin's look review): a chart with a drawn line or area gives each category card a guide x (the thin hover line); 0.10.0 had none
      // 0.12.0, on purpose (pass 21g, second look round): the card of a mark also carries its numbers as rows (a colour dot, the name, the value: `rows`, and
      // `lead`); the words (title, meta, text) it had in 0.10.0 are unchanged and are what is compared. Only these on-purpose fields are stripped, from both sides
      // (the legacy builder, which the old syntax still shares with the core's candle cards, now writes the rows too).
      for (const m of old.marks as { rows?: unknown; lead?: unknown }[]) { delete m.rows; delete m.lead; }
      const unguided = { ...core, marks: core.marks.map(({ guide: _g, rows: _r, lead: _l, ...mk }: { guide?: number; rows?: unknown; lead?: unknown }) => mk) };
      if (!hide) { expect(JSON.stringify(r2(unguided))).toBe(JSON.stringify(normal(old))); return; }
      // 0.11.0, hidden: the legend adds "Show all" (P6), and the scales stay still (design 3: the hidden series still counts for them;
      // 0.10.0 refitted the axis). The same things are drawn as 0.10.0 drew; the value ticks are those of the chart with nothing hidden.
      expect(core!.marks.some((m) => m.key === "key:all")).toBe(true);
      const keys = (b: { prims: { key: string }[]; marks: { key: string }[] }) => [...b.prims.map((p) => p.key), ...b.marks.map((m) => m.key)];
      const ticks = (b: { prims: { key: string }[] }) => b.prims.map((p) => p.key).filter((k) => /^(t:y|t:y2|t:x):/.test(k));
      expect(keys(drop(core!)).filter((k) => !/^(g|t):/.test(k))).toEqual(keys(old).filter((k) => !/^(g|t):/.test(k)));
      expect(ticks(core!)).toEqual(ticks(coreBuild(s, values, rect(w), ctx)!));
    });
  }
});

describe("layers and keys", () => {
  test("candlestick + a line series: a candle layer and a line layer (design 5b)", () => {
    expect(layersOf(CASES[7][1]).map((l) => [l.kind, l.series])).toEqual([["candlestick", [0]], ["line", [1]]]);
  });
  test("keys stay today's: p:<series>:<n>, c:<category>, w:<category>, l:<series>, cat:<category>", () => {
    const s = CASES[7][1], b = coreBuild(s, s.series.map((x) => x.values), rect(1000), at(1000))!;
    const keys = b.prims.map((p) => p.key);
    for (const k of ["c:Mon", "w:Fri", "l:avg", "key:1"]) expect(keys.some((x) => x === k || x.startsWith(k + ":"))).toBe(true);
    expect(b.marks.filter((m) => m.key.startsWith("cat:")).map((m) => m.text)[2]).toBe("Open: 102\nHigh: 104\nLow: 95\nClose: 96\navg: 103");
    const p = CASES[0][1], pb = coreBuild(p, p.series.map((x) => x.values), rect(1000), at(1000))!;
    expect(pb.prims.filter((x) => x.k === "dot").map((x) => x.key)).toEqual(["p:init-calls:0", "p:init-calls:1", "p:init-calls:2", "p:init-calls:3", "p:init-calls:4", "p:init-calls:5"].map((k) => k.replace("init-calls", pb.prims.find((x) => x.k === "dot")!.key.split(":")[1])));
  });
  test("the line over the candles paints after them (a moving average stays on top)", () => {
    const s = CASES[7][1], keys = coreBuild(s, s.series.map((x) => x.values), rect(1000), at(1000))!.prims.map((p) => p.key);
    expect(keys.indexOf("l:avg")).toBeGreaterThan(keys.indexOf("c:Fri"));
  });
  test("a bubble's size and the size key use the story's largest size: nothing jumps between steps", () => {
    const s = CASES[4][1], v = s.series.map((x) => x.values);
    const max = [v[0].map((x, j) => (j % 3 === 2 ? x * 4 : x))];
    const b = coreBuild(s, v, rect(1000), at(1000, { max }))!;
    const key = b.prims.find((p) => p.key === "key:1000:t") as any;
    expect(key.lines[0]).toBe("Size: 60 to 3,600");
    const big = b.prims.find((p) => p.key.endsWith(":3") && p.k === "dot") as any;
    expect(big.r).toBeLessThan(4 + 20 * Math.sqrt(900 / 900));
  });
});

describe("annotations on a number x (0.11.0: a scatter draws them through the core)", () => {
  test("an x line sits at its value, where a point of that x sits; a band spans its two values", () => {
    const s = spec("scatter", [["runs", [0, 40, 1, 92, 2, 139, 3, 190, 4, 236, 5, 288]]], { ann: JSON.stringify([{ kind: "event", label: "Cache on", from: 3 }, { kind: "range", label: "Warm-up", from: 1, to: 2 }, { kind: "threshold", label: "Budget", y: 200 }]) });
    const b = coreBuild(s, s.series.map((x) => x.values), rect(1000), at(1000))!;
    const dot = b.prims.find((p) => p.key === "p:runs:3") as any, line = b.prims.find((p) => p.key === "ann:0:l") as any;
    expect(Number(/^M([\d.]+)/.exec(line.d)![1])).toBeCloseTo(dot.x, 1);
    const band = b.prims.find((p) => p.key === "ann:1:r") as any, d1 = b.prims.find((p) => p.key === "p:runs:1") as any, d2 = b.prims.find((p) => p.key === "p:runs:2") as any;
    expect(band.rect.x).toBeCloseTo(d1.x, 1);
    expect(band.rect.x + band.rect.w).toBeCloseTo(d2.x, 1);
    expect(b.marks.some((m) => m.key === "ann:2")).toBe(true);
  });
});

// B25 lane P6: the one legend. buildLegend (top, bottom, right, off, "Show all", fixed items, ramp), the item ids and the writer's names,
// the cartesian legend (unchanged without opts, `legend: off` and "Show all" with them), and the 44 px tap pads.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { buildLegend, cartesianLegend, cartesianLegendRoom, hiddenIds, itemsOfCategories, FIXED_FROM, legendAt, rampKey, SHOW_ALL } from "../../../src/engine/charts/core/legend";
import { colourScale } from "../../../src/engine/charts/core/scales";
import { legendNames, startHidden } from "../../../src/engine/charts/legend-state";
import { tapPads, TAP_PX } from "../../../src/engine/charts/marks";
import { readXy } from "../../../src/engine/charts/xy/model";
import { coreBuild } from "../../../src/engine/charts/core/build";
import type { LegendItem, LegendOpts } from "../../../src/engine/charts/core/types";
import type { ChartSpec } from "../../../src/engine/types";

const ctx = (w: number) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure } as any; };
const OPTS: LegendOpts = { off: false, at: "auto", hidden: [] };
const item = (i: number, label: string, extra: Partial<LegendItem> = {}): LegendItem => ({ i, label, role: `c${i + 1}`, shape: "bar", line: "solid", marker: "", hidden: false, ...extra });
const spec = (kind: string, series: [string, number[]][], opts: Record<string, string> = {}, x = ["Mon", "Tue", "Wed"]): ChartSpec =>
  ({ kind: kind as any, title: "", unit: null, x, series: series.map(([name, values]) => ({ name, role: null, values })), flags: [], opts });
const R = { x: 10, y: 20, w: 358, h: 300 };

describe("buildLegend", () => {
  const items = [item(0, "North"), item(1, "South"), item(2, "East"), item(3, "West")];
  test("top: placed in rect, one button mark per item, series = the item id, room = rows", () => {
    const o = buildLegend({ items, rect: R, ctx: ctx(358), opts: OPTS });
    expect(o.marks.map((m) => m.series)).toEqual([0, 1, 2, 3]);
    expect(o.marks.every((m) => m.kind === "key" && m.rect.x >= R.x && m.rect.y >= R.y && m.rect.x + m.rect.w <= R.x + R.w + 0.01)).toBe(true);
    expect(o.h).toBeGreaterThan(0); expect(o.h % 18).toBe(0);
    expect(o.w).toBe(R.w);
  });
  test("bottom: at the foot of rect; right: a column at its right edge, no height taken", () => {
    const b = buildLegend({ items, rect: R, ctx: ctx(1000), opts: { ...OPTS, at: "bottom" } });
    expect(b.marks.every((m) => m.rect.y >= R.y + R.h - b.h - 0.01 && m.rect.y + m.rect.h <= R.y + R.h + 0.01)).toBe(true);
    const r = buildLegend({ items, rect: R, ctx: ctx(1000), opts: { ...OPTS, at: "right" } });
    expect(r.h).toBe(0); expect(r.w).toBeGreaterThan(40);
    expect(new Set(r.marks.map((m) => m.rect.x)).size).toBe(1); // one column
    expect(r.marks.every((m) => m.rect.x + m.rect.w <= R.x + R.w + 0.01)).toBe(true);
    expect(legendAt({ at: "auto" })).toBe("top"); expect(legendAt({ at: "right" })).toBe("right");
  });
  test("off draws nothing and takes no room", () => {
    const o = buildLegend({ items, rect: R, ctx: ctx(358), opts: { ...OPTS, off: true } });
    expect(o).toEqual({ prims: [], marks: [], h: 0, w: 0 });
  });
  test("a hidden item is struck and 'Show all' ends the list", () => {
    const o = buildLegend({ items: [item(0, "A"), item(1, "B", { hidden: true })], rect: R, ctx: ctx(1000), opts: OPTS });
    expect(o.prims.some((p) => (p as any).cls?.includes("xy-off"))).toBe(true);
    const last = o.marks[o.marks.length - 1];
    expect(last.series).toBe(SHOW_ALL); expect(last.title).toBe("Show all");
    expect(buildLegend({ items: [item(0, "A"), item(1, "B")], rect: R, ctx: ctx(1000), opts: OPTS }).marks.some((m) => m.series === SHOW_ALL)).toBe(false);
  });
  test("a fixed item (id >= FIXED_FROM) is drawn, never a button", () => {
    const o = buildLegend({ items: [item(0, "A"), item(FIXED_FROM, "Size", { shape: "size" })], rect: R, ctx: ctx(1000), opts: OPTS });
    expect(o.marks.map((m) => m.series)).toEqual([0]);
    expect(o.prims.some((p) => p.key.startsWith("key:1000"))).toBe(true);
  });
  test("a long word is cut to fit; category items key as key:c<i>", () => {
    const o = buildLegend({ items: itemsOfCategories({ opts: {} }, ["A very very very very very very long category name that cannot fit a phone row", "B"], []), rect: { ...R, w: 200 }, ctx: ctx(358), opts: OPTS });
    expect(o.marks[0].key).toBe("key:c0");
    const t = o.prims.find((p) => p.k === "text" && p.key === "key:c0:t") as any;
    expect(t.lines[0].endsWith("...")).toBe(true);
    expect(o.marks.every((m) => m.rect.x + m.rect.w <= 200 + R.x + 0.01)).toBe(true);
  });
  test("a colour ramp is a key: swatches and words, no buttons", () => {
    const o = buildLegend({ items: [], rect: R, ctx: ctx(358), opts: OPTS, ramp: colourScale(0, 10), rampWords: ["0", "10"] });
    expect(o.marks).toEqual([]); expect(o.h).toBe(18);
    expect(o.prims.filter((p) => p.k === "rect").length).toBe(20);
    expect(rampKey(colourScale(0, 10), R, ctx(358)).h).toBe(18);
  });
});

describe("item ids and the writer's names", () => {
  test("hiddenIds reads opts.hidden", () => {
    expect([...hiddenIds({ hidden: "0, 2" })]).toEqual([0, 2]); expect([...hiddenIds({})]).toEqual([]); expect([...hiddenIds({ hidden: "x,-1,1" })]).toEqual([1]);
  });
  test("series charts name series; round charts name categories; a waterfall names rise, fall, total", () => {
    const bar = spec("bar", [["Revenue", [1, 2, 3]], ["Fees", [1, 1, 1]], ["Volume", [5, 6, 7]]]);
    expect(legendNames(bar)).toEqual(["Revenue", "Fees", "Volume"]);
    expect(startHidden(bar, ["volume", "Fees", "Nope"])).toEqual([2, 1]);
    const pie = spec("pie", [["Share", [1, 2, 3]]]);
    expect(startHidden(pie, ["Tue"])).toEqual([1]);
    expect(startHidden(spec("waterfall", []), ["Fall", "total"])).toEqual([1, 2]);
    expect(startHidden(bar, undefined)).toEqual([]);
  });
  test("kinds read their View: funnel stages, tree groups at depth 1", () => {
    const f = spec("funnel", [], { view: JSON.stringify({ kind: "funnel", stages: [{ name: "Visit" }, { name: "Buy" }] }) });
    expect(startHidden(f, ["Buy"])).toEqual([1]);
    const t = spec("treemap", [], { view: JSON.stringify({ kind: "treemap", nodes: [{ name: "root", depth: 0 }, { name: "A", depth: 1 }, { name: "a1", depth: 2 }, { name: "B", depth: 1 }] }) });
    expect(legendNames(t)).toEqual(["A", "B"]); expect(startHidden(t, ["B"])).toEqual([1]);
  });
});

describe("the cartesian legend", () => {
  const s = spec("bar", [["a", [3, 5, 2]], ["b", [4, 1, 6]]]);
  const m = (hidden: string) => readXy({ ...s, opts: hidden ? { hidden } : {} }, s.series.map((x) => x.values));
  test("without opts it is the xy key as before (no 'Show all', same marks)", () => {
    const c = ctx(1000), mm = m("0"), room = cartesianLegendRoom(mm, R, c);
    const o = cartesianLegend(mm, room, R);
    expect(o.marks.map((k) => k.series)).toEqual([0, 1]);
  });
  test("with opts: 'Show all' joins a hidden chart's legend; nothing hidden, nothing added; off is no room", () => {
    const c = ctx(1000), mm = m("0"), room = cartesianLegendRoom(mm, R, c, OPTS);
    const o = cartesianLegend(mm, room, R, OPTS);
    expect(o.marks.map((k) => k.series)).toEqual([0, 1, SHOW_ALL]);
    expect(o.prims.some((p) => p.key === "key:all:t")).toBe(true);
    const m0 = m(""), o0 = cartesianLegend(m0, cartesianLegendRoom(m0, R, c, OPTS), R, OPTS);
    expect(o0.marks.map((k) => k.series)).toEqual([0, 1]);
    const off = cartesianLegend(mm, cartesianLegendRoom(mm, R, c, { ...OPTS, off: true }), R, { ...OPTS, off: true });
    expect(off.marks).toEqual([]); expect(off.h).toBe(0);
  });
  test("'Show all' wraps to a new row at 358 px when the keys fill the row", () => {
    const names = ["Alpha team", "Bravo team", "Charlie team"], sp = spec("bar", names.map((n) => [n, [1, 2, 3]] as [string, number[]]), { hidden: "1" });
    const mm = readXy(sp, sp.series.map((x) => x.values)), c = ctx(358);
    const room = cartesianLegendRoom(mm, { ...R, w: 300 }, c, OPTS), o = cartesianLegend(mm, room, { ...R, w: 300 }, OPTS);
    const all = o.marks[o.marks.length - 1];
    expect(all.series).toBe(SHOW_ALL); expect(all.rect.x + all.rect.w).toBeLessThanOrEqual(R.x + 300 + 0.01);
    expect(all.rect.y + all.rect.h).toBeLessThanOrEqual(R.y + room.h + 0.01);
  });
});

describe("the 44 px tap area (tapPads: the reach of a button between its neighbours)", () => {
  const k = (x: number, y: number, w: number, h: number) => ({ key: `k${x}${y}`, kind: "key", rect: { x, y, w, h }, title: "t", series: 0 }) as any;
  test("a lone row reaches (44 - h) / 2 up and down", () => {
    const p = tapPads([k(0, 20, 80, 18), k(80, 20, 80, 18)]);
    expect(p[0].up).toBe((TAP_PX - 18) / 2); expect(p[0].down).toBe((TAP_PX - 18) / 2);
  });
  test("two rows 18 px apart cannot both reach 44 (so a phone's wrapped legend does not draw them like that: see p19-r2-legend.test.ts)", () => {
    const p = tapPads([k(0, 20, 80, 18), k(0, 38, 80, 18)]);
    expect(p[0].down).toBe(0); expect(p[1].up).toBe(0);
    expect(18 + p[0].up + p[0].down).toBeLessThan(TAP_PX); // the old test called this correct; it is the 18 to 31 px height of M6
  });
  test("two rows in 44 px slots: each button reaches 44 px, and no two taps share a pixel", () => {
    const p = tapPads([k(0, 13, 80, 18), k(0, 57, 80, 18)], 100);
    for (const q of p) expect(18 + q.up + q.down).toBe(TAP_PX);
    expect(p[0].down).toBe(p[1].up); // they meet in the middle of the gap
  });
  test("a real wrapped legend on a phone (6 series at 358): every button is 44 px tall", () => {
    const names = ["Alpha team", "Bravo team", "Charlie team", "Delta team", "Echo team", "Foxtrot team"], sp = spec("bar", names.map((n) => [n, [1, 2, 3]] as [string, number[]]));
    const mm = readXy(sp, sp.series.map((x) => x.values)), c = ctx(358), room = cartesianLegendRoom(mm, { ...R, w: 340 }, c, OPTS), o = cartesianLegend(mm, room, { ...R, w: 340 }, OPTS);
    expect(new Set(o.marks.map((m) => m.rect.y)).size).toBeGreaterThan(1);
    const p = tapPads(o.marks as any, 340);
    o.marks.forEach((m, i) => expect(m.rect.h + p[i].up + p[i].down).toBeGreaterThanOrEqual(TAP_PX - 0.01));
  });
});

describe("a chart through the core still draws its legend", () => {
  test("the core's key is the cartesian legend (series buttons first in the marks)", () => {
    const s = spec("bar", [["a", [3, 5, 2]], ["b", [4, 1, 6]]]);
    const b = coreBuild(s, s.series.map((x) => x.values), R, ctx(1000))!;
    expect(b.marks.filter((m) => m.kind === "key").map((m) => m.series)).toEqual([0, 1]);
  });
});

describe("the chart's box clips a tap area", () => {
  const k = (x: number, y: number, w: number, h: number) => ({ key: `k${x}${y}`, kind: "key", rect: { x, y, w, h }, title: "t", series: 0 }) as any;
  test("a legend at the top edge lends its upward reach to the bottom; one at the foot lends the other way", () => {
    expect(tapPads([k(0, 0, 80, 18)])).toEqual([{ up: 0, down: 26 }]);
    expect(tapPads([k(0, 282, 80, 18)], 300)).toEqual([{ up: 26, down: 0 }]);
    expect(tapPads([k(0, 100, 80, 18)], 300)).toEqual([{ up: 13, down: 13 }]);
  });
});

describe("hiding never moves the plot", () => {
  test("the legend takes the same room hidden or not, at 358 and 1000 (cartesian and generic)", () => {
    const names = ["Alpha team", "Bravo team", "Charlie team"];
    for (const w of [358, 1000]) for (const width of [300, 358]) {
      const sp = (h: string) => spec("bar", names.map((n) => [n, [1, 2, 3]] as [string, number[]]), h ? { hidden: h } : {});
      const room = (h: string) => { const s = sp(h); return cartesianLegendRoom(readXy(s, s.series.map((x) => x.values)), { ...R, w: width }, ctx(w), OPTS).h; };
      expect(room("1")).toBe(room(""));
      const gen = (hidden: boolean) => buildLegend({ items: names.map((n, i) => item(i, n, { hidden: hidden && i === 1 })), rect: { ...R, w: width }, ctx: ctx(w), opts: OPTS }).h;
      expect(gen(true)).toBe(gen(false));
    }
  });
});

describe("the cartesian legend at the bottom or the right", () => {
  const s = spec("bar", [["a", [3, 5, 2]], ["b", [4, 1, 6]]]), mm = readXy(s, s.series.map((x) => x.values));
  test("bottom: the frame loses the legend's rows; the legend sits at the foot; h stays 0 (nothing above the plot)", () => {
    const o = { ...OPTS, at: "bottom" as const }, room = cartesianLegendRoom(mm, R, ctx(1000), o), leg = cartesianLegend(mm, room, R, o);
    expect(room.h).toBe(0); expect(room.frame!.h).toBeLessThan(R.h); expect(room.frame!.w).toBe(R.w);
    expect(leg.marks.every((k) => k.rect.y >= room.frame!.y + room.frame!.h - 0.01 && k.rect.y + k.rect.h <= R.y + R.h + 0.01)).toBe(true);
    expect(leg.marks.map((k) => k.series)).toEqual([0, 1]);
  });
  test("right: the frame loses the legend's width; the legend is a column at the right edge", () => {
    const o = { ...OPTS, at: "right" as const }, room = cartesianLegendRoom(mm, R, ctx(1000), o), leg = cartesianLegend(mm, room, R, o);
    expect(room.frame!.w).toBeLessThan(R.w); expect(room.frame!.h).toBe(R.h);
    expect(leg.marks.every((k) => k.rect.x >= R.x + room.frame!.w - 8.01)).toBe(true);
  });
  test("top (and auto) are as before: no frame change", () => {
    expect(cartesianLegendRoom(mm, R, ctx(1000), OPTS).frame).toBeUndefined();
    expect(cartesianLegendRoom(mm, R, ctx(1000), { ...OPTS, at: "top" }).frame).toBeUndefined();
  });
});

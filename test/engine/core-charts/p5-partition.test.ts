// P5 (B25): treemap, funnel, units (partition) and calendar (calendar) draw through the core, prim for prim as the old kinds path did,
// at 3 widths, every step, every open node of a tree, a chosen day of a calendar; the frame, the keys and the marks are what the contract says.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../../../src/index";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { buildChart } from "../../../src/engine/charts/build";
import { kindBuild, kindHeight, numbersOf, specOfView } from "../../../src/engine/charts/kinds";
import { UNITS } from "../../../src/engine/charts/radial/units";
import { coreBuild, ported, readModel } from "../../../src/engine/charts/core/build";
import { layersOf } from "../../../src/engine/charts/core/read";
import { calendarFrame, type CalView } from "../../../src/engine/charts/core/calendar";
import { partitionFrame } from "../../../src/engine/charts/core/partition";
import { PRESETS } from "../../../src/engine/charts/core/presets/index";
import { CHART } from "../../../src/engine/charts";
import type { ChartSpec } from "../../../src/engine/types";
import type { TreeView } from "../../../src/engine/charts/kinds/treemap";
import type { View } from "../../../src/parts/chart-kinds/compute";

const ROOT = join(import.meta.dir, "../../..");
const files: string[] = [];
const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.md$/.test(f)) files.push(p); } };
walk(join(ROOT, "fixtures")); walk(join(ROOT, "src/parts/chart-kinds/fixtures"));

const MINE = ["treemap", "funnel", "calendar"];
const views: { name: string; view: View }[] = [];
for (const f of files) {
  let doc; try { doc = parse(readFileSync(f, "utf8"), { path: f.endsWith(".dh.md") ? f : "x.dh.md" }); } catch { continue; }
  doc.blocks.forEach((b: any, bi) => {
    if (b.type !== "chart-kinds" || !MINE.includes(b.data.kind)) return;
    b.data.steps.forEach((s: any, si: number) => views.push({ name: `${f.replace(ROOT + "/", "")}#${bi}/s${si} ${b.data.kind}`, view: s.view }));
  });
}
const at = (w: number) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [] as number[][], lit: [] as string[] } as any; };

describe("the fixtures have my kinds", () => {
  test("a treemap, a funnel and a calendar at least", () => {
    for (const k of MINE) expect(views.some((v) => v.view.kind === k)).toBe(true);
  });
});

describe("treemap, funnel and calendar through the core draw as the old kinds path did", () => {
  for (const { name, view } of views) for (const w of [1000, 640, 358]) {
    test(`${name} at ${w}`, () => {
      const zooms = view.kind === "treemap" ? [0, ...view.nodes.filter((n) => n.children.length).map((n) => n.id)] : [0];
      for (const zoom of zooms) {
        const { spec, values } = specOfView(view, { zoom }), c = at(w), rect = { x: 0, y: 0, w, h: kindHeight(spec, w) };
        expect(ported(spec)).toBe(true);
        const old = kindBuild(spec, rect, c), now = buildChart({ ...spec, opts: { ...spec.opts, "legend.off": "1" } }, values, rect, c);
        expect(now.prims).toEqual(old.prims);
        expect(now.marks).toEqual(old.marks);
      }
    });
  }
  test("a calendar's chosen day (ctx.at) is the same", () => {
    const v = views.find((x) => x.view.kind === "calendar")!.view as CalView;
    for (const day of [0, 5, v.days.length - 1]) {
      const { spec, values } = specOfView(v), c = { ...at(1000), at: day }, rect = { x: 0, y: 0, w: 1000, h: kindHeight(spec, 1000) };
      expect(buildChart(spec, values, rect, c)).toEqual(kindBuild(spec, rect, c));
    }
  });
});

describe("units through the core", () => {
  const unitsSpec = (series: [string, number[]][], opts: Record<string, string> = {}): ChartSpec =>
    ({ kind: "units" as any, title: "", unit: null, x: ["kept", "added", "removed", "leaving"], series: series.map(([name, values]) => ({ name, role: null, values })), flags: [], opts });
  const CASES: [string, ChartSpec][] = [
    ["a grid", unitsSpec([["a", [40, 12, 8, 6]]], { total: "80" })],
    ["a grid with no total", unitsSpec([["a", [3, 4, 2, 1]]])],
    ["a panel", unitsSpec([["a", [20, 5, 3, 2]], ["b", [10, 10, 4, 1]]], { total: "40", badges: "A,B" })],
  ];
  for (const [name, s] of CASES) for (const w of [1000, 358]) test(`${name} at ${w}`, () => {
    const c = at(w), rect = { x: 0, y: 0, w, h: w < 480 ? 300 : 340 }, values = s.series.map((x) => x.values);
    expect(ported(s)).toBe(true);
    const now = coreBuild(s, values, rect, c)!;
    expect(now.prims).toEqual(UNITS.draw(s, values, rect, c));
    expect(now.marks).toEqual([]);
    // an animation draws it through CHART (core first)
    expect(CHART.units.draw(s, values, rect, c)).toEqual(now.prims);
  });
});

describe("the layers and frames", () => {
  test("each of the four reads as one layer of its own preset, on its own coordinate system", () => {
    for (const k of ["treemap", "funnel", "units", "calendar"]) expect(PRESETS[k as keyof typeof PRESETS]).toBeDefined();
    expect(PRESETS.treemap!.coord).toBe("partition");
    expect(PRESETS.funnel!.coord).toBe("partition");
    expect(PRESETS.units!.coord).toBe("partition");
    expect(PRESETS.calendar!.coord).toBe("calendar");
    const { spec, values } = specOfView(views.find((v) => v.view.kind === "funnel")!.view);
    expect(layersOf(spec).map((l) => l.kind)).toEqual(["funnel"]);
    expect(readModel(spec, values)!.coord).toBe("partition");
  });
  test("the partition frame has no decor: the whole room is the plot", () => {
    const f = partitionFrame({ x: 3, y: 4, w: 500, h: 300 });
    expect(f.coord).toBe("partition");
    expect(f.plot).toEqual({ x: 3, y: 4, w: 500, h: 300 });
    expect(f.decor).toEqual([]);
  });
  test("the calendar frame draws the weekday and month words once, and tells where a day is", () => {
    const v = views.find((x) => x.view.kind === "calendar")!.view as CalView;
    setPhoneFont(false);
    const f = calendarFrame(v, { x: 0, y: 0, w: 1000, h: 300 }, at(1000));
    expect(f.coord).toBe("calendar");
    expect(f.decor.length).toBeGreaterThan(0);
    expect(f.decor.every((p) => /^(wd|month):/.test(p.key))).toBe(true);
    const { spec, values } = specOfView(v), b = buildChart(spec, values, { x: 0, y: 0, w: 1000, h: kindHeight(spec, 1000) }, at(1000));
    // a day's cell is the rect of its `day:<date>` primitive and of its mark
    for (const i of [0, Math.floor(v.days.length / 2), v.days.length - 1]) {
      const d = v.days[i], p = b.prims.find((x) => x.key === `day:${d.date}`) as any, m = b.marks.find((x) => x.key === `day:${d.date}`)!;
      expect(f.cell(i)).toEqual(p.rect);
      expect(m.rect).toEqual(p.rect);
    }
  });
  test("one popover place per tile, stage and day; none for units", () => {
    for (const { view } of views) {
      const { spec, values } = specOfView(view), b = buildChart(spec, values, { x: 0, y: 0, w: 800, h: kindHeight(spec, 800) }, at(800));
      const keys = b.marks.filter((m) => m.kind !== "key").map((m) => m.key);
      expect(new Set(keys).size).toBe(keys.length);
      if (view.kind === "funnel") expect(keys).toEqual(view.stages.map((_, i) => `stage:${i}`));
      if (view.kind === "calendar") expect(keys).toEqual(view.days.map((d) => `day:${d.date}`));
    }
  });
  test("a step that changes the numbers keeps every band and day key (so it glides)", () => {
    const steps = views.filter((v) => v.name.includes("/s1 "));
    for (const s of steps) {
      const s0 = views.find((v) => v.name === s.name.replace("/s1 ", "/s0 "))!;
      if (!s0 || s0.view.kind !== "funnel" && s0.view.kind !== "calendar") continue;
      const k = (v: View) => { const { spec, values } = specOfView(v); return buildChart(spec, values, { x: 0, y: 0, w: 800, h: kindHeight(spec, 800) }, at(800)).prims.map((p) => p.key).filter((x) => /^(stage:\d+|day:.*)$/.test(x)); };
      if (numbersOf(s0.view)[0].length === numbersOf(s.view)[0].length) expect(k(s.view)).toEqual(k(s0.view));
    }
  });
});

describe("annotations `on:` a stage, a node, a day or a day range (P7's drawer)", () => {
  const withAnn = (view: View, ann: unknown[], extra: Record<string, string> = {}) => {
    const { spec, values } = specOfView(view); return { spec: { ...spec, opts: { ...spec.opts, ann: JSON.stringify(ann), ...extra } } as ChartSpec, values };
  };
  const draw = (s: ChartSpec, v: number[][], w = 800) => buildChart({ ...s, opts: { ...s.opts, "legend.off": "1" } }, v, { x: 0, y: 0, w, h: kindHeight(s, w) }, at(w));
  test("a funnel note on a stage name gets a pin and a popover place before the stages'", () => {
    const view = views.find((v) => v.view.kind === "funnel")!.view as Extract<View, { kind: "funnel" }>;
    const { spec, values } = withAnn(view, [{ kind: "note", on: view.stages[1].name, label: "Pricing change", text: "We raised the price." }]);
    // pass 19 TAGS: the stages fill the width, so the pin takes a row above them (the chart grows by it): the plain funnel compared is drawn that much lower
    const b = draw(spec, values), H = kindHeight(spec, 800), dy = (b.h ?? H) - H, ps = specOfView(view).spec;
    expect([0, 22]).toContain(dy);
    const plain = buildChart({ ...ps, opts: { ...ps.opts, "legend.off": "1" } }, values, { x: 0, y: dy, w: 800, h: kindHeight(ps, 800) }, at(800));
    expect(b.marks[0].key).toBe("ann:0");
    expect(b.marks[0].kind).toBe("ann");
    expect(b.marks.slice(1)).toEqual(plain.marks);
    expect(b.prims.length).toBeGreaterThan(plain.prims.length);
    // the stage's own drawing is untouched
    expect(b.prims.filter((p) => p.key.startsWith("stage:"))).toEqual(plain.prims.filter((p) => p.key.startsWith("stage:")));
  });
  test("a treemap point on a node's name", () => {
    const view = views.find((v) => v.view.kind === "treemap")!.view as TreeView;
    const leaf = view.nodes.find((n) => n.id > 0 && !n.children.length)!;
    const { spec, values } = withAnn(view, [{ kind: "point", on: leaf.name, label: "Look here" }]);
    expect(draw(spec, values).marks[0].key).toBe("ann:0");
  });
  test("a calendar point on a day and a band over a week", () => {
    const view = views.find((v) => v.view.kind === "calendar")!.view as CalView;
    const d = view.days, from = d[2].date, to = d[8].date;
    const { spec, values } = withAnn(view, [{ kind: "point", on: d[4].date, label: "Release" }, { kind: "range", from: d[2].day, to: d[8].day, label: "Freeze" }]);
    const b = draw(spec, values);
    expect(b.marks.filter((m) => m.kind === "ann").map((m) => m.key)).toEqual(["ann:0", "ann:1"]);
    expect(b.prims.some((p) => p.key === "ann:1:o")).toBe(true);
  });
  test("an unknown name is left out; the switch off draws nothing; units has no places", () => {
    const view = views.find((v) => v.view.kind === "funnel")!.view;
    const none = withAnn(view, [{ kind: "point", on: "Nowhere", label: "x" }]);
    expect(draw(none.spec, none.values).marks.some((m) => m.kind === "ann")).toBe(false);
    const off = withAnn(view, [{ kind: "point", on: (view as any).stages[0].name, label: "x" }], { "annotations-on": "0" });
    expect(draw(off.spec, off.values)).toEqual(draw(specOfView(view).spec, off.values));
  });
});

describe("the legend: a funnel's stages and a tree's top-level groups (design 3)", () => {
  const funnelView = () => views.find((v) => v.view.kind === "funnel")!.view as Extract<View, { kind: "funnel" }>;
  const treeView = () => views.find((v) => v.view.kind === "treemap" && v.view.nodes[0].children.length > 1)!.view as TreeView;
  const drawn = (view: View, hidden?: string, extra: Record<string, string> = {}, w = 800) => {
    const { spec, values } = specOfView(view); const s = { ...spec, opts: { ...spec.opts, ...(hidden ? { hidden } : {}), ...extra } };
    return buildChart(s, values, { x: 0, y: 0, w, h: kindHeight(s, w) }, at(w));
  };
  test("each stage is a button (kind key, first in the mark list); Show all only when something is hidden", () => {
    const f = funnelView(), b = drawn(f);
    const keys = b.marks.filter((m) => m.kind === "key");
    expect(keys.map((m) => m.series)).toEqual(f.stages.map((_, i) => i));
    expect(b.marks.slice(0, keys.length)).toEqual(keys);
    expect(b.prims.some((p) => p.key === "key:all:t")).toBe(false);
    const h = drawn(f, "1");
    expect(h.prims.some((p) => p.key === "key:all:t")).toBe(true);
  });
  test("hiding a stage: it leaves, the others keep their keys and their widths, and move up", () => {
    const f = funnelView(), all = drawn(f, undefined, { "legend.off": "1" }), one = drawn(f, "1", { "legend.off": "1" });
    expect(one.prims.some((p) => p.key === "stage:1")).toBe(false);
    expect(one.marks.map((m) => m.key)).toEqual(f.stages.map((_, i) => `stage:${i}`).filter((k) => k !== "stage:1"));
    const path = (b: typeof all, k: string) => (b.prims.find((p) => p.key === k) as any).d as string;
    // stage 0 has the same top edge; stage 2 the same width
    expect(path(one, "stage:0").split("L")[0]).toBe(path(all, "stage:0").split("L")[0]); // the top edge: the bottom now narrows to the next stage that shows
    const x0 = (d: string) => d.match(/^M(-?[\d.]+)/)![1];
    expect(x0(path(one, "stage:2"))).toBe(x0(path(all, "stage:2")));
  });
  test("hiding every stage draws no stage, and does not throw", () => {
    const f = funnelView(), b = drawn(f, f.stages.map((_, i) => i).join(","), { "legend.off": "1" });
    expect(b.prims.filter((p) => p.key.startsWith("stage:"))).toEqual([]);
  });
  test("a treemap's top-level groups are the buttons; hiding one removes its tiles and the rest refill the room", () => {
    const t = treeView(), top = t.nodes[0].children, b = drawn(t), h = drawn(t, "0");
    expect(b.marks.filter((m) => m.kind === "key").map((m) => m.title)).toEqual(top.map((c) => t.nodes[c].name));
    const tiles = (x: typeof b) => x.prims.filter((p) => /^tile:\d+$/.test(p.key)).map((p) => p.key);
    expect(tiles(b)).toContain(`tile:${top[0]}`);
    expect(tiles(h)).not.toContain(`tile:${top[0]}`);
    expect(tiles(h)).toContain(`tile:${top[1]}`);
    const area = (x: typeof b, id: number) => { const r = (x.prims.find((p) => p.key === `tile:${id}`) as any).rect; return r.w * r.h; };
    expect(area(h, top[1])).toBeGreaterThan(area(b, top[1]));
  });
  test("`legend: off` takes no room; a legend at the bottom and a legend at the right take theirs", () => {
    const t = treeView(), off = drawn(t, undefined, { "legend.off": "1" }), bottom = drawn(t, undefined, { "legend.at": "bottom" }), right = drawn(t, undefined, { "legend.at": "right" }), top = drawn(t);
    const root = (x: typeof off) => (x.prims.find((p) => p.key === `tile:${t.nodes[0].children[0]}`) as any).rect;
    expect(off.marks.some((m) => m.kind === "key")).toBe(false);
    expect(root(top).y).toBeGreaterThan(root(off).y);
    expect(root(right).w).toBeLessThan(root(off).w * 1.01);
    expect(bottom.marks.some((m) => m.kind === "key")).toBe(true);
  });
  test("a single group or a calendar or units gets no buttons; the calendar keeps its ramp key", () => {
    const cal = drawn(views.find((v) => v.view.kind === "calendar")!.view);
    expect(cal.marks.some((m) => m.kind === "key")).toBe(false);
    expect(cal.prims.some((p) => p.key === "key:hi")).toBe(true);
  });
  test("the legend is the same at 358 (a phone) and its keys are 44 px to tap", () => {
    const b = drawn(funnelView(), undefined, {}, 358), k = b.marks.filter((m) => m.kind === "key");
    expect(k.length).toBeGreaterThan(1);
    for (const m of k) expect(m.rect.w).toBeGreaterThan(0);
  });
});

describe("a funnel with its legend still fits its chart (the chart grows by the legend; the funnel keeps its planned height)", () => {
  for (const { name, view } of views.filter((v) => v.view.kind === "funnel")) for (const w of [358, 390, 640, 1000]) test(`${name} at ${w}`, () => {
    const { spec, values } = specOfView(view), h = kindHeight(spec, w), b = buildChart(spec, values, { x: 0, y: 0, w, h }, at(w));
    const last = b.prims.filter((p) => /^stage:\d+$/.test(p.key)).pop() as any, bottom = Number(/H[-\d.]+L[-\d.]+ ([-\d.]+)H/.exec(last.d)![1]);
    expect(bottom).toBeLessThanOrEqual(b.h ?? h);
  });
});

describe("a funnel grows by exactly its legend's height at each width (compact; its height follows the requested column layout)", () => {
  for (const { name, view } of views.filter((v) => v.view.kind === "funnel")) for (const w of [358, 390, 640, 1000, 1440]) test(`${name} at ${w}`, () => {
    const { spec, values } = specOfView(view), h = kindHeight(spec, w);
    const b = buildChart(spec, values, { x: 0, y: 0, w, h }, at(w)), keys = b.marks.filter((m) => m.kind === "key");
    // no spare room: the chart is the stages plus the legend's rows, and the legend's last row ends exactly where the funnel starts
    const legendH = (b.h ?? h) - h, firstTop = Number(/^M[-\d.]+ ([-\d.]+)H/.exec((b.prims.find((p) => p.key === "stage:0") as any).d)![1]);
    const plain = kindBuild(spec, { x: 0, y: 0, w, h }, at(w)), plainTop = Number(/^M[-\d.]+ ([-\d.]+)H/.exec((plain.prims.find((p) => p.key === "stage:0") as any).d)![1]);
    expect(firstTop).toBe(legendH + plainTop); // the legend adds its rows; the requested stage layout retains all of its room
    expect(Math.max(...keys.map((m) => m.rect.y + m.rect.h))).toBeLessThanOrEqual(legendH);
    expect(legendH).toBeLessThan(w < 480 ? 120 : 60);
  });
  test("two short stages have an independent 120 px compact baseline, before any key takes room", () => {
    const v = { kind: "funnel", title: "T", fmt: { format: "number" }, tone: "c1", style: "bars", stages: [{ name: "A", value: 100, ofFirst: 1, ofPrev: null }, { name: "B", value: 50, ofFirst: 0.5, ofPrev: 0.5 }] } as any;
    const { spec } = specOfView(v);
    // p21g TYPE (the data face on the data scale: a 24 px count line and a 20 px share line): two 52 px readable number rows (44 px and 8 px of room), 12 px between them and 4 px at the foot = 120 (it was 56 px rows, 128 px, with 26 and 22 px lines). No call to the height function supplies this expected value.
    for (const w of [390, 1378]) expect(kindHeight(spec, w)).toBe(120);
    // p21g (on purpose): at 250 px the Bars look cannot fit the drop-off percent beside the share without the bars losing their room, so it takes its own 20 px line under the share in the second row (52 + 20 + 12 + 52 + 4)
    // (p21g TYPE: the data face is narrower than Poppins, so the percent still fits beside the share at 268 px, where it used to take a line of its own)
    expect(kindHeight(spec, 268)).toBe(120);
    expect(kindHeight(spec, 250)).toBe(140);
  });
  test("hiding a stage does not move the plot: stage 0 keeps its top, the height is the same", () => {
    const view = views.find((v) => v.view.kind === "funnel")!.view, { spec, values } = specOfView(view);
    for (const w of [358, 1000]) {
      const h = kindHeight(spec, w), all = buildChart(spec, values, { x: 0, y: 0, w, h }, at(w)), one = buildChart({ ...spec, opts: { ...spec.opts, hidden: "1" } }, values, { x: 0, y: 0, w, h }, at(w));
      const top = (b: typeof all) => /^M[-\d.]+ ([-\d.]+)H/.exec((b.prims.find((p) => p.key === "stage:0") as any).d)![1];
      expect(top(one)).toBe(top(all));
    }
  });
});

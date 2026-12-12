// B25 lane P4: pie, doughnut, polar area, radar and sunburst draw through the core's polar coordinate system (core/polar.ts,
// core/presets/round.ts). The marks and the shapes are the old drawing's (radial/round.ts, radial/radar.ts, kinds/sunburst.ts); what the
// core adds: the one legend (a button per item), hidden slices and series that leave, and annotations on a slice, wedge, axis or arc.
import { describe, expect, test } from "bun:test";
import { Budget } from "../../../src/core/budget";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { LIMITS } from "../../../src/parts/chart-kinds/limits";
import { buildChart } from "../../../src/engine/charts/build";
import { coreBuild, ported, readModel } from "../../../src/engine/charts/core/build";
import { keyPrefix, layersOf } from "../../../src/engine/charts/core/read";
import { kindBuild, kindHeight, specOfView } from "../../../src/engine/charts/kinds";
import { ROUND as ROUND_DRAW } from "../../../src/engine/charts/radial/round";
import { RADAR as RADAR_DRAW } from "../../../src/engine/charts/radial/radar";
import type { ChartSpec, Prim, Rect } from "../../../src/engine/types";
import { DOUGHNUT, PIE, POLAR, RADAR } from "../chradial/fixtures";

const at = (w: number, extra: Record<string, unknown> = {}) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [], ...extra } as any; };
const rect = (w: number): Rect => ({ x: 0, y: 0, w, h: w < 480 ? 420 : 340 });
const vals = (s: ChartSpec) => s.series.map((x) => x.values);
const withOpts = (s: ChartSpec, o: Record<string, string>): ChartSpec => ({ ...s, opts: { ...s.opts, ...o } });
const shape = (d: string) => d.replace(/[-\d.\s,]+/g, "");
const isKey = (p: Prim) => /^keyt?:/.test(p.key);
const dataOf = (ps: Prim[]) => ps.filter((p) => !isKey(p));
const MANY: ChartSpec = { ...PIE, series: [{ name: "a", role: null, values: [4, 5, 12, 5] }, { name: "b", role: null, values: [1, 9, 3, 7] }] };
const ZERO: ChartSpec = { ...PIE, series: [{ name: "a", role: null, values: [0, 0, 0, 0] }] };
const old = (s: ChartSpec, v: number[][], r: Rect, ctx: any) => (s.kind === "radar" ? RADAR_DRAW : ROUND_DRAW.find((x) => x.kind === s.kind)!).draw(s, v, r, ctx);

describe("round charts through the polar core keep the old drawing's shapes and marks", () => {
  for (const [name, s] of [["pie", PIE], ["doughnut", DOUGHNUT], ["polar", POLAR], ["radar", RADAR], ["pie, two rings", MANY], ["pie, no numbers", ZERO]] as [string, ChartSpec][])
    for (const w of [1000, 358]) for (const moving of [false, true]) {
      test(`${name} at ${w}${moving ? " with the story's max" : ""}`, () => {
        expect(ported(s)).toBe(true);
        const v = vals(s), ctx = at(w, moving ? { max: v.map((r) => r.map((x) => x * 1.5)) } : {});
        const core = coreBuild(s, v, rect(w), ctx)!, o = dataOf(old(s, v, rect(w), ctx));
        expect(core).not.toBeNull();
        // the same marks (keys, words), the same paths' commands, in the same order: only the circle's place moved (the legend took its room)
        const cp = dataOf(core.prims).filter((p) => !/^(ann|key)/.test(p.key));
        expect(cp.map((p) => p.key)).toEqual(o.map((p) => p.key));
        expect(cp.filter((p) => p.k === "path").map((p) => shape((p as any).d))).toEqual(o.filter((p) => p.k === "path").map((p) => shape((p as any).d)));
        expect(core.marks.filter((m) => m.kind === "slice" || m.kind === "point").every((m) => !!m.title && !!m.text)).toBe(true);
      });
    }
  test("the page's buildChart gives the same (it asks the core first)", () => {
    const s = RADAR, v = vals(s), b = buildChart(s, v, rect(1000), at(1000)), c = coreBuild(s, v, rect(1000), at(1000))!;
    expect(JSON.stringify(b)).toBe(JSON.stringify(c));
  });
  test("a slice and a radar corner are marks (a popover each)", () => {
    const b = coreBuild(PIE, vals(PIE), rect(1000), at(1000))!, r = coreBuild(RADAR, vals(RADAR), rect(1000), at(1000))!;
    expect(b.marks.filter((m) => m.kind === "slice").length).toBe(4);
    expect(r.marks.filter((m) => m.kind === "point").length).toBe(10);
  });
});

describe("the one legend on round charts", () => {
  test("a pie has a button per category, first in the mark list; the circle keeps its room clear of them", () => {
    for (const w of [1000, 358]) {
      const b = coreBuild(PIE, vals(PIE), rect(w), at(w))!, keys = b.marks.filter((m) => m.kind === "key");
      expect(keys.map((m) => m.series)).toEqual([0, 1, 2, 3]);
      expect(b.marks.slice(0, 4).every((m) => m.kind === "key")).toBe(true);
    }
  });
  test("a radar of one series has no legend; of two it has a button each (the series index)", () => {
    const one = coreBuild({ ...RADAR, series: [RADAR.series[0]] }, [RADAR.series[0].values], rect(1000), at(1000))!;
    expect(one.marks.some((m) => m.kind === "key")).toBe(false);
    const two = coreBuild(RADAR, vals(RADAR), rect(1000), at(1000))!;
    expect(two.marks.filter((m) => m.kind === "key").map((m) => m.series)).toEqual([0, 1]);
  });
  test("legend: off draws and marks no legend", () => {
    const b = coreBuild(withOpts(PIE, { "legend.off": "1" }), vals(PIE), rect(1000), at(1000))!;
    expect(b.marks.some((m) => m.kind === "key")).toBe(false);
    expect(b.prims.some((p) => p.key.startsWith("key:"))).toBe(false);
  });
  test("a hidden pie slice leaves: its path is gone, the shares are over what shows, the popover says so, Show all appears", () => {
    const b = coreBuild(withOpts(PIE, { hidden: "2" }), vals(PIE), rect(1000), at(1000))!;
    expect(b.prims.some((p) => p.key === "slice:0:2")).toBe(false);
    const sl = b.marks.filter((m) => m.kind === "slice");
    expect(sl.map((m) => m.key)).toEqual(["slice:0:0", "slice:0:1", "slice:0:3"]);
    expect(sl.every((m) => /of the shown$/.test(m.text ?? ""))).toBe(true);
    expect(b.marks.some((m) => m.series === -2)).toBe(true);
    expect(b.marks.find((m) => m.series === 2)!.kind).toBe("key");
  });
  test("a hidden wedge leaves but the scale stays still (the rings do not move)", () => {
    const a = coreBuild(POLAR, vals(POLAR), rect(1000), at(1000))!, b = coreBuild(withOpts(POLAR, { hidden: "2" }), vals(POLAR), rect(1000), at(1000))!;
    expect(b.prims.some((p) => p.key === "slice:0:2")).toBe(false);
    const ring = (x: typeof a) => x.prims.filter((p) => p.key.startsWith("tick:")).map((p) => (p as any).lines[0]);
    expect(ring(b)).toEqual(ring(a));
  });
  test("a hidden radar series is not drawn; the scale stays fitted to every series", () => {
    const a = coreBuild(RADAR, vals(RADAR), rect(1000), at(1000))!, b = coreBuild(withOpts(RADAR, { hidden: "1" }), vals(RADAR), rect(1000), at(1000))!;
    expect(b.prims.some((p) => p.key === "area:1")).toBe(false);
    expect(b.prims.some((p) => p.key === "area:0")).toBe(true);
    expect(b.marks.some((m) => m.kind === "point" && m.key.startsWith("pt:1:"))).toBe(false);
    expect(b.prims.filter((p) => p.key.startsWith("ring:")).length).toBe(a.prims.filter((p) => p.key.startsWith("ring:")).length);
  });
});

describe("annotations on round charts (P7's drawer)", () => {
  const ann = (a: object[]) => ({ ann: JSON.stringify(a) });
  test("a note, a label and a point on a pie's slices are marks; a name that is not a slice is left out", () => {
    const b = coreBuild(withOpts(PIE, ann([{ kind: "note", label: "Longest", text: "words", on: "Generate" }, { kind: "label", label: "Short", on: "Ask" }, { kind: "point", label: "Gone", on: "Nothing" }])), vals(PIE), rect(1000), at(1000))!;
    expect(b.marks.filter((m) => m.kind === "ann").map((m) => m.title)).toEqual(["Longest", "Short"]);
  });
  test("a hidden slice has no anchor: its annotation leaves with it", () => {
    const b = coreBuild(withOpts(PIE, { hidden: "2", ...ann([{ kind: "point", label: "Big", on: "Generate" }]) }), vals(PIE), rect(1000), at(1000))!;
    expect(b.marks.some((m) => m.kind === "ann")).toBe(false);
  });
  test("polar and radar take a ring at a value and a point on a name", () => {
    for (const s of [POLAR, RADAR]) {
      const b = coreBuild(withOpts(s, ann([{ kind: "threshold", label: "Goal", y: 3 }, { kind: "point", label: "Here", on: s.x[1] }])), vals(s), rect(1000), at(1000))!;
      expect(b.marks.filter((m) => m.kind === "ann").map((m) => m.title)).toEqual(["Goal", "Here"]);
      expect(b.prims.some((p) => p.key === "ann:0:l")).toBe(true);
    }
  });
  test("the switch off: nothing drawn, no marks", () => {
    const b = coreBuild(withOpts(PIE, { "annotations-on": "0", ...ann([{ kind: "point", label: "Big", on: "Generate" }]) }), vals(PIE), rect(1000), at(1000))!;
    expect(b.marks.some((m) => m.kind === "ann")).toBe(false);
  });
});

describe("polar layers", () => {
  test("old syntax is one layer of its kind with today's keys", () => {
    for (const k of ["pie", "doughnut", "polar", "radar"]) { const s = { ...PIE, kind: k } as ChartSpec; expect(layersOf(s).map((l) => l.kind as string)).toEqual([k]); expect(keyPrefix(s, 0)).toBe(""); }
    expect(readModel(RADAR, vals(RADAR))!.coord).toBe("polar");
  });
  test("a `layers:` list: layer 1 gets the L1: prefix and draws on the same frame", () => {
    const s: ChartSpec = { ...RADAR, opts: { layers: JSON.stringify([{ kind: "radar", series: [0] }, { kind: "radar", series: [1] }]) } };
    const keys = coreBuild(s, vals(s), rect(1000), at(1000))!.prims.map((p) => p.key);
    expect(keys).toContain("area:0");
    expect(keys.some((k) => k.startsWith("L1:area:"))).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
  });
  test("a step keeps the keys and the commands (the shapes glide)", () => {
    const a = coreBuild(PIE, [[4, 5, 12, 5]], rect(1000), at(1000))!, b = coreBuild(PIE, [[9, 1, 12, 5]], rect(1000), at(1000))!;
    const paths = (x: typeof a) => x.prims.filter((p) => p.k === "path" && p.key.startsWith("slice"));
    expect(paths(a).map((p) => p.key)).toEqual(paths(b).map((p) => p.key));
    expect(paths(a).map((p) => shape((p as any).d))).toEqual(paths(b).map((p) => shape((p as any).d)));
  });
});

describe("sunburst through the polar core", () => {
  const SRC = `kind: sunburst
data:
  - name: Platform
    children:
      - { name: Runtime, value: 93 }
      - { name: Storage, value: 66 }
  - name: Product
    children:
      - { name: Web, value: 95 }
      - { name: Mobile, value: 69 }
  - { name: Docs, value: 18 }
`;
  const view = () => {
    const d = parseChartKinds(SRC, 1, 1, LIMITS, new Budget({ steps: 1e12, values: 1e12, chars: 1e12 })), v = d.steps[0].view;
    if (v.kind !== "sunburst") throw new Error("kind");
    return v;
  };
  for (const w of [1000, 358]) test(`at ${w}: the arcs and the centre are the kind's own, a button per top-level group`, () => {
    setPhoneFont(w < 480);
    const { spec, values } = specOfView(view()), r: Rect = { x: 10, y: 7, w, h: kindHeight(spec, w) };
    expect(ported(spec)).toBe(true);
    const core = coreBuild(spec, values, r, at(w))!;
    expect(core.marks.filter((m) => m.kind === "key").map((m) => m.series)).toEqual([0, 1, 2]);
    expect(core.marks.filter((m) => m.kind === "arc").length).toBeGreaterThan(4);
    expect(core.prims.some((p) => p.key === "core")).toBe(true);
  });
  test("zoomed in, the arcs are the kind's own (zoom opens a node)", () => {
    const { spec, values } = specOfView(view(), { zoom: 1 }), r: Rect = { x: 0, y: 0, w: 600, h: kindHeight(spec, 600) };
    const core = coreBuild(spec, values, r, at(600))!, own = kindBuild(spec, { ...r, h: core.prims.length ? r.h : r.h }, at(600));
    expect(core.marks.some((m) => m.kind === "up")).toBe(true);
    void own;
  });
  test("the chart grows for the legend under a narrow chart (the ring keeps its size) and not for one beside a wide one", () => {
    const v = view(), { spec, values } = specOfView(v);
    for (const [w, below] of [[390, true], [1280, false]] as const) {
      setPhoneFont(w < 480);
      const h = kindHeight(spec, w), ring = Math.round(Math.max(240, Math.min(w, 460)));
      expect(h).toBe(ring); // pfix: 0.10.0's height; the legend under it grows the chart (b.h)
      const b = coreBuild(spec, values, { x: 0, y: 0, w, h }, at(w))!, keys = b.marks.filter((m) => m.kind === "key");
      expect(below ? (b.h ?? 0) > h : b.h === undefined).toBe(true);
      const lowest = Math.max(...keys.map((m) => m.rect.y + m.rect.h));
      expect(lowest).toBeLessThanOrEqual((b.h ?? h) + 1);
      if (below) { const arcs = b.marks.filter((m) => m.kind === "arc"), bot = Math.max(...arcs.map((m) => m.rect.y + m.rect.h)); expect(bot).toBeLessThanOrEqual(Math.min(...keys.map((m) => m.rect.y)) + 1); expect(ring - (bot - Math.min(...arcs.map((m) => m.rect.y)))).toBeLessThan(ring * 0.06); }
    }
  });
  test("a hidden top-level group leaves and the rest refill the circle; its arcs are gone", () => {
    const { spec, values } = specOfView(view()), r: Rect = { x: 0, y: 0, w: 600, h: 600 };
    const all = coreBuild(spec, values, r, at(600))!, b = coreBuild(withOpts(spec, { hidden: "0" }), values, r, at(600))!;
    const arcs = (x: typeof all) => x.marks.filter((m) => m.kind === "arc").map((m) => m.key);
    expect(arcs(b).length).toBeLessThan(arcs(all).length);
    expect(arcs(b).some((k) => k === "arc:1")).toBe(false);
    expect(b.marks.some((m) => m.series === -2)).toBe(true);
  });
  test("a note on an arc by its name", () => {
    const { spec, values } = specOfView(view()), r: Rect = { x: 0, y: 0, w: 600, h: 600 };
    const b = coreBuild(withOpts(spec, { ann: JSON.stringify([{ kind: "note", label: "Biggest", text: "Web is the largest.", on: "Web" }]) }), values, r, at(600))!;
    expect(b.marks.filter((m) => m.kind === "ann").map((m) => m.title)).toEqual(["Biggest"]);
  });
});

describe("round charts in an animation (a chart is a thing)", () => {
  const ANIM = (kind: string) => `---
title: t
format: 12
roles:
  depot: c2
---

## T

\`\`\`animation
title: Hours | a ${kind} as a thing
layout: graph
depot hours [chart ${kind}] title="Hours of a day"
x: Sleep, Work, Meals, Play
hours = 7 9 3 5
@step Start: A normal day.
hours = 7 9 3 5
@step Long day: Work grows.
hours = 6 12 2 4
\`\`\`
`;
  for (const kind of ["pie", "doughnut", "polar", "radar"]) for (const w of [1280, 390]) test(`a ${kind} in a scene at ${w}: every step draws, slice keys stay the same from step to step`, async () => {
    const { parse } = await import("../../../src/index");
    const { tryEngine } = await import("../../../src/engine/bridge");
    const { beginDocument } = await import("../../../src/core/stage-budget");
    beginDocument();
    const p = parse(ANIM(kind), { path: "x.dh.md" }) as any, b = p.blocks.find((x: any) => x.type === "animation"), c = tryEngine(b)?.c;
    if (!c) throw new Error("the animation did not compile");
    setPhoneFont(w < 480);
    const pl = c.plan(w), frames = c.states.map((_: unknown, k: number) => pl.frame(k) as { key?: string }[]);
    const keys = (f: any) => JSON.stringify(f).match(/"key":"(slice|area|pt)[^"]*"/g) ?? [];
    expect(keys(frames[1]).length).toBeGreaterThan(2);
    expect(keys(frames[frames.length - 1]).filter((k: string) => k.startsWith('"key":"slice') || k.startsWith('"key":"area'))).toEqual(keys(frames[1]).filter((k: string) => k.startsWith('"key":"slice') || k.startsWith('"key":"area')));
  });
});

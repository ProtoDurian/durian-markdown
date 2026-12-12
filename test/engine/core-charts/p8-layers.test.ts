// P8: a chart fence's `layers:`, `legend:` and `annotations-on:` words: read into the plain chart and `opts.layers`, checked
// (each refusal names the fix), the LLM view, steps, and the drawing through the core. Old fences are untouched (golden check).
import { describe, expect, test } from "bun:test";
import { parse, check, llmView } from "../../../src/index";
import { chart11Check, chartTable11, evalChart11, prepareChart } from "../../../src/core/chart11";
import { flattenLayers } from "../../../src/core/chart-layers";
import { chartFrom } from "../../../src/engine/charts/legacy";
import { buildChart } from "../../../src/engine/charts/build";
import { measure, setPhoneFont } from "../../../src/core/stage-core";

const y = (s: string) => Bun.YAML.parse(s) as any;
const run = (src: string) => { const all = check(parse("```chart\n" + src + "\n```\n", { path: "a.dh.md" })); return { errors: all.filter((i: any) => i.level === "error").map((i: any) => i.message as string), warnings: all.filter((i: any) => i.level === "warn").map((i: any) => i.message as string) }; };
const draw = (d: any, w = 900) => { setPhoneFont(w < 480); const lg = chartFrom(d)!; return { lg, b: buildChart(lg.spec, lg.values, { x: 0, y: 0, w, h: 340 }, { phone: w < 480, look: "stage", measure } as any) }; };

const OVERLAY = `title: Revenue and margin
x: [Q1, Q2, Q3, Q4]
y: { label: Revenue }
y2: { label: Margin }
layers:
  - kind: bar
    name: Revenue
    data: [120, 150, 90, 200]
  - kind: line
    name: Margin
    axis: y2
    data: [12, 18, 9, 22]
`;

describe("layers: reading", () => {
  test("a bar layer and a line layer on y2 check clean and read as the plain chart", () => {
    expect(run(OVERLAY).errors).toEqual([]);
    const f = flattenLayers(y(OVERLAY));
    expect(f.kind).toBe("bar");
    expect(f.series.map((s: any) => [s.name, s.kind, s.axis])).toEqual([["Revenue", undefined, undefined], ["Margin", "line", "y2"]]);
  });
  test("opts.layers is the JSON the core reads, the chart draws with L1: keys", () => {
    const { lg, b } = draw(y(OVERLAY));
    expect(JSON.parse(lg.spec.opts.layers)).toEqual([{ kind: "bar", series: [0] }, { kind: "line", series: [1], axis: "y2" }]);
    const keys = b.prims.map((p) => p.key);
    expect(keys).toContain("b:Q1:Revenue");
    expect(keys).toContain("L1:l:Margin");
  });
  test("the old syntax has no opts.layers", () => {
    const lg = chartFrom(y("kind: bar\nx: [A, B]\nseries:\n  - { name: a, data: [1, 2] }\n"))!;
    expect(lg.spec.opts.layers).toBeUndefined();
  });
  test("a layer with several series, and a stacked first layer", () => {
    const d = y("x: [A, B]\nlayers:\n  - kind: bar\n    stacked: true\n    series:\n      - { name: a, data: [1, 2] }\n      - { name: b, data: [3, 1] }\n  - kind: line\n    name: c\n    data: [2, 2]\n");
    expect(run("x: [A, B]\nlayers:\n  - kind: bar\n    stacked: true\n    series:\n      - { name: a, data: [1, 2] }\n      - { name: b, data: [3, 1] }\n  - kind: line\n    name: c\n    data: [2, 2]\n").errors).toEqual([]);
    const lg = chartFrom(d)!;
    expect(lg.spec.flags).toContain("stacked");
    expect(JSON.parse(lg.spec.opts.layers).map((l: any) => l.series)).toEqual([[0, 1], [2]]);
  });
  test("a candlestick layer with a line layer on top", () => {
    const src = "x: [Mon, Tue]\nlayers:\n  - kind: candlestick\n    name: Price\n    data: [[10, 14, 9, 12], [12, 15, 11, 14]]\n  - kind: line\n    name: Avg\n    data: [11, 12]\n";
    expect(run(src).errors).toEqual([]);
    expect(JSON.parse(chartFrom(y(src))!.spec.opts.layers).map((l: any) => l.kind)).toEqual(["candlestick", "line"]);
  });
  test("a step that adds a series puts it in the layer of its kind", () => {
    const d = y(OVERLAY + "steps:\n  - title: one\n  - title: two\n    series:\n      - { name: Cost, add: true, kind: line, axis: y2, data: [1, 2, 3, 4] }\n");
    const lg = chartFrom(d, undefined, 1)!;
    expect(JSON.parse(lg.spec.opts.layers).map((l: any) => l.series)).toEqual([[0], [1, 2]]);
  });
});

describe("layers: refusals name the fix", () => {
  test("series and layers together", () => expect(run(OVERLAY + "series: []\n").errors.join()).toMatch(/layers or series, not both/));
  test("kind that is not the first layer's", () => expect(run("kind: line\n" + OVERLAY).errors.join()).toMatch(/does not match the first layer/));
  test("a layer of another coordinate system", () => {
    const e = run(OVERLAY + "  - kind: pie\n    name: P\n    data: [1, 2, 3, 4]\n").errors.join();
    expect(e).toMatch(/layer 3 \(pie\).*cannot share a chart.*own chart/);
  });
  test("a third value axis", () => expect(run(OVERLAY.replace("axis: y2", "axis: y3")).errors.join()).toMatch(/axis must be y or y2 \(a chart has at most two value axes\)/));
  test("an overlay not drawn yet says so", () => expect(run(OVERLAY + "  - kind: waterfall\n    name: S\n    data: [1, 2, 3, 4]\n").errors.join()).toMatch(/waterfall layers over a bar chart are not drawn yet/));
  test("a second set of candles", () => expect(run("x: [A]\nlayers:\n  - kind: candlestick\n    name: a\n    data: [[1, 2, 0, 1]]\n  - kind: candlestick\n    name: b\n    data: [[1, 2, 0, 1]]\n").errors.join()).toMatch(/starts with its candles/));
  test("a layer needs a name, data and a known key", () => {
    expect(run("x: [A]\nlayers:\n  - kind: bar\n    data: [1]\n").errors.join()).toMatch(/layer 1 needs a name/);
    expect(run("x: [A]\nlayers:\n  - kind: bar\n    name: a\n").errors.join()).toMatch(/needs data/);
    expect(run("x: [A]\nlayers:\n  - kind: bar\n    name: a\n    data: [1]\n    colour: red\n").errors.join()).toMatch(/unknown key "colour"/);
  });
  test("layers must be a list, not empty, at most 8", () => {
    expect(run("x: [A]\nlayers: 5\n").errors.join()).toMatch(/layers must be a list/);
    expect(run("x: [A]\nlayers: []\n").errors.join()).toMatch(/layers is empty/);
    const many = Array.from({ length: 9 }, (_, i) => `  - { kind: bar, name: s${i}, data: [1] }`).join("\n");
    expect(run(`x: [A]\nlayers:\n${many}\n`).errors.join()).toMatch(/at most 8 layers/);
  });
  test("y2 on a layer needs the y2 axis", () => expect(run(OVERLAY.replace("y2: { label: Margin }\n", "")).errors.join()).toMatch(/axis: y2 needs a second axis/));
});

describe("legend and annotations-on", () => {
  test("legend words become opts; hidden names are checked", () => {
    const d = y(OVERLAY + "legend: { at: bottom, hidden: [Margin] }\n");
    expect(run(OVERLAY + "legend: { at: bottom, hidden: [Margin] }\n").errors).toEqual([]);
    const o = chartFrom(d)!.spec.opts;
    expect([o["legend.at"], o["legend.hidden"], o["legend.off"]]).toEqual(["bottom", '["Margin"]', undefined] as any);
    expect(run(OVERLAY + "legend: { hidden: [Margn] }\n").errors.join()).toMatch(/legend\.hidden names "Margn", which is not a series/);
  });
  test("legend: off, and refusals", () => {
    expect(chartFrom(y(OVERLAY + "legend: off\n"))!.spec.opts["legend.off"]).toBe("1");
    expect(run(OVERLAY + "legend: { at: left }\n").errors.join()).toMatch(/legend\.at must be top, bottom or right/);
    expect(run(OVERLAY + "legend: { colour: 1 }\n").errors.join()).toMatch(/legend: unknown key "colour"/);
    expect(run(OVERLAY + "legend: 7\n").errors.join()).toMatch(/legend must be off/);
  });
  test("a pie's hidden names are its categories", () => {
    const pie = "kind: pie\nx: [A, B, C]\nseries:\n  - { name: s, data: [1, 2, 3] }\n";
    expect(run(pie + "legend: { hidden: [B] }\n").errors).toEqual([]);
    expect(run(pie + "legend: { hidden: [Z] }\n").errors.join()).toMatch(/not a category/);
    expect(JSON.parse(chartFrom(y(pie + "legend: { hidden: [B] }\n"))!.spec.opts["legend.hidden"])).toEqual(["B"]);
  });
  test("a step's hidden replaces the list from that step on", () => {
    const d = y(OVERLAY + "legend: { hidden: [Margin] }\nsteps:\n  - title: a\n  - title: b\n    hidden: [Revenue]\n  - title: c\n");
    expect(run(OVERLAY + "legend: { hidden: [Margin] }\nsteps:\n  - title: a\n  - title: b\n    hidden: [Revenue]\n").errors).toEqual([]);
    expect([0, 1, 2].map((k) => evalChart11(d, undefined, k).ext.legend?.hidden) as any).toEqual([["Margin"], ["Revenue"], ["Revenue"]]);
    expect(run(OVERLAY + "steps:\n  - title: a\n  - title: b\n    hidden: [Nope]\n").errors.join()).toMatch(/step 2: hidden names "Nope"/);
  });
  test("annotations-on: written, checked, warned when there is nothing to switch", () => {
    const ann = OVERLAY + "annotations:\n  - { y: 100, label: Goal }\n";
    expect(run(ann + "annotations-on: false\n").errors).toEqual([]);
    expect(chartFrom(y(ann + "annotations-on: false\n"))!.spec.opts["annotations-on"]).toBe("0");
    expect(chartFrom(y(ann))!.spec.opts["annotations-on"]).toBeUndefined();
    expect(run(ann + "annotations-on: nope\n").errors.join()).toMatch(/annotations-on must be true or false/);
    expect(run(OVERLAY + "annotations-on: false\n").warnings.join()).toMatch(/annotations-on does nothing/);
  });
  test("the words are known keys on the plain old chart", () => expect(run("kind: bar\nx: [A, B]\nlegend: off\nseries:\n  - { name: a, data: [1, 2] }\n").errors).toEqual([]));
});

describe("the LLM view", () => {
  test("a layers chart reads as its mixed chart, with the legend's hidden series named", () => {
    const t = chartTable11(y(OVERLAY))!;
    expect(t).toMatch(/Chart \(bar \+ line\)/);
    expect(t).toMatch(/Lines: Margin/);
    expect(t).toMatch(/Right axis \(y2: Margin\): Margin/);
  });
  test("prepareChart on the flattened chart has no leftover words", () => {
    const p = prepareChart(y(OVERLAY + "legend: off\nannotations-on: true\n"));
    expect(p.errors).toEqual([]);
    for (const k of ["layers", "legend", "annotations-on", "hidden"]) expect(Object.keys(p.base)).not.toContain(k);
    expect(chart11Check(y(OVERLAY)).errors).toEqual([]);
  });
});

describe("a step takes a layer off", () => {
  const src = OVERLAY + "steps:\n  - title: both\n  - title: bars only\n    off: [2]\n  - title: both again\n    off: []\n";
  test("the layer stays in opts.layers with off, from that step on", () => {
    expect(run(src).errors).toEqual([]);
    const at = (k: number) => JSON.parse(chartFrom(y(src), undefined, k)!.spec.opts.layers).map((l: any) => l.opts?.off ?? "");
    expect([0, 1, 2].map(at)).toEqual([["", ""], ["", "1"], ["", ""]]);
  });
  test("refusals", () => {
    expect(run(OVERLAY + "steps:\n  - title: a\n  - title: b\n    off: [3]\n").errors.join()).toMatch(/layer 3 does not exist/);
    expect(run(OVERLAY + "steps:\n  - title: a\n  - title: b\n    off: [1, 2]\n").errors.join()).toMatch(/leave at least one on/);
    expect(run("kind: bar\nx: [A]\nseries:\n  - { name: a, data: [1] }\nsteps:\n  - title: a\n  - title: b\n    off: [1]\n").errors.join()).toMatch(/has no layers/);
  });
});

describe("off by name", () => {
  test("a layer is named by one of its series", () => {
    const src = OVERLAY + "steps:\n  - title: a\n  - title: b\n    off: [Margin]\n";
    expect(run(src).errors).toEqual([]);
    expect(JSON.parse(chartFrom(y(src), undefined, 1)!.spec.opts.layers).map((l: any) => l.opts?.off ?? "")).toEqual(["", "1"]);
    expect(run(OVERLAY + "steps:\n  - title: a\n  - title: b\n    off: [Nope]\n").errors.join()).toMatch(/no layer has a series named "Nope"/);
  });
});

describe("the LLM view of layers, legend and off", () => {
  test("layers, hidden names and a step's off are said", () => {
    const t = chartTable11(y(OVERLAY + "legend: { hidden: [Margin] }\nsteps:\n  - title: a\n  - title: b\n    off: [2]\n  - title: c\n    off: []\n"))!;
    expect(t).toMatch(/Layers: 1 bar \(Revenue\); 2 line on y2 \(Margin\)\./);
    expect(t).toMatch(/starts with these hidden.*: Margin\./);
    expect(t).toMatch(/Layers taken off \(not drawn\): 2\./);
    expect(t).toMatch(/All layers are drawn again\./);
  });
});

describe("chart kinds: legend, hidden and annotations-on", () => {
  const kinds = (extra: string) => { const all = check(parse("```chart\nkind: histogram\ndata: [1, 2, 2, 3, 5, 8]\n" + extra + "\n```\n", { path: "a.dh.md" })); return all.filter((i: any) => i.level === "error").map((i: any) => i.message as string); };
  test("the words are known keys and are checked", () => {
    expect(kinds("legend: off\nannotations-on: false")).toEqual([]);
    expect(kinds("legend: { at: right }")).toEqual([]);
    expect(kinds("legend: { at: left }").join()).toMatch(/legend\.at must be top, bottom or right/);
    expect(kinds("annotations-on: 3").join()).toMatch(/annotations-on must be true or false/);
  });
  test("a step's hidden is a step word", () => {
    expect(kinds("steps:\n  - title: a\n  - title: b\n    hidden: [count]\n    data: [1, 2]").join()).not.toMatch(/unknown key/);
  });
});

describe("annotations of the one model reach the fence reader", () => {
  const HEAT = "kind: heatmap\nx: { values: [Mon, Tue] }\ny: { values: [AM, PM] }\nseries:\n  - { name: load, data: [[1, 2], [3, 4]] }\n";
  test("a heatmap takes a note on a cell, and the LLM view says it", () => {
    expect(run(HEAT + "annotations:\n  - { at: [Tue, PM], text: Peak load, label: Peak }\n").errors).toEqual([]);
    const lg = chartFrom(y(HEAT + "annotations:\n  - { at: [Tue, PM], text: Peak load, label: Peak }\n"))!;
    expect(lg.data.ext.anns[0].kind).toBe("note");
    expect(chartTable11(y(HEAT + "annotations:\n  - { at: [Tue, PM], text: Peak load, label: Peak }\n"))!).toMatch(/- Tue, PM Peak \(note\): Peak load/);
  });
  test("a heatmap refuses a line it has no x axis for, naming the fix", () => expect(run(HEAT + "annotations:\n  - { y: 3 }\n").errors.join()).toMatch(/heatmap chart takes a point, label or note/));
});

describe("chart kinds: annotations", () => {
  const go = (kind: string, body: string, ann: string) => { const doc = parse("```chart\nkind: " + kind + "\n" + body + "\nannotations:\n" + ann + "\n```\n", { path: "a.dh.md" }); return { doc, errors: check(doc).filter((i: any) => i.level === "error").map((i: any) => i.message as string) }; };
  test("a funnel's stage, a tree's node and a calendar's day are named by on:", () => {
    expect(go("funnel", "data: [{ name: Visit, value: 100 }, { name: Buy, value: 20 }]", "  - { on: Buy, text: Checkout is slow }").errors).toEqual([]);
    expect(go("funnel", "data: [{ name: Visit, value: 100 }, { name: Buy, value: 20 }]", "  - { on: Nope }").errors.join()).toMatch(/is not one of the names \(Visit, Buy\)/);
    expect(go("treemap", "data:\n  - name: A\n    children:\n      - { name: A1, value: 3 }\n  - { name: B, value: 5 }", "  - { on: A, label: Biggest }").errors).toEqual([]);
    expect(go("calendar", "from: 2026-11-02\nto: 2026-11-08\ndata: [[\"2026-11-03\", 4]]", "  - { on: 2026-11-03, text: Launch }\n  - { x: [2026-11-02, 2026-11-04] }").errors).toEqual([]);
  });
  test("a box plot takes a line at a value and a point on a category", () => {
    expect(go("boxplot", "x: { values: [API, Web] }\ndata:\n  - [1, 2, 3, 4, 9]\n  - [2, 3, 4, 5, 6]", "  - { y: 4, label: Budget }\n  - { on: Web, text: Steady }").errors).toEqual([]);
  });
  test("the LLM view lists them", () => {
    const { doc } = go("funnel", "data: [{ name: Visit, value: 100 }, { name: Buy, value: 20 }]", "  - { on: Buy, text: Checkout is slow }");
    expect(llmView(doc)).toMatch(/Annotations:\n- Buy Buy \(note\): Checkout is slow/);
  });
});

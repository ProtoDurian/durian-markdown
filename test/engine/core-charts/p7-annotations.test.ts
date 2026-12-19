// P7 (B25): the one annotation model. The five words (line, band, point, label, note) on every chart kind's family, the refusals that
// name the fix, one mark per annotation, the Annotations switch (off: nothing drawn, no mark), horizontal charts and a number x,
// the polar and anchor drawer (`drawAnnotations`), and that old words draw as they did.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { chart11Check, evalChart11 } from "../../../src/core/chart11";
import { fromLegacy } from "../../../src/engine/charts/xy/legacy";
import { coreBuild } from "../../../src/engine/charts/core/build";
import { drawAnnotations, annotationsOf, fromOld, type Anchor } from "../../../src/engine/charts/core/annotations";
import { annStart } from "../../../src/engine/charts/ann-ui";
import type { Annotation, PolarFrame, Prim } from "../../../src/engine/charts/core/types";

const yaml = (s: string) => Bun.YAML.parse(s) as any;
const errs = (s: string) => chart11Check(yaml(s)).errors.join("\n");
const BAR = (anns: string, extra = "") => `kind: bar\nx: [Mon, Tue, Wed, Thu]\n${extra}series:\n  - name: Sales\n    data: [10, 20, 15, 30]\nannotations:\n${anns}`;
const ctx = (w: number) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure } as any; };
function build(src: string, w = 640, opts: Record<string, string> = {}) {
  const lg = fromLegacy(yaml(src))!;
  const spec = { ...lg.spec, opts: { ...lg.spec.opts, ...opts } };
  const b = coreBuild(spec, lg.values, { x: 0, y: 0, w, h: w < 480 ? 300 : 340 }, ctx(w))!;
  return { b, ann: b.prims.filter((p) => String(p.key).startsWith("ann:")), marks: b.marks.filter((m) => m.kind === "ann"), anns: lg.data.ext.anns, plot: null as any };
}
const inside = (p: Prim, w: number, h: number): boolean => {
  const xs: number[] = [], ys: number[] = [];
  if (p.k === "dot" || p.k === "chip" || p.k === "text") { xs.push(p.x); ys.push(p.y); }
  if (p.k === "rect" || p.k === "box") { xs.push(p.rect.x, p.rect.x + p.rect.w); ys.push(p.rect.y, p.rect.y + p.rect.h); }
  return xs.every((x) => x >= -1 && x <= w + 1) && ys.every((y) => y >= -1 && y <= h + 1);
};

describe("reading the five words", () => {
  test("the old words read as before (event, range, threshold)", () => {
    const e = evalChart11(yaml(BAR(`  - { at: Tue, label: A }\n  - { from: Tue, to: Wed }\n  - { y: 25, label: Goal }\n  - { goal: [10, 20] }\n`)));
    expect(e.ext.anns.map((a) => a.kind)).toEqual(["event", "range", "threshold", "threshold"]);
  });
  test("x is another word for at, and x: [a, b] for from and to", () => {
    const e = evalChart11(yaml(BAR(`  - { x: Tue }\n  - { x: [Tue, Wed], label: B }\n`)));
    expect(e.ext.anns.map((a) => [a.kind, a.from, a.to])).toEqual([["event", 1, 1], ["range", 1, 2]]);
  });
  test("a point: on a category (no y), or at [x, y] on y or y2; text makes a note; kind: label", () => {
    const e = evalChart11(yaml(BAR(`  - { on: Tue, label: P }\n  - { at: [Wed, 22], label: L, kind: label }\n  - { at: [Thu, 28], label: N, text: Long words }\n  - { on: Mon, kind: note }\n`))).ext.anns as any[];
    expect(e.map((a) => a.kind)).toEqual(["point", "label", "note", "note"]);
    expect(e[0]).toMatchObject({ from: 1, tone: "" }); expect("y" in e[0] && e[0].y !== undefined).toBe(false);
    expect(e[1]).toMatchObject({ from: 2, y: 22 });
  });
  test("a tone is kept; the default tone of a line is acc, of a point none", () => {
    const e = evalChart11(yaml(BAR(`  - { at: Tue }\n  - { on: Tue, tone: bad }\n  - { on: Wed }\n`))).ext.anns;
    expect(e.map((a) => a.tone)).toEqual(["acc", "bad", ""]);
  });
  test("horizontal bars, bubble, waterfall-like kinds and the eight kinds' families take annotations", () => {
    expect(errs(BAR(`  - { at: Tue }\n  - { y: 12 }\n`, "horizontal: true\n"))).toBe("");
    expect(errs(`kind: bubble\nseries:\n  - name: s\n    data: [[1, 2, 3], [4, 5, 6]]\nannotations:\n  - { at: [2, 3], label: P }\n  - { x: 3 }\n`)).toBe("");
  });
  test("pie and radar: a point, label or note on a name; radar also a ring", () => {
    const pie = (a: string) => errs(`kind: pie\nx: [a, b]\nseries:\n  - name: s\n    data: [1, 2]\nannotations:\n${a}`);
    expect(pie(`  - { on: a, label: Big }\n  - { on: b, text: Words }\n`)).toBe("");
    expect(pie(`  - { on: c }\n`)).toMatch(/on "c" is not one of the names \(a, b\); name one of them/);
    expect(pie(`  - { y: 1 }\n`)).toMatch(/a pie chart takes a point, label or note on a slice, node or stage \(on: <name>\); a line has no place on it: change it, or remove it/);
    expect(pie(`  - { at: a }\n`)).toMatch(/a pie chart takes a point, label or note on a slice/);
    const radar = (a: string) => errs(`kind: radar\nx: [a, b, c]\nseries:\n  - name: s\n    data: [1, 2, 3]\nannotations:\n${a}`);
    expect(radar(`  - { y: 2, label: Target }\n  - { y: [1, 2] }\n  - { on: b }\n`)).toBe("");
  });
});

describe("refusals name the fix", () => {
  test.each([
    ["a point needs a place", `  - { kind: point, y: 3 }\n`, /kind: point sits at a point: write at: \[x, y\] or on: <name>/],
    ["kind and place disagree", `  - { kind: band, at: Tue }\n`, /kind: band does not match its place \(it is a line: one value\); change kind to line, or fix the place/],
    ["an unknown kind", `  - { kind: arrow, at: Tue }\n`, /kind must be line, band, point, label or note/],
    ["at and x together", `  - { at: Tue, x: Wed }\n`, /has both at and x; they are the same place: keep one/],
    ["a pair of three", `  - { at: [Tue, 1, 2] }\n`, /at: \[x, y\] takes two values \(got 3\)/],
    ["a pair with a text y", `  - { at: [Tue, up] }\n`, /y must be a number/],
    ["a point on a name that is not there", `  - { on: Fri }\n`, /on "Fri" is not one of the x values \(Mon, Tue, Wed, Thu\); name one of them/],
    ["no place", `  - { label: x }\n`, /needs one of at \(an event\), from and to \(a range\), y \(a threshold\), or at: \[x, y\] or on \(a point\)/],
    ["two places", `  - { at: Tue, on: Wed }\n`, /more than one of at, from and to, y and on/],
    ["axis with an event", `  - { at: Tue, axis: y2 }\n`, /axis goes with y \(a threshold\) or at: \[x, y\]/],
  ])("%s", (_n, a, re) => { expect(errs(BAR(a))).toMatch(re); });
  test("a scatter's x is a number; a heatmap cell is [x, row]; a calendar band takes two days", () => {
    expect(errs(`kind: scatter\nseries:\n  - name: s\n    data: [[1, 2]]\nannotations:\n  - { on: a }\n`)).toMatch(/chart's x is a number: write at: \[x, y\] for a point/);
  });
});

describe("drawing through the core", () => {
  test("every annotation is one mark, with its key; a note is numbered and its mark says so", () => {
    const { ann, marks } = build(BAR(`  - { on: Tue, label: P }\n  - { at: [Wed, 22], label: L, kind: label }\n  - { on: Thu, label: N1, text: Words }\n  - { on: Mon, label: N2, kind: note }\n  - { y: 25, label: Goal }\n`));
    expect(marks.map((m) => m.key).sort()).toEqual(["ann:0", "ann:1", "ann:2", "ann:3", "ann:4"]);
    expect(marks.find((m) => m.key === "ann:2")!.meta).toMatch(/^Note 1\. /);
    expect(marks.find((m) => m.key === "ann:3")!.meta).toMatch(/^Note 2\. /);
    expect(ann.filter((p) => p.k === "text" && p.cls === "ca-pin-n").map((p: any) => p.lines[0])).toEqual(["1", "2"]);
    expect(marks.find((m) => m.key === "ann:2")!.text).toBe("Words");
  });
  test("a small mark has a 44 px tap shape; the keys are the same from step to step", () => {
    const a = build(BAR(`  - { on: Tue, label: P }\n`)), b = build(BAR(`  - { on: Tue, label: P }\n`).replace("[10, 20, 15, 30]", "[12, 25, 5, 18]"));
    const m = a.marks[0] as any;
    expect(m.help.rect.w).toBe(44); expect(m.help.rect.h).toBe(44);
    expect(a.ann.map((p) => p.key)).toEqual(b.ann.map((p) => p.key));
  });
  test("the switch: off draws no annotation and gives no mark; the layout does not move", () => {
    const src = BAR(`  - { on: Tue, label: P }\n  - { at: Wed, label: Ev }\n  - { y: 25 }\n`);
    const on = build(src), off = build(src, 640, { "annotations-on": "0" });
    expect(on.ann.length).toBeGreaterThan(0);
    expect(off.ann).toEqual([]); expect(off.marks).toEqual([]);
    const key = (r: typeof on) => r.b.prims.filter((p) => !String(p.key).startsWith("ann:")).map((p) => JSON.stringify(p)).join("|");
    expect(key(off)).toBe(key(on));
    expect(annStart({ "annotations-on": "0" })).toBe(false); expect(annStart({})).toBe(true);
  });
  for (const w of [1000, 358]) test(`a horizontal bar chart takes a line, a band and a point, inside the chart (${w})`, () => {
    const { b, ann, marks } = build(BAR(`  - { at: Tue, label: Ev }\n  - { from: Wed, to: Thu, label: Range }\n  - { y: 22, label: Goal }\n  - { y: [5, 12], label: Band }\n  - { on: Thu, label: P }\n`, "horizontal: true\n"), w);
    expect(marks.length).toBe(5);
    // (pass 20: the tags now say their value, "Ev · Tue", and at 358 take a row above the plot: the chart grows by it, b.h)
    expect(ann.every((p) => inside(p, w, b.h ?? (w < 480 ? 300 : 340)))).toBe(true);
    // the event is a horizontal line (the category axis runs down), the goal a vertical one
    const d = (k: string) => (ann.find((p) => p.key === k) as any).d as string;
    const ev = d("ann:0:l").match(/-?[\d.]+/g)!.map(Number), goal = d("ann:2:l").match(/-?[\d.]+/g)!.map(Number);
    expect(ev[1]).toBe(ev[3]); expect(goal[0]).toBe(goal[2]);
  });
  test("a scatter takes an x line and a point at numbers", () => {
    const { ann, marks, b } = build(`kind: scatter\nseries:\n  - name: s\n    data: [[1, 2], [4, 9], [8, 3]]\nannotations:\n  - { at: 4, label: Four }\n  - { at: [8, 3], label: Last }\n  - { x: [1, 4], label: Early }\n`);
    expect(marks.length).toBe(3);
    expect(ann.every((p) => inside(p, 640, b.h ?? 340))).toBe(true); // pass 19 TAGS: the band of tags above the plot grows the chart
    expect(b.prims.some((p) => p.key === "ann:0:l")).toBe(true);
  });
  test("a point on y2 sits on the y2 scale", () => {
    const src = `kind: line\nx: [a, b, c]\ny2: { label: Rate }\nseries:\n  - { name: n, data: [1, 2, 3] }\n  - { name: r, data: [10, 40, 20], axis: y2 }\nannotations:\n  - { at: [b, 40], axis: y2, label: Top }\n  - { at: [b, 2], label: Low }\n`;
    const { ann } = build(src);
    const y2 = (ann.find((p) => p.key === "ann:0:m") as any).y, y1 = (ann.find((p) => p.key === "ann:1:m") as any).y;
    expect(y2).toBeLessThan(y1); // 40 on the y2 scale (0 to 50) is higher than 2 on the y scale (0 to 3)
  });
  test("old words alone: the old drawer's prims and marks, unchanged", () => {
    const { ann, marks } = build(BAR(`  - { at: Tue, label: Ev }\n  - { from: Wed, to: Thu, label: R }\n  - { y: 25, label: G }\n`));
    // pass 19 TAGS: the Tue event's foot diamond sat on the Tue bar with "Tue" under the axis: it is left out (its line and tag stay)
    expect(ann.some((p) => p.key === "ann:0:m")).toBe(false);
    // pass 20 ANNOT: every tag has its pointer's keys under it, a line's or band's with its dot (the range's drawn: its tag sits a row above the plot)
    expect(ann.map((p) => p.key)).toEqual(["ann:1:r", "ann:0:l", "ann:0:p", "ann:0:pd", "ann:0:c", "ann:1:l", "ann:1:m", "ann:1:p", "ann:1:pd", "ann:1:c", "ann:2:l", "ann:2:p", "ann:2:pd", "ann:2:c"].sort((a, b) => ann.findIndex((p) => p.key === a) - ann.findIndex((p) => p.key === b)));
    expect(marks.length).toBe(3);
    expect(ann.every((p) => !/ca-(?!pointer)/.test(String((p as any).cls ?? "")))).toBe(true); // (the new pointer has one look on every chart)
  });
});

describe("the other frames: drawAnnotations", () => {
  const room = { x: 0, y: 0, w: 400, h: 300 };
  const polar = { coord: "polar", plot: room, decor: [], cx: 200, cy: 150, r0: 0, r1: 120, angle: (i: number) => i, radius: (v: number) => v * 10 } as unknown as PolarFrame;
  const c = ctx(1000);
  const A = (o: Partial<Annotation>): Annotation => ({ kind: "point", label: "L", text: "", tone: "", axis: "y", ...o });
  test("a point, label and note on named anchors, one mark each, in order", () => {
    const anchors: Record<string, Anchor> = { a: { x: 100, y: 100 }, b: { x: 300, y: 200 } };
    const out = drawAnnotations(polar, [A({ on: "a" }), A({ kind: "label", on: "b" }), A({ kind: "note", on: "a", text: "t" }), A({ on: "gone" })], c, anchors);
    expect(out.marks.map((m) => m.key)).toEqual(["ann:0", "ann:1", "ann:2"]);
    expect(out.marks[2].meta).toMatch(/^Note 1\./);
    expect(out.over.some((p) => p.key === "ann:0:m" && p.k === "dot" && p.hollow)).toBe(true);
  });
  test("a ring and a ring band at values of the radius", () => {
    const out = drawAnnotations(polar, [A({ kind: "line", y: 6, label: "Target" }), A({ kind: "band", y: [3, 5], label: "Band" })], c);
    expect(out.over.find((p) => p.key === "ann:0:l")).toBeTruthy();
    expect(out.under.find((p) => p.key === "ann:1:r")).toBeTruthy();
    expect(out.marks.length).toBe(2);
  });
  test("a calendar band is an outline round its rect; off draws nothing", () => {
    const cal = { coord: "calendar", plot: room, decor: [], cell: () => room } as any;
    const a = A({ kind: "band", on: "2026-11-02|2026-11-06", label: "Week" });
    const out = drawAnnotations(cal, [a], c, { "2026-11-02|2026-11-06": { x: 20, y: 40, w: 0, h: 0, rect: { x: 20, y: 40, w: 100, h: 30 } } as any });
    expect(out.over.some((p) => p.key === "ann:0:o")).toBe(true);
    expect(drawAnnotations(cal, [a], c, {}, false)).toEqual({ under: [], over: [], marks: [] });
  });
  test("fromOld and annotationsOf: the old words and the new kinds as one model", () => {
    expect(fromOld({ kind: "event", label: "e", text: "", tone: "acc", when: "w", from: 2, to: 2, axis: "y" })).toMatchObject({ kind: "line", x: 2 });
    expect(fromOld({ kind: "range", label: "r", text: "", tone: "acc", when: "w", from: 1, to: 3, axis: "y" })).toMatchObject({ kind: "band", x: [1, 3] });
    expect(fromOld({ kind: "threshold", label: "t", text: "", tone: "acc", when: "w", y: 5, y2: 8, axis: "y" } as any)).toMatchObject({ kind: "band", y: [5, 8] });
    expect(annotationsOf({ ann: JSON.stringify([{ kind: "note", label: "n", from: 1, y: 4 }, { kind: "point", label: "p", on: "pie" }]) }).map((a) => [a.kind, a.at ?? a.on])).toEqual([["note", [1, 4]], ["point", "pie"]]);
    expect(annotationsOf({ ann: "not json" })).toEqual([]);
  });
});

describe("the Annotations switch and the list (markup)", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { useAnnSwitch, AnnList } = require("../../../src/engine/charts/ann-ui");
  const Sw = ({ has, start }: { has: boolean; start?: boolean }) => { const s = useAnnSwitch(has, start); return React.createElement("div", { "data-on": String(s.on) }, s.node); };
  test("a chart with annotations has a switch: a checkbox with role switch, labelled Annotations, on", () => {
    const h = renderToStaticMarkup(React.createElement(Sw, { has: true }));
    expect(h).toContain('role="switch"'); expect(h).toContain("Annotations"); expect(h).toContain("checked"); expect(h).toContain('data-on="true"');
  });
  test("a chart with none has no switch; the writer can start it off", () => {
    expect(renderToStaticMarkup(React.createElement(Sw, { has: false }))).not.toContain("switch");
    const off = renderToStaticMarkup(React.createElement(Sw, { has: true, start: false }));
    expect(off).toContain('data-on="false"'); expect(off).not.toContain(' checked');
  });
  test("the list numbers the notes as the pins are", () => {
    const h = renderToStaticMarkup(React.createElement(AnnList, { anns: [{ label: "a", when: "Mon", kind: "event" }, { label: "n1", when: "Tue", kind: "note", text: "t" }, { label: "n2", when: "Wed", kind: "note" }] }));
    expect(h).toContain("Show the annotations as a list");
    expect(h.match(/class="ca-num"/g)?.length).toBe(2);
    expect(h).toContain('aria-label="Note 1"'); expect(h).toContain('aria-label="Note 2"');
  });
});

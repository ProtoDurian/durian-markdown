// Funnel bars: widths follow counts, tiny stages stay visible, names wrap clear of bars, and one stacked number column has leaders.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { kindBuild, kindHeight, specOfView } from "../../../src/engine/charts/kinds";
import { stageWidth } from "../../../src/engine/charts/kinds/funnel";
import { fences } from "../chwire/axis-kinds-fences";
import type { Prim } from "../../../src/engine/types";

const nums = (d: string): number[] => (d.match(/-?\d+\.?\d*/g) ?? []).map(Number);
const stages = (rows: [string, number][]) => rows.map(([name, value], i) => ({ name, value, ofFirst: value / rows[0][1], ofPrev: i ? value / rows[i - 1][1] : null }));
const VIEW = (rows: [string, number][]): any => ({ kind: "funnel", title: "T", yLabel: "", fmt: { format: "number" }, tone: "c1", stages: stages(rows) });
const draw = (v: any, w: number) => {
  const { spec } = specOfView(v), h = kindHeight(spec, w), phone = w < 480;
  setPhoneFont(phone);
  return { h, ...kindBuild(spec, { x: 0, y: 0, w, h }, { phone, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any) };
};
const four = () => fences().find((x) => x.kind === "funnel" && x.views[0].kind === "funnel" && (x.views[0] as any).stages.length === 4)!.views[0];
const path = (prims: Prim[], key: string): any => prims.find((p) => p.key === key);

describe("the funnel's bars", () => {
  test("a bar is as wide as its share of the first, and never narrower than 12 px", () => {
    expect(stageWidth(100, 100, 560)).toBe(560);
    expect(stageWidth(25, 100, 560)).toBe(140);
    expect(stageWidth(9, 1200, 560)).toBe(12);
    expect(stageWidth(0, 100, 560)).toBe(12);
  });
  test("short names have a compact row with room for count over percent, at every width", () => {
    const v = VIEW([["A", 10], ["B", 5], ["C", 2]]);
    for (const w of [390, 1280]) { const b = draw(v, w); expect(b.h).toBeLessThan(200); expect(b.h).toBeGreaterThan(3 * 40); }
  });
  for (const w of [360, 390, 412, 1280, 1920]) test(`at ${w}: bars are 26 px tall, start at one edge, the chart is at most 720 px wide`, () => {
    const { prims } = draw(VIEW([["A", 1200], ["B", 310], ["C", 96], ["D", 9]]), w);
    const bars = [0, 1, 2, 3].map((i) => nums(path(prims, `stage:${i}`).d)); // M x y H x2 L x2 y2 H x Z
    for (const b of bars) { expect(b[4] - b[1]).toBe(26); expect(b[0]).toBe(bars[0][0]); }
    expect(bars[0][2] - bars[0][0]).toBeLessThanOrEqual(720); expect(bars[0][0]).toBeGreaterThanOrEqual(0);
    expect(bars[3][2] - bars[3][0]).toBeGreaterThanOrEqual(12);
    expect(bars[1][2] - bars[1][0]).toBeCloseTo((bars[0][2] - bars[0][0]) * (310 / 1200), 0);
  });
  test("each leader joins a bar's end to the common number column", () => {
    const { prims } = draw(VIEW([["A", 1200], ["B", 310], ["C", 96]]), 390);
    const ends: number[] = [];
    for (const i of [0, 1, 2]) {
      const bar = nums(path(prims, `stage:${i}`).d), leader = nums(path(prims, `stage:${i}:lead`).d);
      expect(leader[0]).toBeGreaterThanOrEqual(bar[2]); expect(leader[1]).toBe((bar[1] + bar[4]) / 2);
      if (leader[2] > leader[0]) { expect(leader[2] - leader[0]).toBeGreaterThanOrEqual(12); ends.push(leader[2]); } // p21g: a leader shorter than 12 px is not drawn (it reads as a minus sign)
    }
    expect(ends.length).toBeGreaterThan(0); expect(new Set(ends).size).toBe(1);
  });
});

describe("the funnel on a wide page", () => {
  test("one row per stage: right-aligned name | bar | stacked count and share, at most 720 px wide", () => {
    const rows: [string, number][] = [["Visited the site", 48200], ["Opened a product page", 19600], ["Created an account", 8700], ["Paid", 1350]];
    const { prims } = draw(VIEW(rows), 1280), t = prims.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text");
    const name = t.find((p) => p.key === "stage:1:name")!, bar = nums(path(prims, "stage:1").d), first = nums(path(prims, "stage:0").d), val = t.find((p) => p.key === "stage:0:val")!, share = t.find((p) => p.key === "stage:0:share")!;
    expect(name.anchor).toBe("end");
    expect(name.lines[0]).toBe("Opened a product page");
    expect(bar[0]).toBeGreaterThan(name.x); // the name ends before the shared bar origin
    expect(val.x).toBeGreaterThan(first[2]); expect(share.x).toBe(val.x); expect(share.y).toBeGreaterThan(val.y); // one stacked column
    expect(share.x).toBeLessThanOrEqual(720);
    for (const i of [0, 1, 2, 3]) { const b = nums(path(prims, `stage:${i}`).d), y = t.find((p) => p.key === `stage:${i}:name`)!.y; expect(y).toBeGreaterThan(b[1]); expect(y).toBeLessThan(b[4] + 1); } // the name is level with its bar
  });
});

describe("the funnel's words", () => {
  const words = (prims: Prim[]) => prims.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text");
  for (const w of [360, 390, 1280]) test(`at ${w}: a long name is whole, the counts and shares end at one edge, no word sits on a bar`, () => {
    const { prims } = draw(VIEW([["Visited the site", 48200], ["Opened a product page", 19600], ["Created an account", 8700], ["Paid", 1350]]), w);
    const t = words(prims);
    expect(t.find((p) => p.key === "stage:1:name")!.lines.join(" ")).toBe("Opened a product page");
    for (const k of ["val", "share"]) { const xs = new Set(t.filter((p) => p.key.endsWith(`:${k}`)).map((p) => p.x)); expect(xs.size).toBe(1); }
    expect(t.filter((p) => p.key.endsWith(":share")).every((p) => p.anchor === "start")).toBe(true);
    const bars = [0, 1, 2, 3].map((i) => nums(path(prims, `stage:${i}`).d));
    for (const p of t) {
      const x0 = p.anchor === "end" ? p.x - measure(p.lines[0], p.font) : p.x, x1 = x0 + measure(p.lines[0], p.font);
      for (const b of bars) { const on = x1 > b[0] && x0 < b[2] && p.y - 11 < b[4] && p.y + 3 > b[1]; expect(on).toBe(false); }
    }
  });
  test("conversion and loss remain in the stage cards without a second number row between bars", () => {
    for (const w of [390, 1280]) {
      const { prims, marks } = draw(four(), w), t = words(prims);
      expect(t.filter((p) => /:conv$/.test(p.key))).toEqual([]);
      // p21g: the drop-off percent has its place in the number column of its own row, never in a row between the bars: one for each stage after the first
      const drops = t.filter((p) => /:drop$/.test(p.key));
      expect(drops.map((p) => p.key)).toEqual(["stage:1:drop", "stage:2:drop", "stage:3:drop"]);
      for (const p of drops) { const i = +p.key.split(":")[1], b = nums(path(prims, `stage:${i}`).d); expect(p.y).toBeGreaterThan(b[1]); expect(p.y).toBeLessThan(b[4] + 40); }
      expect(marks[1].text).toContain("of the stage before"); expect(marks[1].text).toContain("dropped out");
    }
  });
  test("a stage's words keep their keys across steps (name, val, share)", () => {
    const keys = draw(four(), 1280).prims.map((p) => p.key);
    for (const s of ["stage:0", "stage:0:name", "stage:0:val", "stage:0:share", "stage:0:lead", "stage:3"]) expect(keys).toContain(s);
  });
});

// batsheva's review of the funnel (pass 20)
import { buildChart } from "../../../src/engine/charts/build";
const LONG: [string, number][] = [["Visited the site", 48200], ["Opened the sign-up page", 19600], ["Created an account", 8700], ["Started a free trial of the paid plan", 4100], ["Paid", 1350],
  ["A stage with a really quite long name that goes on and on to a third line", 900], ["Averyveryveryveryverylongwordwithnospacesatalltotestabreak", 300]];
// p21g TYPE (Kirin: a label must not wrap into a ragged block next to a bar): a name is ONE line, whole when its column holds it, else cut with an ellipsis; the card (mark title) and the table keep the whole name
describe("a name is one line: whole, or cut with an ellipsis, at every width", () => {
  for (const w of [296, 312, 330, 354, 366, 382, 404, 500, 640, 1280]) test(`at ${w} every name of the fixture is one line, the name or its cut`, () => {
    const { prims, marks } = draw(VIEW(LONG), w), t = prims.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text");
    for (const [i, [name]] of LONG.entries()) {
      const lines = t.find((p) => p.key === `stage:${i}:name`)!.lines;
      expect(lines.length).toBe(1);
      expect(lines[0] === name || (lines[0].endsWith("…") && name.startsWith(lines[0].slice(0, -1))), `${lines[0]} is the name or its cut`).toBe(true);
      expect(marks.find((m) => m.key === `stage:${i}`)!.title).toBe(name); // the card keeps the whole name
    }
    // the height the page asks for is the height the drawing uses
    const { h } = draw(VIEW(LONG), w); expect(h).toBeGreaterThan(0);
    const bottom = Math.max(...prims.filter((p) => p.k === "path" && /^stage:\d+$/.test(p.key)).map((p: any) => nums(p.d)[4]));
    expect(bottom).toBeLessThanOrEqual(h);
  });
  test("the words of one stage keep off the next stage's words (lines never run into the row under them)", () => {
    for (const w of [296, 390]) {
      const { prims } = draw(VIEW(LONG), w), t = prims.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text" && /:name$/.test(p.key));
      for (let i = 0; i + 1 < t.length; i++) expect(t[i].y + (t[i].lines.length - 1) * 18 + 4).toBeLessThan(t[i + 1].y - 10);
    }
  });
});

describe("a stage that grows", () => {
  const words = (prims: Prim[], k: string) => (prims.find((p) => p.key === k) as Extract<Prim, { k: "text" }>);
  test("100 -> 125 -> 80: widths are honest to counts; the card explains growth and loss, without a double sign", () => {
    for (const w of [390, 1280]) {
      const { prims } = draw(VIEW([["A", 100], ["B", 125], ["C", 80]]), w);
      const a = nums(path(prims, "stage:0").d), b = nums(path(prims, "stage:1").d), c = nums(path(prims, "stage:2").d);
      expect(b[2] - b[0]).toBeGreaterThan(a[2] - a[0]); expect(a[2] - a[0]).toBeCloseTo((b[2] - b[0]) * (100 / 125), 0); expect(c[2] - c[0]).toBeCloseTo((b[2] - b[0]) * (80 / 125), 0);
      expect(path(prims, "stage:1:lost").cls).toContain("kd-ghost-off"); // a rise has no visible ghost (the key stays, drawn as nothing)
      const { marks } = draw(VIEW([["A", 100], ["B", 125], ["C", 80]]), w);
      expect(marks[1].text).toBe("125% of the stage before; 25% more.");
      expect(marks[2].text).toBe("64% of the stage before; 36% dropped out.");
      for (const p of prims) if (p.k === "text") expect(p.lines[0]).not.toMatch(/[−+]{2}|−\+|\+−/);
    }
  });
});

describe("a hidden stage: the card explains the share of the previous shown stage", () => {
  test("hiding Signup in 1000 -> 300 -> 80", () => {
    const view = VIEW([["Visit", 1000], ["Signup", 300], ["Pay", 80]]), { spec, values } = specOfView(view);
    for (const w of [390, 1280]) {
      setPhoneFont(w < 480);
      const s = { ...spec, opts: { ...spec.opts, hidden: "1" } };
      const b = buildChart(s, values, { x: 0, y: 0, w, h: kindHeight(s, w) }, { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any);
      const pay = b.marks.find((m) => m.key === "stage:2")!;
      expect(pay.text).toContain("8% of the stage before"); expect(pay.meta).toContain("8% of the first");
    }
    // hide the first: the first stage that shows has no stage before, in the chart and in its card
    for (const w of [390, 1280]) {
      setPhoneFont(w < 480);
      const s = { ...spec, opts: { ...spec.opts, hidden: "0" } };
      const b = buildChart(s, values, { x: 0, y: 0, w, h: kindHeight(s, w) }, { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any);
      expect(b.marks.find((m) => m.key === "stage:1")!.text).toBeUndefined();
      expect(b.marks.find((m) => m.key === "stage:2")!.text).toContain("26.7% of the stage before");
    }
  });
});

// batsheva: the page asks for the height outside the phone-size scope and builds inside it; one input has one height
describe("the height the page asks for is the height the drawing uses", () => {
  test("kindHeight, with the phone font on or off, equals the built height at phone and desktop widths", () => {
    for (const w of [296, 330, 390, 480, 640, 1280]) for (const on of [false, true]) {
      setPhoneFont(on);
      const { spec } = specOfView(VIEW(LONG)), asked = kindHeight(spec, w);
      setPhoneFont(w < 480);
      const built = kindBuild(spec, { x: 0, y: 0, w, h: asked }, { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any);
      setPhoneFont(false);
      const bottom = Math.max(...built.prims.filter((p) => p.k === "path" && /^stage:\d+$/.test(p.key)).map((p: any) => nums(p.d)[4]));
      expect(kindHeight(spec, w)).toBe(asked); // the same at the other font state
      expect(bottom).toBeLessThanOrEqual(asked);
      const lastText = Math.max(...built.prims.filter((p) => p.k === "text").map((p: any) => p.y + 5 + (p.lines.length - 1) * 22));
      expect(asked - Math.max(bottom, lastText)).toBeLessThanOrEqual(24); // no empty band under the last stage's words or bar
    }
  });
});

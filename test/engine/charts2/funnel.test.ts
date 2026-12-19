// The funnel as horizontal bars (pass 20, lane sf): bar widths are linear in the count, a tiny stage is still a bar, the loss shows as a
// ghost out to the stage before, the words never sit on a bar and the numbers end at one edge.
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
  test("the height: 74 px a stage on a phone (0.10.0's), 54 px wide", () => {
    const v = VIEW([["A", 10], ["B", 5], ["C", 2]]);
    expect(draw(v, 390).h).toBe(3 * 52 + 2 * 22 + 4);
    expect(draw(v, 1280).h).toBe(3 * 30 + 2 * 24 + 4);
  });
  for (const w of [360, 390, 412, 1280, 1920]) test(`at ${w}: bars are 26 px tall, start at one edge, the chart is at most 720 px wide`, () => {
    const { prims } = draw(VIEW([["A", 1200], ["B", 310], ["C", 96], ["D", 9]]), w);
    const bars = [0, 1, 2, 3].map((i) => nums(path(prims, `stage:${i}`).d)); // M x y H x2 L x2 y2 H x Z
    for (const b of bars) { expect(b[4] - b[1]).toBe(26); expect(b[0]).toBe(bars[0][0]); }
    expect(bars[0][2] - bars[0][0]).toBeLessThanOrEqual(720); expect(bars[0][0]).toBeGreaterThanOrEqual(0);
    expect(bars[3][2] - bars[3][0]).toBeGreaterThanOrEqual(12);
    expect(bars[1][2] - bars[1][0]).toBeCloseTo((bars[0][2] - bars[0][0]) * (310 / 1200), 0);
  });
  test("the loss is a ghost from a bar's end out to the stage before's width", () => {
    const { prims } = draw(VIEW([["A", 1200], ["B", 310], ["C", 96]]), 390);
    expect(path(prims, "stage:0:lost")).toBeUndefined();
    for (const i of [1, 2]) {
      const bar = nums(path(prims, `stage:${i}`).d), prev = nums(path(prims, `stage:${i - 1}`).d), ghost = nums(path(prims, `stage:${i}:lost`).d);
      expect(ghost[0]).toBe(bar[2]); expect(ghost[2]).toBe(prev[2]); expect(ghost[1]).toBe(bar[1]);
    }
  });
});

describe("the funnel on a wide page", () => {
  test("left-aligned at the chart's edge, one row per stage: name | bar and ghost | count and share, at most 720 px wide", () => {
    const rows: [string, number][] = [["Visited the site", 48200], ["Opened a product page", 19600], ["Created an account", 8700], ["Paid", 1350]];
    const { prims } = draw(VIEW(rows), 1280), t = prims.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text");
    const name = t.find((p) => p.key === "stage:1:name")!, bar = nums(path(prims, "stage:1").d), first = nums(path(prims, "stage:0").d), val = t.find((p) => p.key === "stage:0:val")!, share = t.find((p) => p.key === "stage:0:share")!;
    expect(name.x).toBe(0); // with the page text
    expect(name.lines[0]).toBe("Opened a product page");
    expect(bar[0]).toBeGreaterThan(name.x + measure(name.lines[0], "title")); // the bar starts after the longest name
    expect(val.x).toBeGreaterThan(first[2]); expect(share.x).toBeGreaterThan(val.x); // the numbers follow the bar
    expect(share.x).toBeLessThanOrEqual(720);
    for (const i of [0, 1, 2, 3]) { const b = nums(path(prims, `stage:${i}`).d), y = t.find((p) => p.key === `stage:${i}:name`)!.y; expect(y).toBeGreaterThan(b[1]); expect(y).toBeLessThan(b[4] + 1); } // the name is level with its bar
  });
});

describe("the funnel's words", () => {
  const words = (prims: Prim[]) => prims.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text");
  for (const w of [360, 390, 1280]) test(`at ${w}: a long name is whole, the counts and shares end at one edge, no word sits on a bar`, () => {
    const { prims } = draw(VIEW([["Visited the site", 48200], ["Opened a product page", 19600], ["Created an account", 8700], ["Paid", 1350]]), w);
    const t = words(prims);
    expect(t.find((p) => p.key === "stage:1:name")!.lines[0]).toBe("Opened a product page");
    for (const k of ["val", "share"]) { const xs = new Set(t.filter((p) => p.key.endsWith(`:${k}`)).map((p) => p.x)); expect(xs.size).toBe(1); }
    expect(t.filter((p) => p.key.endsWith(":share")).every((p) => p.anchor === "end")).toBe(true);
    const bars = [0, 1, 2, 3].map((i) => nums(path(prims, `stage:${i}`).d));
    for (const p of t) {
      const x0 = p.anchor === "end" ? p.x - measure(p.lines[0], p.font) : p.x, x1 = x0 + measure(p.lines[0], p.font);
      for (const b of bars) { const on = x1 > b[0] && x0 < b[2] && p.y - 11 < b[4] && p.y + 3 > b[1]; expect(on).toBe(false); }
    }
  });
  test("the drop words are red and 13.5 px (the title font), the share that went on beside them with a gap", () => {
    for (const w of [390, 1280]) {
      const { prims } = draw(four(), w), t = words(prims), d = t.find((p) => p.key === "stage:0:drop")!, c = t.find((p) => p.key === "stage:0:conv")!;
      for (const k of [d, c]) expect(k.font).toBe("title");
      expect(c.x - (d.x + measure(d.lines[0], "title"))).toBeGreaterThanOrEqual(8);
    }
    const { prims } = draw(four(), 390), t = words(prims);
    expect(t.find((p) => p.key === "stage:0:drop")!.cls).toBe("kd-drop");
  });
  test("a stage's words keep their keys across steps (name, val, share, drop, conv)", () => {
    const keys = draw(four(), 1280).prims.map((p) => p.key);
    for (const s of ["stage:0", "stage:0:name", "stage:0:val", "stage:0:share", "stage:0:drop", "stage:0:conv", "stage:1:lost", "stage:3"]) expect(keys).toContain(s);
  });
});

// batsheva's review of the funnel (pass 20)
import { buildChart } from "../../../src/engine/charts/build";
const LONG: [string, number][] = [["Visited the site", 48200], ["Opened the sign-up page", 19600], ["Created an account", 8700], ["Started a free trial of the paid plan", 4100], ["Paid", 1350],
  ["A stage with a really quite long name that goes on and on to a third line", 900], ["Averyveryveryveryverylongwordwithnospacesatalltotestabreak", 300]];
describe("a name is never cut, at every width (it wraps onto as many lines as it needs)", () => {
  for (const w of [296, 312, 330, 354, 366, 382, 404, 500, 640, 1280]) test(`at ${w} every name of the fixture is whole in its lines`, () => {
    const { prims } = draw(VIEW(LONG), w), t = prims.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text");
    for (const [i, [name]] of LONG.entries()) {
      const lines = t.find((p) => p.key === `stage:${i}:name`)!.lines;
      expect(lines.join(" ")).toBe(i < 5 ? name : lines.join(" ")); expect(lines.join("").replace(/\s/g, "")).toBe(name.replace(/\s/g, "")); expect(lines.join("")).not.toContain("…");
    }
    // the height the page asks for is the height the drawing uses
    const { h } = draw(VIEW(LONG), w); expect(h).toBeGreaterThan(0);
    const bottom = Math.max(...prims.filter((p) => p.k === "path").map((p: any) => nums(p.d)[4]));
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
  test("100 -> 125 -> 80: the bar is honest to its own count, a rise is +25% in a plain colour, no ghost, no double sign", () => {
    for (const w of [390, 1280]) {
      const { prims } = draw(VIEW([["A", 100], ["B", 125], ["C", 80]]), w);
      const a = nums(path(prims, "stage:0").d), b = nums(path(prims, "stage:1").d), c = nums(path(prims, "stage:2").d);
      expect(b[2] - b[0]).toBeGreaterThan(a[2] - a[0]); expect(a[2] - a[0]).toBeCloseTo((b[2] - b[0]) * (100 / 125), 0); expect(c[2] - c[0]).toBeCloseTo((b[2] - b[0]) * (80 / 125), 0);
      expect(path(prims, "stage:1:lost")).toBeUndefined();
      expect(path(prims, "stage:2:lost")).toBeDefined();
      const up = words(prims, "stage:0:drop"), down = words(prims, "stage:1:drop");
      expect(up.lines[0]).toBe("+25%"); expect(up.cls).toBe("kd-rise");
      expect(down.lines[0]).toBe("−36%"); expect(down.cls).toBe("kd-drop");
      for (const p of prims) if (p.k === "text") expect(p.lines[0]).not.toMatch(/[−+]{2}|−\+|\+−/);
    }
  });
});

describe("a hidden stage: the words under the bars and the card say the same share", () => {
  test("hiding Signup in 1000 -> 300 -> 80", () => {
    const view = VIEW([["Visit", 1000], ["Signup", 300], ["Pay", 80]]), { spec, values } = specOfView(view);
    for (const w of [390, 1280]) {
      setPhoneFont(w < 480);
      const s = { ...spec, opts: { ...spec.opts, hidden: "1" } };
      const b = buildChart(s, values, { x: 0, y: 0, w, h: kindHeight(s, w) }, { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any);
      const conv = (b.prims.find((p) => p.key === "stage:0:conv") as any).lines[0], pay = b.marks.find((m) => m.key === "stage:2")!;
      expect(conv).toBe("8% went on"); expect(pay.text).toContain("8% of the stage before");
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
      const bottom = Math.max(...built.prims.filter((p) => p.k === "path").map((p: any) => nums(p.d)[4]));
      expect(kindHeight(spec, w)).toBe(asked); // the same at the other font state
      expect(bottom).toBeLessThanOrEqual(asked);
      expect(asked - bottom).toBeLessThanOrEqual(30); // and no empty band under it
    }
  });
});

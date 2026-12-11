// Pass 19, lane wf (the side-by-side review of 0.10.0 and 0.11.0). Each test starts from the Format page's own ```chart fence.
//   1. On a phone the waterfall dropped the Refunds value ("−2.3k"): every bar's value now shows, off every bar and every other value.
//   2. A key 0.10.0 did not draw at all (the waterfall's Rise / Fall / Total; a `layers:` chart such as the scatter with its trend line)
//      grows the chart by all its room, so the plot keeps 0.10.0's height (it was about 9 to 10 % shorter, on phones and on desktops).
// Words are measured 1 and 1.25 times the stage measure: the page's face is up to that much wider.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { buildChart, kindHeight } from "../../../src/engine/charts/build";
import { chartFrom } from "../../../src/engine/charts/legacy";
import { specOfView } from "../../../src/engine/charts/kinds";
import { heightOf } from "../../../src/engine/charts/page";
import { legendOpts } from "../../../src/core/chart-layers";
import { Budget } from "../../../src/core/budget";
import { LIMITS } from "../../../src/index";
import type { ChartSpec, Prim } from "../../../src/engine/types";

const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
const ctx = (w: number, k: number) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure: (s: string, f: any) => measure(s, f) * k } as any; };
const WF = `kind: waterfall
title: Monthly revenue bridge
x: { label: driver, values: [October, New customers, Upgrades, Customers who left, Refunds, Subtotal, Price rise, November] }
y: { label: revenue, format: money, currency: EUR }
data: [84000, 12500, 6200, -9100, -2300, "=", 4800, "="]`;
const SCATTER = `title: Response size against response time
x: { label: size in KB, min: 0 }
y: { label: milliseconds, min: 0 }
layers:
  - kind: scatter
    name: endpoints
    data: [[4, 38], [12, 55], [20, 240], [55, 120], [90, 210], [140, 235]]
  - kind: line
    name: trend
    data: [[0, 40], [35, 84], [70, 128], [105, 171], [140, 215]]`;
const off = (spec: ChartSpec): ChartSpec => ({ ...spec, opts: { ...spec.opts, "legend.off": "1" } });
function waterfall(w: number, k: number, legendOff = false) {
  const d = specOfView(parseChartKinds(WF, 1, 1, LIMITS, big()).steps[0].view!), spec = legendOff ? off(d.spec) : d.spec, h = kindHeight(spec, w);
  return { h, b: buildChart(spec, d.values, { x: 0, y: 0, w, h }, ctx(w, k)) };
}
function scatter(w: number, k: number, legendOff = false) {
  const d = Bun.YAML.parse(SCATTER) as any, lg = chartFrom(d)!, spec = legendOff ? off(lg.spec) : lg.spec, h = heightOf(spec, d, w < 480);
  return { h, b: buildChart(spec, lg.values, { x: 0, y: 0, w, h }, ctx(w, k)) };
}
/** the plot's height: from the top grid line to the base line (the lowest grid line) */
const plotH = (ps: Prim[]) => { const ys = ps.filter((p) => /^g:y:|^axis:zero$/.test(p.key) && p.k === "path").map((p: any) => Number(/^M[-\d.]+ ([-\d.]+)/.exec(p.d)![1])); return Math.max(...ys) - Math.min(...ys); };
const b0 = (spec: ChartSpec): boolean => spec.opts["legend.off"] === "1";
type Box = { x: number; y: number; w: number; h: number };
const hit = (p: Box, q: Box) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

describe("1. every waterfall bar's value shows on a phone", () => {
  for (const w of [330, 358, 702]) for (const k of [1, 1.25]) {
    test(`${w} px wide, words x${k}: eight values, none on a bar or on another value`, () => {
      const { b, h } = waterfall(w, k), m = ctx(w, k).measure, H = b.h ?? h;
      const bars = b.prims.filter((p) => p.k === "rect" && /^wf:[^:]+$/.test(p.key)) as Extract<Prim, { k: "rect" }>[];
      const vals = b.prims.filter((p) => /^wf:.+:v$/.test(p.key)) as Extract<Prim, { k: "text" }>[];
      expect(bars.length).toBe(8);
      expect(vals.map((v) => v.key)).toEqual(expect.arrayContaining(bars.map((r) => `${r.key}:v`)));
      expect(vals.length).toBe(8);
      const boxes = vals.map((v) => { const bw = m(v.lines[0], "small-b"); return { x: v.x - bw / 2, y: v.y - 11, w: bw, h: 13 }; });
      for (const [i, bx] of boxes.entries()) {
        for (const r of bars) expect(hit(bx, r.rect)).toBe(false);
        boxes.forEach((o, j) => { if (j !== i) expect(hit(bx, o)).toBe(false); });
        expect(bx.x).toBeGreaterThanOrEqual(0); expect(bx.x + bx.w).toBeLessThanOrEqual(w);
        expect(bx.y).toBeGreaterThanOrEqual(0); expect(bx.y + bx.h).toBeLessThanOrEqual(H);
      }
    });
  }
});

describe("2. a key 0.10.0 did not draw grows the chart: the plot keeps 0.10.0's height", () => {
  for (const w of [330, 702]) {
    test(`waterfall at ${w}: the plot is as tall as with no legend (0.10.0), the chart grows by the key`, () => {
      const on = waterfall(w, 1), none = waterfall(w, 1, true);
      expect(on.b.prims.some((p) => p.key.startsWith("key:"))).toBe(true);
      expect(plotH(on.b.prims)).toBeCloseTo(plotH(none.b.prims), 0);
      expect(on.b.h ?? on.h).toBeGreaterThan(on.h);
    });
    test(`scatter with a trend layer at ${w}: the plot is as tall as with no legend (0.10.0), the chart grows by the key`, () => {
      const on = scatter(w, 1), none = scatter(w, 1, true);
      expect(plotH(on.b.prims)).toBeCloseTo(plotH(none.b.prims), 0);
      expect(on.b.h ?? on.h).toBeGreaterThan(on.h);
    });
  }
});

// Review of 3906b01: a value never crosses a dashed link, and no value is left out when its own spots are full.
describe("3. waterfall values keep off the dashed links, and none is left out", () => {
  const CASES: [string, string, number][] = [
    ["a zero start and its link (B0's '0' crossed its link)", `kind: waterfall\nx: { values: [B0, B1, B2, B3] }\ndata: [0, -7, "=", "="]`, 4],
    // re-check of 84c0a58: no legend, no axis titles, a tall last total: its value went over the card's top (y -4)
    ["seventeen bars with no legend or axis titles (B16's value left the card)", `kind: waterfall\nlegend: off\nx: { values: [B0, B1, B2, B3, B4, B5, B6, B7, B8, B9, B10, B11, B12, B13, B14, B15, B16] }\ndata: [41, -5, -6, -5, 2, 5, 70000, 4, "=", -8, -4, -10, 1, "=", "=", -10, "="]`, 17],
    ["ten crowded EUR bars (one value was left out)", `kind: waterfall\nx: { values: [A, B, C, D, E, F, G, H, I, J] }\ny: { format: money, currency: EUR }\ndata: [84000, -818, 8857, 10021, 10209, 12007, -9446, 11643, -7675, "="]`, 10],
  ];
  for (const [name, body, n] of CASES) for (const w of [330, 358, 702]) for (const k of [1, 1.25]) {
    test(`${name}, ${w} px, words x${k}: ${n} values, none on a bar, a link or another value`, () => {
      // as the chart-kinds part does (view.tsx): the fence's legend words reach the drawing in opts
      const st = parseChartKinds(body, 1, 1, LIMITS, big()).steps[0], v = specOfView(st.view!), d = { ...v, spec: { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(st.legend, undefined) } } }, h = kindHeight(d.spec, w);
      expect(b0(d.spec)).toBe(/legend: off/.test(body));
      const b = buildChart(d.spec, d.values, { x: 0, y: 0, w, h }, ctx(w, k)), m = ctx(w, k).measure, H = b.h ?? h;
      const bars = b.prims.filter((p) => p.k === "rect" && /^wf:[^:]+$/.test(p.key)) as Extract<Prim, { k: "rect" }>[];
      const links = b.prims.filter((p) => p.k === "path" && /^wf:.+:c$/.test(p.key)).map((p: any) => { const [x0, y0, x1] = (p.d.match(/-?\d*\.?\d+/g) as string[]).map(Number); return { x: x0, y: y0 - 0.5, w: x1 - x0, h: 1 }; });
      const vals = b.prims.filter((p) => /^wf:.+:v$/.test(p.key)) as Extract<Prim, { k: "text" }>[];
      expect(bars.length).toBe(n);
      expect(vals.length).toBe(n);
      const boxes = vals.map((v) => { const bw = m(v.lines[0], "small-b"); return { x: v.x - bw / 2, y: v.y - 11, w: bw, h: 13 }; });
      for (const [i, bx] of boxes.entries()) {
        for (const r of bars) expect(hit(bx, r.rect)).toBe(false);
        for (const l of links) expect(hit(bx, l)).toBe(false);
        boxes.forEach((o, j) => { if (j !== i) expect(hit(bx, o)).toBe(false); });
        // inside the card, both ways
        expect(bx.x).toBeGreaterThanOrEqual(0); expect(bx.x + bx.w).toBeLessThanOrEqual(w);
        expect(bx.y).toBeGreaterThanOrEqual(0); expect(bx.y + bx.h).toBeLessThanOrEqual(H);
      }
    });
  }
});

// Re-check of 2321558: the row over the plot comes only when a value would be left out, and then the chart grows by it (the plot keeps its height).
describe("4. the row over a waterfall's plot comes only when a value needs it, and grows the chart", () => {
  const kindsOf = (body: string, w: number) => {
    const st = parseChartKinds(body, 1, 1, LIMITS, big()).steps[0], v = specOfView(st.view!), spec = { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(st.legend, undefined) } };
    const h = kindHeight(spec, w);
    return { h, b: buildChart(spec, v.values, { x: 0, y: 0, w, h }, ctx(w, 1.25)) };
  };
  const vals = (ps: Prim[]) => ps.filter((p) => p.k === "text" && /^wf:.*:v$/.test(p.key)).length;
  test("358 px, legend off, no axis titles, [100, 10, -5, =]: 4 of 4 values, the plot keeps all its height (310 of 340), no growth", () => {
    const { h, b } = kindsOf(`kind: waterfall\nlegend: off\nx: { values: [A, B, C, D] }\ndata: [100, 10, -5, "="]`, 358);
    expect(h).toBe(340);
    expect(vals(b.prims)).toBe(4);
    expect(b.h).toBeUndefined();
    expect(plotH(b.prims)).toBeCloseTo(310, 0);
  });
  test("358 px, the seventeen bars whose last total had no room: the chart grows by the 14 px row, the plot keeps its height", () => {
    const body = `kind: waterfall\nlegend: off\nx: { values: [B0, B1, B2, B3, B4, B5, B6, B7, B8, B9, B10, B11, B12, B13, B14, B15, B16] }\ndata: [41, -5, -6, -5, 2, 5, 70000, 4, "=", -8, -4, -10, 1, "=", "=", -10, "="]`;
    const { h, b } = kindsOf(body, 358);
    expect(vals(b.prims)).toBe(17);
    expect(b.h).toBe(h + 14);
    // the same 340 px chart with one line of names and no titles has a 310 px plot (the case above): the grown chart keeps it
    const ys = b.prims.filter((p) => p.k === "path" && p.key === "axis:zero").map((p: any) => Number(/^M[-\d.]+ ([-\d.]+)/.exec(p.d)![1]));
    expect(h).toBe(340);
    expect(ys[0]).toBeCloseTo(310 + 6 + 14, 0); // the plot's foot: 6 px top + the 14 px row + the 310 px plot
  });
});

// Re-check of 5d97906: with a y title the plot already starts low, so the row has to be real room for the values (not a shift of every spot);
// the chart grows only when the row places more values. A value no spot can take even then stays in its bar's card (and the table).
describe("5. the row over the plot is room for the values, and grows the chart only when it places more", () => {
  const NAMES = Array.from({ length: 20 }, (_, i) => `B${i}`);
  const BODY = `kind: waterfall\nx: { values: [${NAMES.join(", ")}] }\ny: { label: revenue, format: money, currency: EUR }\ndata: [84000, -691, 186, -175, "=", -90, "=", -726, "=", -199, -441, -715, "=", "=", -444, "=", 23, "=", -610, "="]`;
  const draw = (w: number) => {
    const st = parseChartKinds(BODY, 1, 1, LIMITS, big()).steps[0], v = specOfView(st.view!), spec = { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(st.legend, undefined) } }, h = kindHeight(spec, w);
    return { h, b: buildChart(spec, v.values, { x: 0, y: 0, w, h }, ctx(w, 1.25)), m: ctx(w, 1.25).measure };
  };
  const shownOf = (ps: Prim[]) => ps.filter((p) => p.k === "text" && /^wf:.*:v$/.test(p.key)) as Extract<Prim, { k: "text" }>[];
  test("358 px, words x1.25, y title, twenty EUR bars: 20 of 20 values (B5 was left out), inside the card, off bars, links and values", () => {
    const { h, b, m } = draw(358), H = b.h ?? h, vals = shownOf(b.prims);
    expect(vals.length).toBe(20);
    expect(H).toBeGreaterThan(h);
    const bars = b.prims.filter((p) => p.k === "rect" && /^wf:[^:]+$/.test(p.key)) as Extract<Prim, { k: "rect" }>[];
    const links = b.prims.filter((p) => p.k === "path" && /^wf:.+:c$/.test(p.key)).map((p: any) => { const [x0, y0, x1] = (p.d.match(/-?\d*\.?\d+/g) as string[]).map(Number); return { x: x0, y: y0 - 0.5, w: x1 - x0, h: 1 }; });
    const boxes = vals.map((v) => { const bw = m(v.lines[0], "small-b"); return { x: v.x - bw / 2, y: v.y - 11, w: bw, h: 13 }; });
    for (const [i, bx] of boxes.entries()) {
      for (const r of bars) expect(hit(bx, r.rect)).toBe(false);
      for (const l of links) expect(hit(bx, l)).toBe(false);
      boxes.forEach((o, j) => { if (j !== i) expect(hit(bx, o)).toBe(false); });
      expect(bx.x).toBeGreaterThanOrEqual(0); expect(bx.x + bx.w).toBeLessThanOrEqual(358);
      expect(bx.y).toBeGreaterThanOrEqual(0); expect(bx.y + bx.h).toBeLessThanOrEqual(H);
    }
  });
  test("330 px, the same chart: the extreme case where no spot is left for B1 and B6, even with the row: their values stay in their bars' cards", () => {
    const { b } = draw(330), shown = new Set(shownOf(b.prims).map((p) => p.key.slice(3, -2)));
    const missing = NAMES.filter((n) => !shown.has(n));
    expect(missing).toEqual(["B1", "B6"]);
    const meta = (n: string) => b.marks.find((x) => x.kind === "bar" && x.title === n)?.meta ?? "";
    expect(meta("B1")).toContain("€691");
    expect(meta("B6")).toContain("€83,230");
  });
});

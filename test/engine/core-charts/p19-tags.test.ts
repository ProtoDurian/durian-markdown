// Pass 19, lane tags: an annotation's tag (a goal's, an event's or a ring's chip, a point's chip, a label's words, a note's pin) never sits
// on drawn data: bars, candles and wicks, points, markers, series lines, radar outlines, grid rings and data rings, another annotation's
// line or tag. The charts are the Format page's own ```chart fences with annotations (p19-tags-fences.md), drawn as the page draws them
// (its height at that width, the phone font on a phone, and the page's face, 1.25 times the stage measure), plus the review's repros.
// A tag with no free spot near its place goes to a row above the plot, which grows the chart; a chart whose tags all fit does not grow.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { buildChart, isKindsChart, kindHeight } from "../../../src/engine/charts/build";
import { chartFrom } from "../../../src/engine/charts/legacy";
import { specOfView } from "../../../src/engine/charts/kinds";
import { heightOf, stepExtra } from "../../../src/engine/charts/page";
import { legendOpts } from "../../../src/core/chart-layers";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { nearRect, polysOf, primBox } from "../../../src/engine/charts/xy/shared";
import { ANN_ROW } from "../../../src/engine/charts/xy/frame";
import { Budget } from "../../../src/core/budget";
import { LIMITS } from "../../../src/index";
import type { ChartSpec, Prim } from "../../../src/engine/types";

const FENCES: Record<string, string> = Object.fromEntries([...(await Bun.file(`${import.meta.dir}/p19-tags-fences.md`).text()).matchAll(/^## (.+)\n\n```chart\n([\s\S]*?)```/gm)].map((x) => [x[1], x[2]]));
const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
type Built = { prims: Prim[]; h?: number };
/** a fence drawn as the page draws it, and the tags it puts on data, both at the phone font on a phone; `face`: the page face's width */
function draw(src: string, w: number, face = 1): { b: Built; H: number; hits: string[] } {
  const d = Bun.YAML.parse(src) as any, phone = w < 480, meas = (s: string, f: any) => measure(s, f) * face;
  setPhoneFont(phone);
  try {
    let spec: ChartSpec, values: number[][], H: number;
    if (isKindsChart(d.kind)) {
      const st = parseChartKinds(src, 1, 1, LIMITS, big()).steps[0], v = specOfView(st.view!);
      spec = { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(st.legend, undefined), ...(st.anns?.length ? { ann: JSON.stringify(st.anns) } : {}) } }; values = v.values; H = kindHeight(spec, w);
    } else { const lg = chartFrom(d)!; spec = lg.spec; values = lg.values; H = heightOf(spec, d, phone); }
    const b = buildChart(spec, values, { x: 0, y: 0, w, h: H }, { phone, look: "stage", measure: meas } as any);
    return { b, H, hits: tagsOnData(b.prims, meas) };
  } finally { setPhoneFont(false); }
}
const inside = (x: number, y: number, pts: [number, number][]): boolean => { let c = false; for (let j = 0, k = pts.length - 1; j < pts.length; k = j++) { const [xa, ya] = pts[j], [xb, yb] = pts[k]; if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) c = !c; } return c; };
const meet = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** "tag key on drawn key" for every tag that touches a bar, candle, wick, point, marker, series line, outline, radar ring, or another
 *  annotation's line or tag (grid lines, spokes, axis words and annotation fills are not data) */
function tagsOnData(prims: Prim[], meas: (s: string, f: any) => number): string[] {
  const out: string[] = [];
  // (and an event line's foot diamond: it must not cover a bar either)
  const tags = prims.filter((q) => q.key.startsWith("ann:") && (q.k === "chip" || (q.k === "text" && /ca-label|ca-pin-n/.test(q.cls ?? "")) || (q.k === "dot" && /ca-pin/.test(q.cls ?? "")) || (q.k === "box" && q.shape === "diamond" && /xy-ann-mark/.test(q.cls ?? ""))));
  for (const t of tags) {
    const n = t.key.split(":")[1], r = primBox(t, { measure: meas })!, s = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
    // a note's pin may sit wholly inside the heatmap cell it marks (not across its edge)
    const pin = prims.find((q) => q.key === `ann:${n}:m` && q.k === "dot" && /ca-pin/.test(q.cls ?? "")) as Extract<Prim, { k: "dot" }> | undefined;
    const home = pin && prims.find((q): q is Extract<Prim, { k: "rect" }> => q.k === "rect" && /^h:/.test(q.key) && pin.x - pin.r >= q.rect.x && pin.y - pin.r >= q.rect.y && pin.x + pin.r <= q.rect.x + q.rect.w && pin.y + pin.r <= q.rect.y + q.rect.h);
    for (const q of prims) {
      if (q.key.startsWith(`ann:${n}:`) || /^(g:|axis|title|key|spoke)/.test(q.key) || /xy-grid|xy-axis|xy-ann-fill/.test(q.cls ?? "") || (/ch-grid/.test(q.cls ?? "") && !q.key.startsWith("ring:"))) continue;
      if ((q.k === "text" && !q.key.startsWith("ann:")) || q === home) continue;
      // a filled shape (a funnel's stage): its edges and its inside
      if (q.k === "path") { const ps = polysOf(q.d), cx = s.x + s.w / 2, cy = s.y + s.h / 2; if (ps.some((p) => nearRect(p, s, 0)) || ((q.fill === "role" || q.fill === "soft") && ps.some((p) => inside(cx, cy, p)))) out.push(`${t.key} on ${q.key}`); continue; }
      const b = primBox(q, { measure: meas }); if (b && meet(s, b)) out.push(`${t.key} on ${q.key}`);
    }
  }
  return out;
}
/** pass 20 ANNOT: the charts are also drawn at 268 to 331 px (the chart on a 360 to 430 px phone, the page's gutters off). A pointer never
 *  passes under another tag (pointOne leaves out one that would: the marker on its value stays). Below 360 px a label's leader may pass under
 *  another label of the same point (two labels on one point, a test chart); a tag on data or on any other line still fails there. */
const onData = (hits: string[], prims: Prim[], w: number): string[] => (w >= 360 ? hits : hits.filter((h) => { const k = h.split(" on ")[1], q = prims.find((p) => p.key === k); return !(q && /ca-leader/.test(q.cls ?? "")); })); // (a pointer never: pass 20 ANNOT)

// a pie's, a polar area's or a sunburst's point tag marks its slice and sits on it (by design); a funnel's and a calendar's pins keep off
const PLACED = Object.keys(FENCES).filter((k) => !/^(pie|polar area|sunburst) /.test(k));
const WIDTHS = [268, 281, 295, 315, 330, 331, 360, 375, 390, 393, 412, 430, 768, 1024, 1280, 1366, 1440, 1920]; // (268 to 331: the chart on a 360 to 430 px phone, the page's gutters off)

describe("an annotation's tag never sits on the data (the Format page's charts)", () => {
  for (const name of PLACED) for (const w of WIDTHS) for (const face of [1, 1.25]) test(`${name} at ${w}${face > 1 ? ", the page's face" : ""}`, () => {
    const { b, hits } = draw(FENCES[name], w, face);
    expect(b.prims.some((q) => q.key.startsWith("ann:"))).toBe(true);
    expect(onData(hits, b.prims, w)).toEqual([]);
  });
});

// the review's repros (gpt-6.2-sol on 81c1d90): each had a tag on data
const REPRO: Record<string, string> = {
  "a goal at 50 over bars all at 100": `kind: bar\nx: [A, B, C]\ny: { max: 100 }\nseries:\n  - name: S\n    data: [100, 100, 100]\nannotations:\n  - { y: 50, label: Goal }\n`,
  "a sideways bar chart's event at B": `kind: bar\nhorizontal: true\nx: [A, B, C]\ny: { max: 100 }\nseries:\n  - name: S\n    data: [100, 100, 100]\nannotations:\n  - { at: B, label: Event }\n`,
  "a goal on a waterfall": `kind: waterfall\nx: { label: driver, values: [October, New customers, Upgrades, Customers who left, Refunds, Subtotal, Price rise, November] }\ny: { label: revenue, format: money, currency: EUR }\ndata: [84000, 12500, 6200, -9100, -2300, "=", 4800, "="]\nannotations:\n  - { y: 93000, label: Target }\n`,
  "a goal on a histogram": `kind: histogram\nx: { label: latency, format: duration-ms }\ny: { label: requests }\nbins: 6\ndata: [10, 20, 30, 40, 50, 55, 56, 57, 58, 59, 60, 60, 60, 60, 60, 58, 57, 59, 56, 58]\nannotations:\n  - { y: 3, label: Floor }\n`,
  "a radar ring under the outline": `kind: radar\nx: [Speed, Uptime, Easy setup, Control, Low cost]\ny: { min: 0, max: 5 }\nseries:\n  - name: A\n    data: [5, 5, 5, 5, 5]\n  - name: B\n    data: [4.2, 4.6, 4.4, 4.5, 4.3]\nannotations:\n  - { y: 4.5, label: Good enough }\n`,
  "a goal on a candlestick": `kind: candlestick\nx: [a, b, c, d]\nseries:\n  - name: p\n    data: [[10, 14, 8, 12], [12, 15, 11, 13], [13, 13, 9, 10], [10, 16, 9, 15]]\nannotations:\n  - { y: 12.5, label: Stop loss }\n  - { at: [b, 15], label: High }\n`,
};
describe("the review's repros: no tag on data", () => {
  for (const [name, src] of Object.entries(REPRO)) for (const w of WIDTHS) test(`${name} at ${w}`, () => {
    const { b, hits } = draw(src, w);
    expect(b.prims.some((q) => q.key.startsWith("ann:") && q.k === "chip")).toBe(true);
    expect(hits).toEqual([]);
  });
  test("a goal tag with no free spot on the plot opens a row above it: the chart grows by one row", () => {
    const { b, H } = draw(REPRO["a goal at 50 over bars all at 100"], 330); expect(b.h).toBe(H + ANN_ROW);
    expect((b.prims.find((q) => q.key === "ann:0:c") as Extract<Prim, { k: "chip" }>).y).toBeLessThan(Math.min(...b.prims.filter((q) => q.key.startsWith("b:")).map((q) => (q as Extract<Prim, { k: "rect" }>).rect.y)));
  });
});

describe("a chart whose tags all fit does not grow", () => {
  // the same chart without its annotations: only the rows of event and range tags above a vertical chart's plot add height
  const rows = (src: string) => { const d = Bun.YAML.parse(src) as any; if (d.horizontal || isKindsChart(d.kind) || ["radar", "pie", "polar-area", "heatmap", "calendar-heatmap"].includes(d.kind)) return 0; return Math.min(3, (d.annotations ?? []).filter((a: any) => a.goal === undefined && ((a.at !== undefined && !Array.isArray(a.at)) || a.x !== undefined || a.from !== undefined)).length); };
  // on a phone two tags find no free spot by their place and take a row above the plot (one row more): the goal chart's "Weekend target"
  // (the Visitors line, the Capacity and range lines fill its stretch) and the heatmap's pin (its cell is too small to hold it off the 14)
  // and the calendar's pin: off every day cell, with no free spot round its day it takes a row above the calendar (fix3)
  // pass 20 ANNOT: a tag's words now end with the value it is pinned to ("Team target · 20"), so on a phone the bar chart's tags take two rows
  // more and the candles' one more; the calendar's pin finds a free spot in the gap over its month (pointing at its day), so takes no row
  // and the goal chart's "Weekend target" finds a free spot by its line (with a pointer) instead of a row above the plot
  const EXTRA: Record<string, number> = { "heatmap (chart1) at 390": 1, "bar (chart1) at 390": 1, "candles with layers (chart1) at 390": 1 };
  for (const name of Object.keys(FENCES)) for (const w of [390, 1280]) test(`${name} at ${w}`, () => {
    const src = FENCES[name], bare = src.replace(/\nannotations:\n(  .*\n|    .*\n)*/, "\n");
    const a = draw(src, w), z = draw(bare, w);
    expect(a.b.h ?? a.H).toBe((z.b.h ?? z.H) + (rows(src) + (EXTRA[`${name} at ${w}`] ?? 0)) * ANN_ROW);
  });
});

// a stepped chart: every step is its own height (0.10.0's: a sideways bar chart grows with its series) plus the same room above it, the most
// any step needs over its own (its legend, its rows of event tags and of tags with no free spot; page.tsx stepExtra, scanned once per width).
// A step with less fills the rest with empty rows of tags (ctx.keepH), so the rows and the plot never change between steps.
type Step = { spec: ChartSpec; values: number[][] };
describe("a stepped chart keeps one height in every step", () => {
  const xy = (src: string, w: number) => {
    const d = Bun.YAML.parse(src) as any, phone = w < 480;
    const steps: Step[] = (d.steps as unknown[]).map((_, k) => { const g = chartFrom(d, {}, k)!; return { spec: g.spec, values: g.values }; });
    return { phone, steps, baseOf: (s: Step) => heightOf(s.spec, d, phone) };
  };
  const kinds = (src: string, w: number) => {
    const pk = parseChartKinds(src, 1, 1, LIMITS, big());
    const steps: Step[] = pk.steps.map((s: any) => { const v = specOfView(s.view!); return { spec: { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(s.legend, undefined), ...(s.anns?.length ? { ann: JSON.stringify(s.anns) } : {}) } } as ChartSpec, values: v.values }; });
    return { phone: w < 480, steps, baseOf: (s: Step) => kindHeight(s.spec, w) };
  };
  const CASES: [string, string, typeof xy, boolean][] = [
    // step 1's bars leave the goal's tag a spot, step 2's fill the plot (on a phone its tag takes a row)
    ["a goal over bars that fill up", `kind: bar\ntitle: Load\nx: [A, B, C]\ny: { max: 100 }\nseries:\n  - name: S\n    data: [20, 20, 20]\nannotations:\n  - { y: 50, label: Goal }\nsteps:\n  - title: Quiet.\n  - title: Full.\n    series:\n      - name: S\n        data: [100, 100, 100]\n`, xy, true],
    // step 1 has no annotation, step 2 an event (its row of event tags above the plot)
    ["an event in step 2 only", `kind: bar\nx: [A, B, C]\nseries:\n  - name: S\n    data: [20, 20, 20]\nsteps:\n  - title: Before.\n  - title: The event.\n    annotations:\n      - { at: B, label: Event }\n`, xy, true],
    // a waterfall (a kinds chart): step 2's goal takes a row
    ["a waterfall goal in step 2", `kind: waterfall\ntitle: Bridge\nx: { values: [Start, Up, Down, End] }\ndata: [10, 2, -1, "="]\nsteps:\n  - title: Small.\n  - title: Big.\n    annotations:\n      - { y: 11, label: A long target name here }\n`, kinds, true],
    // a sideways bar chart whose step 2 adds a series and an event: its own height grows with the series (as in 0.10.0); the room above is the same
    ["a sideways chart adding a series and an event", `kind: bar\nhorizontal: true\nx: [A, B, C, D, E, F]\nseries:\n  - name: S\n    data: [20, 20, 20, 20, 20, 20]\nsteps:\n  - title: One.\n  - title: Two.\n    series:\n      - name: S\n        data: [20, 20, 20, 20, 20, 20]\n      - name: T\n        add: true\n        data: [30, 30, 30, 30, 30, 30]\n    annotations:\n      - { at: B, label: Event }\n`, xy, false],
  ];
  for (const [name, src, read, samePlot] of CASES) for (const w of [330, 390, 1280]) test(`${name} at ${w}`, () => {
    const { phone, steps, baseOf } = read(src, w);
    setPhoneFont(phone);
    try {
      const ctx = { phone, look: "stage", measure } as any, max: number[][] = [];
      for (const s of steps) s.values.forEach((row, i) => row.forEach((x, j) => { max[i] ??= []; if (Number.isFinite(x) && !(max[i][j] >= x)) max[i][j] = x; }));
      const extra = stepExtra(steps, w, baseOf, ctx);
      const alone = steps.map((s, k) => (buildChart(s.spec, s.values, { x: 0, y: 0, w, h: baseOf(s) }, { ...ctx, max, step: k, prev: null, lit: [] }).h ?? baseOf(s)) - baseOf(s));
      expect(extra).toBe(Math.max(0, ...alone));
      const both = steps.map((s, k) => buildChart(s.spec, s.values, { x: 0, y: 0, w, h: baseOf(s) }, { ...ctx, max, step: k, prev: null, lit: [], keepH: baseOf(s) + extra }));
      // each step: its own (0.10.0) height plus the same room
      expect(both.map((b, k) => (b.h ?? baseOf(steps[k])) - baseOf(steps[k]))).toEqual(steps.map(() => extra));
      for (const b of both) expect(tagsOnData(b.prims, measure)).toEqual([]);
      // the plot keeps its place and size in every step where the steps' own heights match (the glide moves only the data)
      if (samePlot) { const grid0 = (b: { prims: Prim[] }) => b.prims.filter((q) => /^g:y:/.test(q.key)).map((q) => (q as Extract<Prim, { k: "path" }>).d).join("|"); expect(new Set(both.map(grid0)).size).toBe(1); }
    } finally { setPhoneFont(false); }
  });
  test("drawn alone, the steps of the cases differ in room (what keepH fixes)", () => {
    for (const [, src, read] of CASES.filter((c) => c[3])) { const { phone, steps, baseOf } = read(src, 330); setPhoneFont(phone); try { const r = steps.map((s) => (buildChart(s.spec, s.values, { x: 0, y: 0, w: 330, h: baseOf(s) }, { phone, look: "stage", measure, max: steps[steps.length - 1].values } as any).h ?? baseOf(s)) - baseOf(s)); expect(new Set(r).size).toBeGreaterThan(1); } finally { setPhoneFont(false); } }
  });
  test("a sideways chart's own height still grows with a step's series, as in 0.10.0", () => {
    const { steps, baseOf } = xy(CASES[3][1], 330); expect(baseOf(steps[1])).toBeGreaterThan(baseOf(steps[0]));
  });
  test("the scan runs once per width, not on every step", () => {
    const { phone, steps, baseOf } = xy(CASES[0][1], 330);
    let calls = 0; const count: typeof buildChart = (...a) => { calls++; return buildChart(...a); };
    const ctx = { phone, look: "stage", measure } as any;
    setPhoneFont(phone);
    try {
      const a = stepExtra(steps, 330, baseOf, ctx, count); expect(calls).toBe(steps.length);
      for (let k = 0; k < 40; k++) expect(stepExtra(steps, 330, baseOf, ctx, count)).toBe(a); // 40 steps or play ticks: no new scan
      expect(calls).toBe(steps.length);
      stepExtra(steps, 390, baseOf, ctx, count); expect(calls).toBe(2 * steps.length); // another width: one scan more
    } finally { setPhoneFont(false); }
  });
});

// two labels on one point: each leader starts in the other's dot; both find words of their own, off the bars and off each other
describe("two labels on one point", () => {
  for (const w of [330, 1280]) test(`at ${w}x300`, () => {
    const src = `kind: bar\nx: [A, B, C]\ny: { max: 100 }\nseries:\n  - name: S\n    data: [100, 100, 100]\nannotations:\n  - { at: [B, 50], label: First note here, kind: label }\n  - { at: [B, 50], label: Second note here, kind: label }\n`;
    const phone = w < 480, lg = chartFrom(Bun.YAML.parse(src))!;
    setPhoneFont(phone);
    try {
      const b = buildChart(lg.spec, lg.values, { x: 0, y: 0, w, h: 300 }, { phone, look: "stage", measure } as any);
      const t = b.prims.filter((q): q is Extract<Prim, { k: "text" }> => q.k === "text" && /ca-label/.test(q.cls ?? ""));
      expect(t.length).toBe(2);
      const [r0, r1] = t.map((q) => primBox(q, { measure })!);
      expect(meet(r0, r1)).toBe(false);
      expect(onData(tagsOnData(b.prims, measure), b.prims, w)).toEqual([]);
    } finally { setPhoneFont(false); }
  });
});

// the re-check of 9542cff: more tags with no free spot than 3 rows held (bars), and a radar's rings with no free spot (no rows at all)
describe("every tag finds a free spot: rows are added until none is left on data", () => {
  const goals = [20, 30, 40, 50, 60, 70].map((y, i) => `  - { y: ${y}, label: Very long goal number ${i + 1} }`).join("\n");
  const rings = [1, 2, 3, 4, 5].map((y, i) => `  - { y: ${y}, label: Very long goal number ${i + 1} }`).join("\n");
  const CASES: Record<string, string> = {
    "six long goals over full bars": `kind: bar\nx: [A, B, C]\ny: { max: 100 }\nseries:\n  - name: S\n    data: [100, 100, 100]\nannotations:\n${goals}\n`,
    "five long rings on a full radar": `kind: radar\nx: [a, b, c, d, e]\ny: { min: 0, max: 5 }\nseries:\n  - name: S\n    data: [5, 5, 5, 5, 5]\nannotations:\n${rings}\n`,
  };
  for (const [name, src] of Object.entries(CASES)) for (const w of [330, 1280]) test(`${name} at ${w}x300`, () => {
    const phone = w < 480, lg = chartFrom(Bun.YAML.parse(src))!;
    setPhoneFont(phone);
    try {
      const b = buildChart(lg.spec, lg.values, { x: 0, y: 0, w, h: 300 }, { phone, look: "stage", measure } as any);
      expect(b.prims.filter((q) => q.key.startsWith("ann:") && q.k === "chip").length).toBe(name.startsWith("six") ? 6 : 5);
      expect(onData(tagsOnData(b.prims, measure), b.prims, w)).toEqual([]);
      if (w === 330) expect(b.h ?? 300).toBeGreaterThan(300);
    } finally { setPhoneFont(false); }
  });
});

// the last re-check (df1776d): a funnel's soft stages are data (a pin sat inside stage A), the calendar keeps a stepped height, and two event
// diamonds moved off data never land on one spot
describe("fix4: soft stages, a stepped calendar, diamonds one after another", () => {
  test("a funnel whose stages fill the width: the pin keeps off every bar (beside the gap words or a row above them)", () => {
    for (const w of [330, 1280]) {
      const { b, H, hits } = draw(`kind: funnel\nlegend: off\ndata:\n  - [A, 100]\n  - [B, 100]\n  - [C, 100]\nannotations:\n  - { on: A, kind: note, label: Note, text: The first stage. }\n`, w);
      expect(b.prims.some((q) => q.key === "ann:0:m")).toBe(true);
      expect(hits).toEqual([]);
      if (w === 330) expect(b.h ?? H).toBeLessThanOrEqual(H + ANN_ROW);
    }
  });
  test("a calendar whose note comes in step 2 keeps one height in both steps", () => {
    const d = Bun.YAML.parse(FENCES["calendar heatmap (chart1)"]) as any, anns = d.annotations; delete d.annotations;
    d.steps = [{ title: "Before." }, { title: "The note.", annotations: anns }];
    const src = Bun.YAML.stringify(d);
    for (const w of [390, 1280]) {
      const phone = w < 480, pk = parseChartKinds(src, 1, 1, LIMITS, big());
      const steps: Step[] = pk.steps.map((s: any) => { const v = specOfView(s.view!); return { spec: { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(s.legend, undefined), ...(s.anns?.length ? { ann: JSON.stringify(s.anns) } : {}) } } as ChartSpec, values: v.values }; });
      const baseOf = (s: Step) => kindHeight(s.spec, w), ctx = { phone, look: "stage", measure } as any;
      setPhoneFont(phone);
      try {
        const extra = stepExtra(steps, w, baseOf, ctx);
        expect(extra).toBe(0); // pass 20 ANNOT: the pin sits in the gap over its month, pointing at its day: no row above (both steps one height)
        const hs = steps.map((s, k) => buildChart(s.spec, s.values, { x: 0, y: 0, w, h: baseOf(s) }, { ...ctx, step: k, prev: null, lit: [], keepH: baseOf(s) + extra }).h ?? baseOf(s));
        expect(hs).toEqual(steps.map((s) => baseOf(s) + extra));
      } finally { setPhoneFont(false); }
    }
  });
  test("two events at one x on a scatter: their diamonds never share a spot, none on data", () => {
    const lg = chartFrom(Bun.YAML.parse(`kind: scatter\nseries:\n  - name: s\n    data: [[0, 1], [10, 2]]\nannotations:\n  - { at: 1, label: First }\n  - { at: 1, label: Second }\n`))!;
    setPhoneFont(true);
    try {
      const b = buildChart(lg.spec, lg.values, { x: 0, y: 0, w: 330, h: 300 }, { phone: true, look: "stage", measure } as any);
      const ds = b.prims.filter((q): q is Extract<Prim, { k: "box" }> => q.k === "box" && q.shape === "diamond");
      for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) expect(meet(ds[i].rect, ds[j].rect)).toBe(false);
      expect(tagsOnData(b.prims, measure)).toEqual([]);
    } finally { setPhoneFont(false); }
  });
});

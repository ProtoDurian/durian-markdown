// Pass 19, lane pfix: on a phone (390 wide, a 330 px chart) 0.11.0 drew several charts smaller than 0.10.0. The legend's 44 px rows and the
// "Show all" room were taken out of a fixed height, so plots, pies and rings shrank and an axis range changed. Every test starts from the
// Format page's own ```chart fence and checks the plot box, axis range or ring against 0.10.0's numbers for the same data (worked out with
// v0.10.0's code, same width and height). The words are measured 1.25 times the stage measure: the page's face is that much wider, and
// that is what wrapped "Show all" onto a row of its own in the browser.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { buildChart, kindHeight, type PMark } from "../../../src/engine/charts/build";
import { chartFrom } from "../../../src/engine/charts/legacy";
import { specOfView } from "../../../src/engine/charts/kinds";
import { heightOf } from "../../../src/engine/charts/page";
import { legendOpts } from "../../../src/core/chart-layers";
import { readModel } from "../../../src/engine/charts/core/build";
import { anchorsOf } from "../../../src/engine/charts/core/partition";
import { tapPads, TAP_PX } from "../../../src/engine/charts/marks";
import { SHOW_ALL } from "../../../src/engine/charts/core/legend";
import { Budget } from "../../../src/core/budget";
import { LIMITS } from "../../../src/index";
import type { ChartSpec, Prim } from "../../../src/engine/types";

const W = 330;
const ctx = (w = W) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure: (s: string, f: any) => measure(s, f) * 1.25 } as any; };
const yaml = (s: string) => Bun.YAML.parse(s) as any;
const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
/** a ```chart fence drawn as the page draws it: its own height at this width */
const chartValues = (src: string): number[][] => specOfView(parseChartKinds(src, 1, 1, LIMITS, big()).steps[0].view!).values;
function chart(src: string, w = W, opts: Record<string, string> = {}) {
  const d = yaml(src), kinds = ["histogram", "funnel", "treemap", "sunburst"].includes(d.kind);
  let spec: ChartSpec, values: number[][], h: number;
  if (kinds) {
    // as the chart-kinds part does (view.tsx): the legend words and the annotations reach the drawing in opts
    const st = parseChartKinds(src, 1, 1, LIMITS, big()).steps[0], v = specOfView(st.view!);
    spec = { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(st.legend, undefined), ...(st.anns?.length ? { ann: JSON.stringify(st.anns) } : {}) } }; values = v.values; h = kindHeight(spec, w);
  }
  else { const lg = chartFrom(d)!; spec = lg.spec; values = lg.values; h = heightOf(spec, d, w < 480); }
  spec = { ...spec, opts: { ...spec.opts, ...opts } };
  return { h, spec, b: buildChart(spec, values, { x: 0, y: 0, w, h }, ctx(w)) };
}
const grid = (ps: Prim[]) => ps.filter((p) => /^g:y:/.test(p.key)).map((p: any) => ({ v: p.key.slice(4), y: Number(/^M[-\d.]+ ([-\d.]+)/.exec(p.d)![1]) }));
const span = (ps: Prim[], re: RegExp) => { const n = ps.filter((p: any) => re.test(p.key) && p.k === "path").flatMap((p: any) => (p.d.match(/-?\d*\.?\d+/g) ?? []).map(Number)); const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
const keys = (ms: PMark[]) => ms.filter((m) => m.kind === "key");

const GROUPED = `kind: bar
title: Deploys per region, by result
x: { label: region, values: [us-west, eu-west, ap-south] }
y: { label: deploys }
series:
  - name: passed
    data: [42, 31, 18]
  - name: rolled back
    data: [3, 2, 4]
  - name: failed
    data: [5, 4, 6]`;
const LINE = `kind: line
title: Library loans per month
x: { label: month, values: [Jan, Feb, Mar, Apr, May, Jun, Jul, Aug] }
y: { label: loans, min: 0 }
series:
  - { name: This year, tone: 1, line: solid, marker: circle, data: [820, 860, 910, 990, 1040, 1010, 1180, 1220] }
  - { name: Forecast, tone: 5, line: dashed, marker: diamond, data: [null, null, null, null, null, 1010, 1100, 1190] }
  - { name: Last year, tone: 6, line: dotted, marker: none, data: [760, 790, 840, 900, 930, 950, 990, 1010] }`;
const STACKED = `kind: area
stacked: true
title: Requests per hour, from the cache and from the app
x: { label: hour, values: ["10:00", "11:00", "12:00", "13:00", "14:00"] }
y: { label: requests }
series:
  - { name: from the cache, data: [120, 140, 180, 210, 190] }
  - { name: from the app, data: [80, 95, 120, 160, 130] }`;
const BUBBLE = `kind: bubble
title: Templates by questions, run time and downloads
x: { label: questions }
y: { label: seconds }
series:
  - name: templates
    data: [[3, 8, 120], [6, 14, 480], [9, 30, 60], [12, 41, 900], [15, 52, 240]]`;
const PIE = `kind: pie
title: Time in one create
x: { values: [Ask, Validate, Generate, Write] }
series:
  - { name: seconds, data: [4, 5, 12, 5] }
annotations:
  - { on: Generate, kind: note, label: Longest step, text: Making the files takes almost half of the run. }
  - { on: Ask, label: Quick }`;
const POLAR = `kind: polar
title: Calls by hour of the day
x: { values: [Morning, Noon, Afternoon, Evening, Night] }
series:
  - { name: calls, data: [34, 52, 61, 28, 9] }
annotations:
  - { y: 45, label: Target }
  - { on: Afternoon, kind: note, label: Peak, text: The busiest part of the day. }`;
const FUNNEL = `kind: funnel
title: From visit to paid
tone: c1
legend: off
annotations:
  - { on: Created an account, kind: note, label: Biggest drop, text: Most people leave at the sign-up form. }
data:
  - [Visited the site, 48200]
  - [Opened the sign-up page, 19600]
  - [Created an account, 8700]
  - [Started a trial, 4100]
  - [Paid, 1350]`;
const TREEMAP = `kind: treemap
title: Where the disk went
y: { label: disk use, format: bytes }
data:
  - name: Media
    children: [{ name: Videos, value: 412000000000 }, { name: Photos, value: 186000000000 }, { name: Audio, value: 64000000000 }]
  - name: Code
    children: [{ name: Repos, value: 86000000000 }, { name: Build cache, value: 88000000000 }]
  - name: Documents
    children: [{ name: Reports, value: 27000000000 }, { name: Scans, value: 52000000000 }]
  - { name: Backups, value: 140000000000 }
  - { name: Trash, value: 9000000000 }`;
const SUNBURST = `kind: sunburst
title: Lines of code by team and area (thousands)
depth: 3
data:
  - name: Platform
    children:
      - name: Runtime
        children: [{ name: Scheduler, value: 38 }, { name: Memory, value: 24 }, { name: Network, value: 31 }]
      - name: Storage
        children: [{ name: Engine, value: 44 }, { name: Replication, value: 22 }]
  - name: Product
    children:
      - name: Web
        children: [{ name: Editor, value: 52 }, { name: Reader, value: 29 }, { name: Share, value: 14 }]
      - name: Mobile
        children: [{ name: iOS, value: 36 }, { name: Android, value: 33 }]
  - name: Data
    children: [{ name: Pipelines, value: 41 }, { name: Search, value: 27 }]
  - { name: Docs, value: 18 }`;
// package fixtures (fixtures/format/26 and 17): three legend rows on a phone; a long name on a row of its own
const CANDLE = `kind: candlestick
title: Two weeks of a share price, with its 3-day average
x: { label: day, values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }
y: { label: price, min: 90 }
series:
  - name: price
    data: [[100, 106, 98, 104], [104, 109, 102, 107], [107, 111, 105, 106], [106, 108, 101, 102], [102, 105, 97, 99], [99, 104, 96, 103], [103, 110, 102, 109], [109, 113, 107, 112], [112, 114, 108, 109], [109, 112, 106, 111]]
  - { name: 3-day average, kind: line, tone: 6, data: [null, null, 105.7, 105, 102.3, 101.3, 103.7, 108, 110, 110.7] }`;
const LINE2 = `kind: line
title: Script runs per create, by number of questions
x: { label: questions, values: [1, 2, 3, 4, 5, 6] }
y: { label: runs }
series:
  - { name: init calls, data: [2, 3, 4, 5, 6, 7] }
  - { name: with one validate call per question, data: [3, 5, 7, 9, 11, 13] }`;
const HIST = `kind: histogram
title: How long a request takes
x: { label: latency, format: duration-ms }
y: { label: requests }
bins: 24
marks: [p50, p95, p99]
data: [110, 76, 109, 78, 74, 47, 80, 87, 88, 40, 122, 89, 100, 80, 77, 78, 44, 122, 113, 95, 133, 149, 38, 70, 50, 79, 51, 74, 75, 106, 53, 78, 66, 69, 63, 118, 63, 58, 148, 89, 110, 97, 77, 73, 76, 61, 96, 70, 57, 61, 86, 110, 81, 76, 40, 88, 76, 89, 45, 83, 68, 79, 83, 90, 74, 51, 78, 56, 73, 59, 58, 35, 73, 55, 142, 197, 59, 87, 142, 89, 104, 100, 51, 38, 60, 129, 101, 56, 65, 97, 59, 93, 80, 78, 68, 64, 97, 157, 54, 28, 99, 81, 60, 109, 56, 75, 64, 30, 43, 71, 29, 106, 59, 89, 76, 96, 100, 71, 78, 76, 44, 61, 67, 76, 129, 64, 44, 67, 122, 124, 77, 215, 186, 99, 83, 111, 82, 28, 95, 46, 69, 77, 94, 98, 60, 60, 64, 77, 84, 58, 60, 33, 44, 59, 52, 77, 71, 67, 79, 57, 92, 129, 107, 71, 70, 55, 97, 40, 152, 97, 71, 39, 68, 108, 91, 46, 43, 56, 97, 79, 36, 42, 66, 63, 93, 96, 95, 70, 47, 56, 31, 97, 63, 116, 91, 90, 119, 100, 85, 140, 96, 111, 59, 91, 52, 80, 47, 55, 70, 98, 60, 51, 112, 37, 103, 81, 71, 118, 55, 55, 178, 187, 98, 98, 44, 43, 134, 74, 133, 50, 67, 45, 83, 71, 90, 110, 28, 99, 97, 59, 56, 55, 88, 79, 73, 76, 54, 88, 92, 36, 113, 85, 65, 44, 61, 79, 84, 83, 116, 102, 35, 91, 76, 120, 89, 59, 53, 31, 83, 82, 129, 87, 70, 80, 69, 82, 81, 87, 102, 74, 114, 80, 61, 42, 37, 71, 87, 93, 47, 68, 93, 40, 67, 50, 44, 81, 140, 108, 119, 46, 34, 81, 42, 116, 99, 93, 91, 223, 83, 107, 50, 60, 106, 71, 55, 94, 110, 82, 71, 64, 67, 90, 43, 68, 54, 62, 70, 120, 49, 166, 115, 85, 89, 68, 64, 64, 83, 119, 84, 72, 194, 60, 38, 43, 76, 121, 36, 83, 73, 106, 65, 84, 86, 172, 58, 47, 96, 83, 107, 38, 92, 205, 144, 69, 69, 48, 97, 31, 99, 93, 95, 36, 96, 97, 114, 62, 60, 40, 58, 68, 70, 51, 101, 27, 148, 51, 44, 111, 40, 83, 43, 75, 137, 43, 159, 119, 65, 68, 76, 69]`;

describe("axis charts at 390: the plot box and the axis range are 0.10.0's (the legend grows the chart)", () => {
  // 0.10.0 at 330 x 300, words 1.25 times the stage measure: the value axis' ticks and the px from the top tick to 0
  const cases: [string, string, string[], number][] = [
    ["grouped bars", GROUPED, ["0", "20", "40", "60"], 202],
    ["line", LINE, ["0", "500", "1000", "1500"], 202],
    ["stacked area", STACKED, ["0", "100", "200", "300", "400"], 202],
    ["bubble", BUBBLE, ["0", "20", "40", "60"], 186],
    ["candlestick with its average (package fixture 26)", CANDLE, ["90", "100", "110", "120"], 166],
    ["line with a long name (package fixture 17)", LINE2, ["0", "5", "10", "15"], 184],
  ];
  for (const [name, src, ticks, tall] of cases) test(name, () => {
    const { b } = chart(src), g = grid(b.prims);
    expect(g.map((t) => t.v)).toEqual(ticks);
    expect(Math.round(g[0].y - g[g.length - 1].y)).toBe(tall);
  });
  test("a legend that fits one row with 'Show all' (bubble): the chart does not grow, it is drawn as before", () => {
    const { b } = chart(BUBBLE), k = keys(b.marks);
    expect(b.h).toBeUndefined();
    expect(new Set(k.map((m) => m.rect.y)).size).toBe(1);
  });
  test("'Show all' shares the last row when its words fit (its trailing gap may pass the edge)", () => {
    const { b } = chart(BUBBLE, W, { hidden: "0" }), k = keys(b.marks), all = k.find((m) => m.series === SHOW_ALL)!;
    expect(all).toBeDefined();
    expect(all.rect.y).toBe(k[0].rect.y);
    expect(all.rect.x + all.rect.w).toBeLessThanOrEqual(W);
  });
  test("grouped bars, one series hidden: every button (and 'Show all') has a 44 px tap height", () => {
    const { b } = chart(GROUPED, W, { hidden: "1" }), k = keys(b.marks), p = tapPads(k, b.h);
    k.forEach((m, i) => expect(m.rect.h + p[i].up + p[i].down).toBeGreaterThanOrEqual(TAP_PX - 0.01));
  });
});

describe("round charts at 390: the circle keeps at least 0.10.0's size", () => {
  test("pie: 0.10.0's ring was 236 px across (two columns of key under it); now at least that, the legend under it", () => {
    const { h, b } = chart(PIE), s = span(b.prims, /^slice:/);
    expect(s.w).toBeGreaterThanOrEqual(236);
    expect(b.h!).toBeGreaterThan(h);
    expect(Math.min(...keys(b.marks).map((m) => m.rect.y))).toBeGreaterThan(s.y1);
  });
  test("polar area: the wedges are at least 0.10.0's (119 px across for this data)", () => {
    const s = span(chart(POLAR).b.prims, /^slice:/);
    expect(s.w).toBeGreaterThanOrEqual(119);
  });
  test("sunburst: the rings fill 0.10.0's square (the legend under it is added)", () => {
    const { h, b } = chart(SUNBURST), arcs = b.marks.filter((m) => m.kind === "arc");
    const top = Math.min(...arcs.map((m) => m.rect.y)), bot = Math.max(...arcs.map((m) => m.rect.y + m.rect.h));
    expect(h).toBe(330);
    expect(bot - top).toBeGreaterThan(330 * 0.94);
    expect(Math.min(...keys(b.marks).map((m) => m.rect.y))).toBeGreaterThanOrEqual(bot - 1);
  });
  test("a legend at the foot keeps no empty 'Show all' row: the first hide adds it under the others, nothing above moves", () => {
    const a = chart(PIE).b, hid = chart(PIE, W, { hidden: "1" }).b;
    const ka = keys(a.marks), kh = keys(hid.marks).filter((m) => m.series !== SHOW_ALL), all = keys(hid.marks).find((m) => m.series === SHOW_ALL)!;
    expect(ka.some((m) => m.series === SHOW_ALL)).toBe(false);
    expect(kh.map((m) => [m.rect.x, m.rect.y])).toEqual(ka.map((m) => [m.rect.x, m.rect.y]));
    // p21e: under the others, or on the last row after them when it has room there (the cells keep the room of a 100% share), never over an item
    const lastY = Math.max(...ka.map((m) => m.rect.y));
    expect(all.rect.y).toBeGreaterThanOrEqual(lastY);
    if (all.rect.y === lastY) expect(all.rect.x).toBeGreaterThanOrEqual(Math.max(...ka.filter((m) => m.rect.y === lastY).map((m) => m.rect.x + m.rect.w)));
    expect(hid.h!).toBeGreaterThanOrEqual(a.h!); // p21e: no taller when "Show all" fits on the last row
    // the ring stays where it was (a hidden slice leaves; the circle does not move or shrink)
    const ring = (x: typeof a) => x.prims.find((p) => p.key === "slice:0:0") as any;
    expect(/^M([-\d.]+) /.exec(ring(hid).d)![1]).toBe(/^M([-\d.]+) /.exec(ring(a).d)![1]);
  });
});

describe("tree and funnel charts at 390", () => {
  test("treemap: the blocks keep 0.10.0's room (no legend then): the legend above grows the chart", () => {
    const { h, b } = chart(TREEMAP), tiles = b.marks.filter((m) => m.kind === "tile");
    const top = Math.min(...tiles.map((m) => m.rect.y)), bot = Math.max(...tiles.map((m) => m.rect.y + m.rect.h));
    expect(bot - top).toBeGreaterThanOrEqual(h - 2);
  });
  test("funnel with legend: off: no empty band under it (a name that wraps grows its row by a line)", () => {
    const { h, b } = chart(FUNNEL);
    // p21j: on a phone each stage's shape is under its words, so the picture ends at the last shape (or word) drawn
    const shapes = b.prims.filter((p) => p.k === "path" && /^stage:\d+$/.test(p.key)).map((p: any) => (p.d.match(/-?\d+\.?\d*/g) as string[]).map(Number)[4]);
    const bottom = Math.max(...shapes, ...b.prims.filter((p) => p.k === "text" && /^stage:/.test(p.key)).map((p: any) => p.y + 5 + (p.lines.length - 1) * 22));
    expect(bottom).toBeLessThanOrEqual(h); expect(h - bottom).toBeLessThanOrEqual(24);
    expect(b.h).toBeUndefined();
  });
  test("funnel: a stage's place for a note is its drawn band, not the whole row (a pin moved off the words went to the row's far end)", () => {
    const { spec, b } = chart(FUNNEL), model = readModel(spec, chartValues(FUNNEL))!, anchors = anchorsOf(model, b as any, []);
    const at = anchors["Created an account"], path = b.prims.find((p) => p.key === "stage:2") as any;
    const xs = [...path.d.matchAll(/[MHL](-?[\d.]+)/g)].map((m: any) => Number(m[1]));
    expect(at.rect!.x).toBeCloseTo(Math.min(...xs), 1);
    expect(at.rect!.x + at.rect!.w).toBeCloseTo(Math.max(...xs), 1);
    expect(at.rect!.w).toBeLessThan(W / 2);
  });
});

describe("histogram at 390: p50, p95 and p99 sit on their lines, in one row, with no empty band", () => {
  test("one row of tags, each one on its line; the plot starts where 0.10.0's did (one row of chips above it)", () => {
    const { b } = chart(HIST), chips = b.prims.filter((p) => p.k === "chip") as any[], lines = b.prims.filter((p) => /^ann:\d+:l$/.test(p.key)) as any[];
    // pass 20 ANNOT: each tag says where its line is ("p95 · 140"); the longer tags take a second row at 390 (the plot one row lower)
    expect(chips.map((c) => c.words)).toEqual(["p50 · 76", "p95 · 140", "p99 · 194"]);
    expect(new Set(chips.map((c) => c.y)).size).toBe(2);
    chips.forEach((c, i) => { const x = Number(/^M([-\d.]+)/.exec(lines[i].d)![1]), w = measure(c.words, "chip") * 1.25 * 1.15 + 24; expect(x).toBeGreaterThan(c.x - w / 2); expect(x).toBeLessThan(c.x + w / 2); });
    // 0.10.0: the plot's top at 51 px (title row, one 22 px row of chips): the line starts there
    expect(Math.min(...lines.map((l) => Number(/^M[-\d.]+ ([-\d.]+)/.exec(l.d)![1])))).toBe(51 + 22);
  });
});

describe("ring and point tags keep off words", () => {
  const boxOf = (p: any) => ({ x: p.x - (measure(p.lines?.[0] ?? "", "sub") * 1.25) * (p.anchor === "middle" ? 0.5 : p.anchor === "end" ? 1 : 0), y: p.y - 12, w: measure(p.lines?.[0] ?? "", "sub") * 1.25, h: 14 });
  const touch = (a: any, b: any) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const chipBox = (c: any) => { const w = measure(c.words, "chip") * 1.25 * 1.15 + 24; return { x: c.x - w / 2, y: c.y - 13, w, h: 18 }; };
  test("polar area: the Target ring's tag touches none of the scale's numbers", () => {
    const { b } = chart(POLAR), chip = b.prims.find((p) => p.key === "ann:0:c")!, ticks = b.prims.filter((p) => p.k === "text" && /^tick:/.test(p.key));
    expect(ticks.length).toBeGreaterThan(0);
    for (const t of ticks) expect(touch(chipBox(chip), boxOf(t))).toBe(false);
  });
  test("pie: the Quick tag touches no slice's percentage", () => {
    const { b } = chart(PIE), chip = b.prims.find((p) => p.key === "ann:1:c")!, pct = b.prims.filter((p) => /^pct:/.test(p.key));
    for (const t of pct) expect(touch(chipBox(chip), boxOf(t))).toBe(false);
  });
});

describe("'Show all' that cannot share the legend's row takes a free spot, not an empty row (lead, pass 19)", () => {
  const words = (ps: Prim[]) => ps.filter((p: any) => p.k === "text" && !/^key:/.test(p.key)).map((p: any) => { const w = Math.max(...p.lines.map((l: string) => measure(l, p.font) * 1.25)); return { key: p.key, x: p.anchor === "middle" ? p.x - w / 2 : p.anchor === "end" ? p.x - w : p.x, y: p.y - 12, w, h: 15 }; });
  const touch = (a: any, b: any) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  for (const [name, src] of [["grouped bars", GROUPED], ["line", LINE], ["stacked area", STACKED], ["line with a long name", LINE2], ["candlestick", CANDLE]] as const) for (const w of [358, 390 - 60, 1280]) test(`${name} at ${w}: nothing hidden draws as 0.10.0 (one row, no growth); after a hide, 'Show all' is the legend's last button, touches no word, 44 px to tap`, () => {
    const plain = chart(src, w).b, first = keys(plain.marks).find((m) => m.series! < 1_000_000)!.series!, hid = chart(src, w, { hidden: String(first) }).b;
    // nothing hidden: the chart does not grow for 'Show all', and the plot is where it is with something hidden (the first hide moves nothing)
    if (keys(plain.marks).every((m) => m.rect.y === keys(plain.marks)[0].rect.y)) expect(plain.h).toBeUndefined();
    expect(grid(hid.prims)).toEqual(grid(plain.prims));
    expect(hid.h).toBe(plain.h);
    const k = keys(hid.marks), all = k[k.length - 1];
    expect(all.series).toBe(SHOW_ALL); // last in the legend's keyboard group
    expect(all.title).toBe("Show all series"); // its aria-label
    const box = { x: all.rect.x, y: all.rect.y, w: measure("Show all", "sub") * 1.25 + 8, h: all.rect.h };
    for (const t of words(hid.prims)) expect([t.key, touch(box, t)]).toEqual([t.key, false]);
    expect(all.rect.x + box.w).toBeLessThanOrEqual(w);
    const p = tapPads(k, hid.h ?? chart(src, w).h);
    k.forEach((m, i) => { if (m.series! < 1_000_000) expect(m.rect.h + p[i].up + p[i].down).toBeGreaterThanOrEqual(TAP_PX - 0.01); });
  });
});

test("candlestick (package fixture 26): one row of buttons and two fixed rows draw as 0.10.0's key (no 44 px rows, no growth); 'Show all' joins the buttons' row", () => {
  const plain = chart(CANDLE).b, hid = chart(CANDLE, W, { hidden: "1" }).b;
  expect(keys(plain.marks).map((m) => m.rect.y)).toEqual([0, 18, 36]);
  expect(plain.h).toBeUndefined();
  const all = keys(hid.marks).find((m) => m.series === SHOW_ALL)!;
  expect(all.rect.y).toBe(0);
  expect(hid.h).toBeUndefined();
});

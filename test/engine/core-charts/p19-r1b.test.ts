// Pass 19 lane r1b: real fence -> reader -> legend names -> hidden ids -> drawing.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { Budget } from "../../../src/core/budget";
import { LIMITS } from "../../../src/index";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { buildChart } from "../../../src/engine/charts/build";
import { specOfView } from "../../../src/engine/charts/kinds";
import { startHidden } from "../../../src/engine/charts/legend-state";
import { fromLegacy } from "../../../src/engine/charts/xy/legacy";
import { wordBoxes } from "../../../src/engine/charts/core/annotations";

const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
const ctx = (w: number) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any; };
/** what the part's view does: the writer's names -> ids (startHidden) -> opts.hidden -> the drawing; returns the words of the drawn marks */
function drawn(body: string, w = 640) {
  const data = parseChartKinds(body, 1, 1, LIMITS, big());
  expect(data.errors).toEqual([]);
  const s = data.steps[0], d = specOfView(s.view);
  const ids = startHidden(d.spec, s.legend?.hidden);
  const spec = { ...d.spec, opts: { ...d.spec.opts, hidden: ids.join(",") } };
  const b = buildChart(spec, d.values, { x: 0, y: 0, w, h: 360 }, ctx(w));
  return { ids, b, titles: b.marks.filter((m: any) => m.kind !== "key").map((m: any) => String(m.title ?? "")).join("|") };
}
const TREE = (kind: string) => `kind: ${kind}\ndata:\n  - { name: Media, value: 500 }\n  - { name: Code, value: 300 }\n  - { name: Documents, value: 200 }\n  - { name: Backups, value: 100 }\n  - { name: Trash, value: 20 }\nlegend: { hidden: [Backups] }\n`;

describe("r1b (1): a hidden name is resolved to the legend item it names (the legend is sorted by size, the data is not)", () => {
  test("treemap: Backups is hidden, Documents stays", () => {
    const r = drawn("kind: treemap\ndata:\n  - { name: Trash, value: 20 }\n  - { name: Backups, value: 100 }\n  - { name: Media, value: 500 }\n  - { name: Code, value: 300 }\n  - { name: Documents, value: 200 }\nlegend: { hidden: [Backups] }\n");
    expect(r.titles).not.toContain("Backups"); expect(r.titles).toContain("Documents"); expect(r.titles).toContain("Media");
  });
  test("sunburst: Backups is hidden, Documents stays", () => {
    const r = drawn("kind: sunburst\ndata:\n  - { name: Trash, value: 20 }\n  - { name: Backups, value: 100 }\n  - { name: Media, value: 500 }\n  - { name: Code, value: 300 }\n  - { name: Documents, value: 200 }\nlegend: { hidden: [Backups] }\n");
    expect(r.titles).not.toContain("Backups"); expect(r.titles).toContain("Documents");
  });
  test("funnel: Pay is hidden, Visit stays", () => {
    const r = drawn("kind: funnel\ndata:\n  - [Visit, 1000]\n  - [Signup, 300]\n  - [Pay, 80]\nlegend: { hidden: [Pay] }\n");
    expect(r.titles).not.toContain("Pay"); expect(r.titles).toContain("Visit");
  });
  void TREE;
});

describe("r1b (2): a waterfall draws its annotations (y line, and on: a step with spaces in its name)", () => {
  const WF = (a: string) => `kind: waterfall\ntitle: Monthly revenue\nx: { values: [Start, New customers, Churn, Upsell, Total] }\ny: { format: money }\ndata: [60000, 25000, -9000, 12000, "="]\nannotations:\n${a}`;
  for (const w of [1000, 358]) {
    test(`y: 90000 and on: New customers at ${w}`, () => {
      for (const a of ["  - { y: 90000, label: Target }\n", "  - { on: New customers }\n", "  - { on: New customers, label: Best, text: the best step }\n  - { y: 90000, label: Target }\n"]) {
        const data = parseChartKinds(WF(a), 1, 1, LIMITS, big());
        expect(data.errors).toEqual([]);
        const s = data.steps[0], d = specOfView(s.view), n = s.anns!.length;
        const b = buildChart({ ...d.spec, opts: { ...d.spec.opts, ann: JSON.stringify(s.anns) } }, d.values, { x: 0, y: 0, w, h: 360 }, ctx(w));
        expect(b.marks.filter((m: any) => m.kind === "ann").length).toBe(n);
        expect(b.prims.filter((p: any) => /^ann:\d+/.test(String(p.key))).length).toBeGreaterThanOrEqual(n);
      }
    });
  }
});

describe("r1b (3): a note's pin keeps off words (390 wide)", () => {
  const W = 358;
  /** every pin (`ann:<i>:m`, r 9) against every word of the drawing that is not the pin's own number */
  function overlaps(b: any): string[] {
    const words = wordBoxes(b.prims.filter((p: any) => !String(p.key).startsWith("ann:")), { measure: (s: string, f: any) => measure(s, f) } as any);
    const texts = b.prims.filter((p: any) => p.k === "text" && !String(p.key).startsWith("ann:"));
    const bad: string[] = [];
    for (const pin of b.prims.filter((p: any) => /^ann:\d+:m$/.test(String(p.key)) && p.r === 9)) {
      words.forEach((w, i) => { if (pin.x + 9 > w.x && pin.x - 9 < w.x + w.w && pin.y + 9 > w.y && pin.y - 9 < w.y + w.h) bad.push(`${pin.key} over "${texts[i]?.lines?.[0]}"`); });
    }
    return bad;
  }
  const fromKinds = (body: string) => {
    const s = parseChartKinds(body, 1, 1, LIMITS, big()).steps[0], d = specOfView(s.view);
    return buildChart({ ...d.spec, opts: { ...d.spec.opts, ann: JSON.stringify(s.anns) } }, d.values, { x: 0, y: 0, w: W, h: 360 }, ctx(W));
  };
  test("funnel: pins on the stages are off the stage words", () => {
    const b = fromKinds("kind: funnel\ndata:\n  - [Visited the site, 1000]\n  - [Started the form, 420]\n  - [Paid, 90]\nannotations:\n  - { on: Started the form, label: Drop, text: Half leave here }\n  - { on: Paid, label: Goal, text: The target }\n");
    expect(b.prims.filter((p: any) => /^ann:\d+:m$/.test(p.key)).length).toBe(2);
    expect(overlaps(b)).toEqual([]);
  });
  test("sunburst: pins on groups are off the arc words", () => {
    const b = fromKinds("kind: sunburst\ndata:\n  - name: Media\n    children:\n      - { name: Videos, value: 412 }\n      - { name: Photos, value: 186 }\n  - name: Code\n    children:\n      - { name: Repos, value: 86 }\n      - { name: Build cache, value: 88 }\n  - { name: Backups, value: 140 }\nannotations:\n  - { on: Media, label: Big, text: The biggest group }\n  - { on: Code, label: Small, text: Code }\n");
    expect(b.prims.filter((p: any) => /^ann:\d+:m$/.test(p.key)).length).toBe(2);
    expect(overlaps(b)).toEqual([]);
  });
  test("heatmap: pins on cells are off the cell numbers", () => {
    const yaml = (s: string) => Bun.YAML.parse(s) as any;
    const lg = fromLegacy(yaml("kind: heatmap\nx: { values: [Mon, Tue, Wed, Thu] }\ny: { values: [Morning, Day, Night] }\nseries:\n  - name: visits\n    data:\n      - [1, 5, 3, 4]\n      - [4, 2, 9, 6]\n      - [7, 8, 6, 2]\nannotations:\n  - { at: [Tue, Night], label: Peak, text: The busiest cell }\n  - { at: [Wed, Day], label: High, text: Another }\n"))!;
    const b = buildChart(lg.spec, lg.values, { x: 0, y: 0, w: W, h: 300 }, ctx(W));
    expect(b.prims.filter((p: any) => /^ann:\d+:m$/.test(p.key)).length).toBe(2);
    expect(overlaps(b)).toEqual([]);
  });
});

describe("r1b (4): the y2 axis title keeps a margin at the right edge (390 wide)", () => {
  const FENCE = `title: Share price and volume
x: { scale: time, values: [2026-11-02, 2026-11-03, 2026-11-04, 2026-11-05, 2026-11-06] }
y: { label: Price, format: money }
y2: { label: Volume }
layers:
  - kind: candlestick
    name: Price
    data: [[100, 108, 98, 105], [105, 110, 101, 102], [102, 104, 95, 96], [96, 103, 94, 101], [101, 109, 100, 108]]
  - kind: bar
    name: Volume
    axis: y2
    data: [12000, 9000, 15000, 7000, 11000]
`;
  for (const w of [358, 640]) test(`the title ends at least 3 px inside the box at ${w}, and its words fit`, () => {
    const lg = fromLegacy(Bun.YAML.parse(FENCE) as any)!;
    const b = buildChart(lg.spec, lg.values, { x: 0, y: 0, w, h: 300 }, ctx(w));
    const t = b.prims.find((p: any) => p.key === "title:y2") as any;
    expect(t).toBeTruthy(); expect(t.anchor).toBe("end");
    expect(t.x).toBeLessThanOrEqual(w - 3);
    expect(t.x - measure("Volume", t.font)).toBeGreaterThan(0);
  });
});

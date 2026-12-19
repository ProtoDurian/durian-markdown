// Pass 19 lane r1: annotations drawn from the REAL fence (fence -> reader -> drawing), not hand-made inputs.
// M1 box, violin, histogram, waterfall draw `annotations:`; M2 a heatmap at: [col, row] lands on the row; M3 a calendar band is kept;
// S16 an annotation whose pixel is not finite is skipped.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { Budget } from "../../../src/core/budget";
import { LIMITS } from "../../../src/index";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { chart11Check } from "../../../src/core/chart11";
import { fromLegacy } from "../../../src/engine/charts/xy/legacy";
import { buildChart } from "../../../src/engine/charts/build";
import { specOfView } from "../../../src/engine/charts/kinds";

const yaml = (s: string) => Bun.YAML.parse(s) as any;
const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
const ctx = (w: number) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any; };
/** a kinds fence -> parse -> the step's view and annotations -> the drawing, as the part's view does it */
function kinds(body: string, w = 640) {
  const data = parseChartKinds(body, 1, 1, LIMITS, big());
  expect(data.errors).toEqual([]);
  const s = data.steps[0], d = specOfView(s.view);
  const spec = { ...d.spec, opts: { ...d.spec.opts, ...(s.anns?.length ? { ann: JSON.stringify(s.anns) } : {}) } };
  const b = buildChart(spec, d.values, { x: 0, y: 0, w, h: w < 480 ? 300 : 340 }, ctx(w));
  return { b, anns: s.anns ?? [], ann: b.prims.filter((p: any) => String(p.key).startsWith("ann:")), marks: b.marks.filter((m: any) => m.kind === "ann") };
}
/** a chart (xy family) fence -> evalChart11 -> fromLegacy -> the drawing */
function chart(body: string, w = 640) {
  const lg = fromLegacy(yaml(body))!;
  const b = buildChart(lg.spec, lg.values, { x: 0, y: 0, w, h: 300 }, ctx(w));
  return { b, anns: lg.data.ext.anns, ann: b.prims.filter((p: any) => String(p.key).startsWith("ann:")), marks: b.marks.filter((m: any) => m.kind === "ann") };
}

describe("M1: annotations on box plot, violin, histogram and waterfall are drawn", () => {
  const BOX = "kind: boxplot\nx: { values: [north, south] }\ny: { label: ms }\ndata: [[10, 12, 15, 18, 40], [8, 9, 20, 22, 30]]\nannotations:\n  - { on: north, label: Slow, text: the slow region }\n  - { y: 25, label: Limit }\n";
  const VIO = BOX.replace("boxplot", "violin").replace("[[10, 12, 15, 18, 40], [8, 9, 20, 22, 30]]", "[[10, 12, 15, 18, 40, 11, 13], [8, 9, 20, 22, 30, 21, 19]]");
  const HIST = "kind: histogram\nbins: 5\ndata: [10, 20, 20, 30, 30, 30, 40, 50, 80, 120]\nannotations:\n  - { at: 50, label: Cutoff }\n  - { y: 3, label: Busy }\n";
  const WF = "kind: waterfall\nx: { values: [Start, Sales, Costs, Total] }\ndata: [100, 40, -30, \"=\"]\nannotations:\n  - { on: Sales, label: Peak }\n  - { y: 120, label: Target }\n";
  for (const [name, body, n] of [["boxplot", BOX, 2], ["violin", VIO, 2], ["histogram", HIST, 2], ["waterfall", WF, 2]] as const) for (const w of [640, 358]) {
    test(`${name} at ${w}: the fence's annotations reach the drawing, one mark each`, () => {
      const r = kinds(body, w);
      expect(r.anns.length).toBe(n);
      expect(r.marks.map((m: any) => m.key).sort()).toEqual(Array.from({ length: n }, (_, i) => `ann:${i}`));
      expect(r.ann.length).toBeGreaterThan(0);
    });
  }
  test("the switch off draws none of them", () => {
    const data = parseChartKinds(BOX, 1, 1, LIMITS, big()), s = data.steps[0], d = specOfView(s.view);
    const spec = { ...d.spec, opts: { ...d.spec.opts, ann: JSON.stringify(s.anns), "annotations-on": "0" } };
    const b = buildChart(spec, d.values, { x: 0, y: 0, w: 640, h: 340 }, ctx(640));
    expect(b.marks.some((m: any) => m.kind === "ann")).toBe(false);
  });
});

describe("M2: a heatmap at: [column, row] lands on the row", () => {
  const HEAT = "kind: heatmap\nx: { values: [Mon, Tue, Wed] }\ny: { values: [Morning, Day, Night] }\nseries:\n  - name: visits\n    data:\n      - [1, 5, 3]\n      - [4, 2, 9]\n      - [7, 8, 6]\nannotations:\n  - { at: [Tue, Night], label: Peak }\n";
  test("the ring sits on the centre of the Tue / Night cell", () => {
    const r = chart(HEAT);
    expect(r.anns.length).toBe(1);
    const ring = r.b.prims.find((p: any) => p.key === "ann:0:m") as any, cell = r.b.prims.find((p: any) => p.key === "h:Night:Tue") as any;
    expect(ring).toBeTruthy(); expect(cell).toBeTruthy();
    expect(Math.abs(ring.x - (cell.rect.x + cell.rect.w / 2))).toBeLessThan(2);
    expect(Math.abs(ring.y - (cell.rect.y + cell.rect.h / 2))).toBeLessThan(2);
  });
});

describe("M3: a calendar band keeps its days", () => {
  const CAL = "kind: calendar\ntitle: Commits\nfrom: 2026-10-01\nto: 2026-10-31\ndata: [[\"2026-10-01\", 7], [\"2026-10-05\", 5], [\"2026-10-15\", 10], [\"2026-10-21\", 8]]\nannotations:\n  - { on: \"2026-10-15\", label: Release }\n  - { x: [\"2026-10-05\", \"2026-10-12\"], label: Freeze }\n";
  test("2 annotations read, 2 drawn: the band is an outline round its days", () => {
    const r = kinds(CAL);
    expect(r.anns.length).toBe(2);
    expect(r.marks.map((m: any) => m.key).sort()).toEqual(["ann:0", "ann:1"]);
    expect(r.b.prims.some((p: any) => p.key === "ann:1:o")).toBe(true);
  });
});

describe("S16: an annotation whose pixel is not finite is skipped", () => {
  test("x: 1e308 on a scatter writes no Infinity or NaN into the drawing", () => {
    const r = chart("kind: scatter\nx: { label: a }\nseries:\n  - name: s\n    data: [[1, 2], [2, 3], [3, 5]]\nannotations:\n  - { at: 1e308, label: Far }\n  - { y: 1e308, label: Tall }\n  - { at: 2, label: Ok }\n");
    const bad: string[] = [];
    const walk = (v: any, at: string): void => { if (typeof v === "number") { if (!Number.isFinite(v)) bad.push(at); } else if (typeof v === "string") { if (/Infinity|NaN/.test(v)) bad.push(at); } else if (v && typeof v === "object") for (const k of Object.keys(v)) walk(v[k], at + "." + k); };
    walk(r.b.prims, "prims"); walk(r.b.marks, "marks");
    expect(bad).toEqual([]);
    expect(r.marks.some((m: any) => m.key === "ann:2")).toBe(true);
  });
});

describe("M4: the eight chart kinds list their annotations; the list stays when the switch is off", () => {
  const FENCE = (extra: string) => "```chart\nkind: waterfall\nx: { values: [Start, Sales, Costs, Total] }\ndata: [100, 40, -30, \"=\"]\n" + extra + "annotations:\n  - { on: Sales, label: Peak, text: the best month }\n  - { y: 120, label: Target }\n```\n";
  const html = async (extra: string) => {
    const React = (await import("react")).default, { renderToStaticMarkup } = await import("react-dom/server");
    const { DhDocument } = await import("../../../src/react/index"), { parse } = await import("../../../src/index");
    return renderToStaticMarkup(React.createElement(DhDocument, { doc: parse(FENCE(extra), { path: "x.dh.md" }) }));
  };
  test("the list is under the chart", async () => {
    const h = await html("");
    expect(h).toContain("chart-anns");
    expect(h).toContain("Peak"); expect(h).toContain("the best month"); expect(h).toContain("Target");
  });
  test("annotations-on: false draws none and the list stays", async () => {
    const h = await html("annotations-on: false\n");
    expect(h).toContain("chart-anns"); expect(h).toContain("Peak");
    expect(h).not.toContain("ann:0:");
  });
});

describe("S19: legend.hidden names are compared with the chart's items; a typo is named", () => {
  const errs = (body: string) => parseChartKinds(body, 1, 1, LIMITS, big()).errors.map((e) => e.msg).join("\n");
  const WF = (h: string) => `kind: waterfall\nx: { values: [Start, Sales, Costs, Total] }\ndata: [100, 40, -30, "="]\nlegend: { hidden: [${h}] }\n`;
  const HIST = (h: string) => `kind: histogram\nbins: 4\nseries:\n  - { name: Checkout, data: [1, 2, 2, 3, 3, 3, 4, 5] }\n  - { name: Search, data: [2, 3, 4, 4, 5, 6, 7, 8] }\nlegend: { hidden: [${h}] }\n`;
  const FUN = (h: string) => `kind: funnel\ndata:\n  - [Visit, 1000]\n  - [Signup, 300]\n  - [Pay, 80]\nlegend: { hidden: [${h}] }\n`;
  test("a waterfall: Rise passes (any case), Riss is a typo that names Rise", () => {
    expect(errs(WF("Rise"))).toBe(""); expect(errs(WF("fall"))).toBe(""); expect(errs(WF("decrease"))).toBe("");
    expect(errs(WF("Riss"))).toContain(`did you mean "Rise"`);
  });
  test("a histogram: its series names", () => {
    expect(errs(HIST("Search"))).toBe("");
    const e = errs(HIST("Serch"));
    expect(e).toContain(`names "Serch"`); expect(e).toContain(`did you mean "Search"`); expect(e).toContain("Checkout");
  });
  test("a funnel: its stage names; a name far from any item lists them without a guess", () => {
    expect(errs(FUN("Pay"))).toBe("");
    expect(errs(FUN("Payy"))).toContain(`did you mean "Pay"`);
    const far = errs(FUN("zzzzzz"));
    expect(far).toContain("Visit, Signup, Pay"); expect(far).not.toContain("did you mean");
  });
  test("a box plot has no legend: legend.hidden is refused", () => {
    expect(errs("kind: boxplot\nx: { values: [a, b] }\ndata: [[1, 2, 3, 4, 5], [2, 3, 4, 5, 9]]\nlegend: { hidden: [a] }\n")).toContain("no legend");
  });
  test("a step's hidden: is named as hidden", () => {
    const e = errs(`kind: funnel\nsteps:\n  - { title: one, data: [[Visit, 1000], [Pay, 80]] }\n  - { title: two, hidden: [Payy], data: [[Visit, 900], [Pay, 90]] }\n`);
    expect(e).toContain("step 2"); expect(e).toContain(`hidden names "Payy"`); expect(e).toContain(`did you mean "Pay"`);
  });
  test("the chart part (xy family): a typo of a series names the series", () => {
    const e = chart11Check(yaml("kind: bar\nx: [Mon, Tue]\nseries:\n  - { name: Revenue, data: [1, 2] }\n  - { name: Cost, data: [2, 1] }\nlegend: { hidden: [Revnue] }\n")).errors.join("\n");
    expect(e).toContain(`did you mean "Revenue"`);
  });
});

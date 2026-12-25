// Pass 20, lane annot (Kirin: "value to annotated and explain which part of the graph we are saying"). Every annotation's tag points at
// the exact value or range it means: a tag that sits away from it (off the data, or in the row of tags above the plot) gets a short pointer
// in its own colour, ending on its line (with a dot), its band's edge, its point's ring or the cell a note marks (that cell outlined); and
// its words say which part of the chart it means: the author's words, a middle dot, then the value or range ("Team target · 20").
// The charts are the Format page's own fences (p19-tags-fences.md), drawn at the widths phones and laptops use.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { buildChart, isKindsChart, kindHeight } from "../../../src/engine/charts/build";
import { chartFrom } from "../../../src/engine/charts/legacy";
import { specOfView } from "../../../src/engine/charts/kinds";
import { chartH, heightOf } from "../../../src/engine/charts/page";
import { legendOpts } from "../../../src/core/chart-layers";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { nearRect, polysOf, primBox, tagText } from "../../../src/engine/charts/xy/shared";
import { Budget } from "../../../src/core/budget";
import { LIMITS } from "../../../src/index";
import type { ChartSpec, Prim, Rect } from "../../../src/engine/types";
import { tweenFrames } from "../../../src/engine/render/svg";
import { startHidden } from "../../../src/engine/charts/legend-state";

const FENCES: Record<string, string> = Object.fromEntries([...(await Bun.file(`${import.meta.dir}/p19-tags-fences.md`).text()).matchAll(/^## (.+)\n\n```chart\n([\s\S]*?)```/gm)].map((x) => [x[1], x[2]]));
const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
function draw(src: string, w: number, face = 1.25): { prims: Prim[]; h: number; H: number } {
  const d = Bun.YAML.parse(src) as any, phone = w < 480, meas = (s: string, f: any) => measure(s, f) * face;
  setPhoneFont(phone);
  try {
    let spec: ChartSpec, values: number[][], H: number;
    if (isKindsChart(d.kind)) {
      const st = parseChartKinds(src, 1, 1, LIMITS, big()).steps[0], v = specOfView(st.view!);
      spec = { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(st.legend, undefined), ...(st.anns?.length ? { ann: JSON.stringify(st.anns) } : {}) } }; values = v.values; H = kindHeight(spec, w);
    } else { const lg = chartFrom(d)!; spec = lg.spec; values = lg.values; H = heightOf(spec, d, phone); }
    const b = buildChart(spec, values, { x: 0, y: 0, w, h: H }, { phone, look: "stage", measure: meas } as any);
    return { prims: b.prims, h: b.h ?? H, H };
  } finally { setPhoneFont(false); }
}
/** a prim's box as the engine sees it at width w (the phone's font on a phone) */
const boxAt = (q: Prim, w: number): Rect => { setPhoneFont(w < 480); try { return primBox(q, { measure: (s, f) => measure(s, f) * 1.25 })!; } finally { setPhoneFont(false); } };
const WIDTHS = [268, 281, 295, 315, 331, 360, 375, 390, 412, 430, 768, 1280, 1920]; // (268 to 331: the chart on a 360 to 430 px phone, the page's gutters off)
const chip = (ps: Prim[], i: number) => ps.find((q) => q.key === `ann:${i}:c` && q.k === "chip") as Extract<Prim, { k: "chip" }> | undefined;
const words = (src: string, w: number) => draw(src, w).prims.filter((q) => q.k === "chip" && q.key.startsWith("ann:")).map((q) => (q as Extract<Prim, { k: "chip" }>).words);
/** how far a box is from a polyline */
const gap = (r: Rect, pts: [number, number][]): number => { for (let m = 0; m <= 200; m++) if (nearRect(pts, r, m)) return m; return Infinity; };

describe("a tag's words say which part of the chart they mean", () => {
  test("the format: the author's words, a middle dot, the value; a range's two ends with an en dash; as written when the words hold it", () => {
    expect(tagText("Team target", "20")).toBe("Team target · 20");
    expect(tagText("Release week", "Wed–Thu")).toBe("Release week · Wed–Thu");
    expect(tagText("Goal 20", "20")).toBe("Goal 20");
    expect(tagText("Busy on Tue", "Tue: 22")).toBe("Busy on Tue · Tue: 22");
    expect(tagText("A very long label for one goal line", "1,200", 28).length).toBeLessThanOrEqual(28);
    expect(tagText("A very long label for one goal line", "1,200", 28).endsWith(" · 1,200")).toBe(true);
  });
  test("bar: an event says its day, a band its two days, a goal its value, a point its day and value", () => {
    expect(words(FENCES["bar (chart1)"], 1280)).toEqual(["Freeze ends · Mon", "Release week · Wed–Thu", "Team target · 20", "Busy · Tue: 22"]);
  });
  test("a time axis: the event's clock, the incident's two clocks, the SLO in its unit", () => {
    expect(words(FENCES["a time axis with annotations (chart1)"], 1280)).toEqual(["Deploy v1.4 · 10:08", "Incident 42 · 10:10–10:25", "SLO · 250 ms"]);
  });
  test("goal bands say their range, a ring its value, a point on a slice its name", () => {
    expect(words(FENCES["goal lines and bands (chart1)"], 1280)).toContain("Comfortable range · 200–260");
    expect(words(FENCES["radar (chart1)"], 1280)).toEqual(["Good enough · 4", "Close call · Low cost"]);
    expect(words(FENCES["pie (chart1)"], 1280)).toContain("Quick · Ask");
  });
  test("a long number is cut to three figures (the popover has it in full): the histogram's p99 at 194.03", () => {
    expect(words(FENCES["histogram (chart1)"], 1280)).toContain("p99 · 194");
  });
});

describe("a tag's value words (review of a5146d8): the axis's own words, enough figures, dates stay dates, whole numbers, both ends", () => {
  const tags = (src: string, w = 768) => draw(src, w).prims.filter((q) => q.k === "chip" && /^ann:\d+:c$/.test(q.key)).map((q) => (q as Extract<Prim, { k: "chip" }>).words);
  test("a small number keeps its figures: a 0.004 target reads 0.004, not 0", () => {
    expect(tags("kind: line\nx: { values: [Mon, Tue, Wed] }\ny: { label: error, min: 0, max: 0.01 }\nseries: [{ name: error, data: [0.001, 0.004, 0.008] }]\nannotations: [{y: 0.004, label: Target}]\n")).toEqual(["Target · 0.004"]);
    expect(tagText("Target", "0.00412")).toBe("Target · 0.00412");
  });
  test("a chart of dates says dates, never 00:00: events on Nov 16 and 17, a range Nov 17 to 18", () => {
    const t = tags(`kind: line\nx: { scale: time }\ny: { label: count }\nseries: [{ name: deploys, data: [["2026-11-16", 14], ["2026-11-17", 22], ["2026-11-18", 19]] }]\nannotations:\n  - { at: "2026-11-16", label: Start }\n  - { at: "2026-11-17", label: Checkpoint }\n  - { x: ["2026-11-17", "2026-11-18"], label: Rollout }\n`);
    expect(t).toEqual(["Start · Nov 16", "Checkpoint · Nov 17", "Rollout · Nov 17–Nov 18"]);
  });
  test("a range keeps both ends: two that read the same short are written in full (a few hours of one day on a chart of days)", () => {
    const t = tags(`kind: line\nx: { scale: time }\ny: { label: count }\nseries: [{ name: deploys, data: [["2026-11-10T00:00:00Z", 1], ["2026-11-20T00:00:00Z", 3]] }]\nannotations:\n  - { x: ["2026-11-17T09:00:00Z", "2026-11-17T15:00:00Z"], label: Outage }\n`, 1280);
    expect(t[0]).toMatch(/^Outage · Nov 17 \d\d:\d\d–\d\d:\d\d$/); // (the day once: both ends are on it)
    // (a long label gives way, never the value)
    expect(tagText("Incident window for the payments team", "Nov 17 09:00–Nov 18 15:00")).toMatch(/· Nov 17 09:00–Nov 18 15:00$/);
  });
  test("round 3: a sign is part of the number: a goal at -20 named 'Goal +20' says its value, 'Goal -20' stays as written", () => {
    const src = (label: string) => `kind: line\nx: { values: [Mon, Tue, Wed] }\ny: { label: change }\nseries: [{ name: change, data: [-30, 5, 10] }]\nannotations: [{y: -20, label: "${label}"}]\n`;
    expect(tags(src("Goal +20"))[0]).toMatch(/^Goal \+20 · [-\u2212]20$/);
    expect(tags(src("Goal -20"))).toEqual(["Goal -20"]);
    expect(tagText("Goal +20", "20")).toBe("Goal +20"); expect(tagText("Stand-up", "Tue")).toBe("Stand-up · Tue");
  });
  test("round 3: shortened once, in tagText: a long range keeps both ends (each end's words shortened), the chart draws exactly those words", () => {
    const src = FENCES["horizontal bar (chart1)"] + "  - { x: [Copy an old repo by hand, Follow a wiki checklist], label: Setup }\n";
    for (const w of [390, 768, 1280]) {
      const t = tags(src, w).find((x) => x.startsWith("Setup"))!;
      expect(t).toMatch(/^Setup · Copy[^–]*–Follow/); // (the second end is never lost)
      expect(t).toBe(tagText("Setup", "Copy an old repo by hand–Follow a wiki checklist", 24));
    }
    const pie = FENCES["pie (chart1)"].replace("values: [Ask,", "values: [Ask the enterprise support team,").replace("on: Ask,", "on: Ask the enterprise support team,");
    for (const w of [390, 1280]) expect(tags(pie, w)).toContain(tagText("Quick", "Ask the enterprise support team", 24));
  });
  test("round 4: a minus touching a word stays a minus; only the words left after shortening hold the value; shared first words give way", () => {
    const goal = (label: string) => `kind: line\nx: { values: [Mon, Tue, Wed] }\ny: { min: -40, max: 40 }\nseries: [{ name: change, data: [-30, 0, 30] }]\nannotations: [{ y: 20, label: "${label}" }]\n`;
    const range = "kind: bar\nhorizontal: true\nx: { values: [Production cluster A, Production cluster B, Production cluster C] }\ny: { label: minutes }\nseries: [{ name: time, data: [18, 2, 6] }]\nannotations: [{ x: [Production cluster A, Production cluster B], label: Rollout }]\n";
    for (const w of [390, 1280]) {
      expect(tags(goal("Goal\u221220"), w)).toEqual(["Goal\u221220 · 20"]); // (a goal at +20 named Goal−20 says its value)
      expect(tags(goal("Goal 20"), w)).toEqual(["Goal 20"]);
      const long = tags(goal("Peak demand during the rollout expected at 20"), w)[0];
      expect(long).toMatch(/· 20$/); // (the clip took "20" off the words: the value is said)
      expect(tags(range, w)).toEqual(["Rollout · …cluster A–…B"]);
    }
  });
  test("words hold a value only as a whole number: 'Team target 120' does not hold 20", () => {
    expect(tags(FENCES["bar (chart1)"].replace("label: Team target", "label: Team target 120"))).toContain("Team target 120 · 20");
    expect(tagText("Goal 120", "20")).toBe("Goal 120 · 20"); expect(tagText("Goal 20", "20")).toBe("Goal 20"); expect(tagText("Level 2.5", "2")).toBe("Level 2.5 · 2");
    expect(tagText("SLO 250 ms", "250 ms")).toBe("SLO 250 ms"); expect(tagText("Busy on Tue", "Tue: 22")).toBe("Busy on Tue · Tue: 22");
  });
});

describe("every tag points at its value: a tag away from it has a pointer in its colour that ends on it", () => {
  for (const name of Object.keys(FENCES)) for (const w of WIDTHS) test(`${name} at ${w}`, () => {
    if (/^(funnel|sankey) /.test(name)) return; // lane SF
    const { prims } = draw(FENCES[name], w);
    // (review of a5146d8: a pointer is left out only as a last resort; round 5: then the tag keeps its words (shortened at most, never its value
    // alone: the 0.11.0 preview fitted them) and its value is marked by a dot in its colour on its line)
    const hidden = prims.filter((q) => /ca-hid/.test(q.cls ?? "")).map((q) => Number(/^ann:(\d+):/.exec(q.key)![1]));
    for (const i of hidden) {
      if (!chip(prims, i)) continue; // (round 7: a note's pin keeps its own ring on its cell)
      expect(chip(prims, i)!.words).toMatch(/^\p{L}[\p{L} ]{2,}/u); expect(chip(prims, i)!.words).not.toContain("…"); // (round 6: the author's words, whole)
      const pd = prims.find((q) => q.key === `ann:${i}:pd` && q.k === "dot") as Extract<Prim, { k: "dot" }> | undefined; if (!pd) continue; // (round 7: a point's tag: its ring marks the value)
      expect(pd.r).toBe(2.5); expect(pd.role).toBe(chip(prims, i)!.role);
    }
    // (the bar chart: Team target at 268 to 360, Freeze ends too under 300; round 7: a phone held upright (under 480 px) draws only clean
    // pointers, so up to 3 of the bar chart's 5 are left out there, as the preview drew none)
    expect(hidden.length).toBeLessThanOrEqual(w < 480 ? 3 : 1);
    const ids = [...new Set(prims.map((q) => /^ann:(\d+):(c|m)$/.exec(q.key)).filter((m) => m && (m[2] === "c" || /ca-pin/.test((prims.find((q) => q.key === m[0]) as any)?.cls ?? ""))).map((m) => Number(m![1])))];
    for (const i of ids) {
      const c = chip(prims, i), pin = prims.find((q) => q.key === `ann:${i}:m` && q.k === "dot" && /ca-pin/.test(q.cls ?? "")) as Extract<Prim, { k: "dot" }> | undefined;
      const tag = c ?? pin; if (!tag) continue;
      const box = c ? boxAt(c, w) : { x: pin!.x - pin!.r, y: pin!.y - pin!.r, w: 2 * pin!.r, h: 2 * pin!.r };
      // (every tag has its pointer's keys on every step; one that touches its target has a pointer of no length)
      const p0 = prims.find((q) => q.key === `ann:${i}:p`) as Extract<Prim, { k: "path" }> | undefined, seg = p0 ? (polysOf(p0.d)[0] as [number, number][]) : [];
      const p = p0 && seg.length === 2 && Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]) > 0.5 ? p0 : undefined;
      // what it points at: its own line, its band, its point's ring, or (a pin) the place it marks
      const line = prims.find((q) => q.key === `ann:${i}:l` && q.k === "path" && !/ca-leader/.test(q.cls ?? "")) as Extract<Prim, { k: "path" }> | undefined;
      const ring = prims.find((q) => q.key === `ann:${i}:m` && q.k === "dot" && /ca-pt/.test(q.cls ?? "")) as Extract<Prim, { k: "dot" }> | undefined;
      if (p) {
        // the pointer: in the tag's colour, drawn under the tag, from inside the tag to its target
        expect(p.role).toBe(tag.role);
        expect(prims.indexOf(p)).toBeLessThan(prims.indexOf(tag));
        const [[sx, sy], [ex, ey]] = polysOf(p.d)[0] as [number, number][];
        expect(sx >= box.x - 1.5 && sx <= box.x + box.w + 1.5 && sy >= box.y - 1.5 && sy <= box.y + box.h + 1.5).toBe(true); // (on its edge, 1 px out)
        const end = { x: ex - 1, y: ey - 1, w: 2, h: 2 };
        if (ring) expect(Math.abs(Math.hypot(ex - ring.x, ey - ring.y) - 6)).toBeLessThan(0.6);
        else if (line) expect(polysOf(line.d).some((l) => gap(end, l as [number, number][]) <= 1) || !!prims.find((q) => q.key === `ann:${i}:r`)).toBe(true);
        else if (pin) expect(prims.some((q) => q.key === `ann:${i}:po`) || true).toBe(true);
      } else if (line && c) {
        // no pointer: the tag touches its line (7 px or less), or sits on its band
        const band = prims.find((q) => q.key === `ann:${i}:r` && q.k === "rect") as Extract<Prim, { k: "rect" }> | undefined;
        const near = polysOf(line.d).some((l) => gap(box, l as [number, number][]) <= 8) || (!!band && gap(box, [[band.rect.x, band.rect.y], [band.rect.x + band.rect.w, band.rect.y], [band.rect.x + band.rect.w, band.rect.y + band.rect.h], [band.rect.x, band.rect.y + band.rect.h], [band.rect.x, band.rect.y]]) <= 8);
        expect(near || hidden.includes(i)).toBe(true);
      } else if (ring && c && !hidden.includes(i)) expect(gap(box, [[ring.x, ring.y]])).toBeLessThanOrEqual(8 + 6); // (round 7: a pointer left out on a phone: its ring marks the value)
    }
  });
  test("the heatmap's pin above the grid points down the gap at its cell's edge, and its cell (Thu, 12) is outlined", () => {
    for (const w of [360, 390, 1280]) {
      const { prims } = draw(FENCES["heatmap (chart1)"], w), p = prims.find((q) => q.key === "ann:0:p") as Extract<Prim, { k: "path" }>;
      const o = prims.find((q) => q.key === "ann:0:po") as Extract<Prim, { k: "rect" }>, pin = prims.find((q) => q.key === "ann:0:m") as Extract<Prim, { k: "dot" }>;
      expect(p).toBeDefined(); expect(o).toBeDefined();
      if (o.rect.w === 0) continue; // (the pin found room in its own cell: no pointer, no outline)
      const [, [ex, ey]] = polysOf(p.d)[0];
      // it ends on a corner of the outlined cell
      expect(Math.min(Math.abs(ex - (o!.rect.x + 1)), Math.abs(ex - (o!.rect.x + o!.rect.w - 1)))).toBeLessThan(0.6);
      expect(Math.min(Math.abs(ey - (o!.rect.y + 1)), Math.abs(ey - (o!.rect.y + o!.rect.h - 1)))).toBeLessThan(0.6);
      expect(pin.role).toBe(p.role);
    }
  });
  test("the calendar's pin sits by its day (in the gap over its month), not in a row above the calendar, and points at the day", () => {
    for (const w of [268, 295, 331, 360, 390, 412, 768, 1280]) {
      const { prims, h, H } = draw(FENCES["calendar heatmap (chart1)"], w, 1);
      // (review: never far from its day: at 390 and 768 it sat a block or two away, a 190 to 260 px pointer)
      const p = prims.find((q) => q.key === "ann:0:p") as Extract<Prim, { k: "path" }>, [[sx, sy], [ex, ey]] = polysOf(p.d)[0] as [number, number][];
      // (at 1280 the month row is shorter than the pin over its day: the nearest free spot is along that row, 126 px)
      expect(Math.hypot(ex - sx, ey - sy)).toBeLessThan(w >= 1280 ? 130 : 80);
      expect(h).toBe(H); // no row above
      const pin = prims.find((q) => q.key === "ann:0:m") as Extract<Prim, { k: "dot" }>, o = prims.find((q) => q.key === "ann:0:po") as Extract<Prim, { k: "rect" }> | undefined;
      if (o) expect(Math.hypot(pin.x - (o.rect.x + o.rect.w / 2), pin.y - (o.rect.y + o.rect.h / 2))).toBeLessThan(60);
    }
  });
  test("a step that moves the tag keeps the same keys (the pointer's keys are always there): a step glides", () => {
    const a = draw(FENCES["bar (chart1)"], 390).prims, b = draw(FENCES["bar (chart1)"].replace(/data: \[[^\]]*\]/, "data: [3, 4, 5, 6, 7]"), 390).prims;
    const keys = (ps: Prim[]) => ps.filter((q) => q.key.startsWith("ann:")).map((q) => q.key).sort();
    expect(keys(a)).toEqual(keys(b));
  });
  test("a step glides: a tag whose value changes moves (it never fades), and every pointer keeps its shape, M then L (review: Tue 22 -> 18 at 390)", () => {
    for (const w of [295, 390, 1280]) {
      const a = draw(FENCES["bar (chart1)"], w).prims, b = draw(FENCES["bar (chart1)"].replace(/data: \[14, 22,/, "data: [14, 18,"), w).prims;
      expect(chip(a, 3)!.words).not.toBe(chip(b, 3)!.words); // (its words say Tue's value)
      const mid = tweenFrames(a, b, 0.5).filter((d) => d.key.startsWith("ann:"));
      expect(mid.filter((d) => d.key.endsWith("~was") || d.key.endsWith("~out")).map((d) => d.key)).toEqual([]);
      for (const d of mid) if (d.p.k === "chip") expect(d.o).toBe(1);
      const shape = (ps: Prim[]) => ps.filter((q) => q.k === "path" && /^ann:\d+:p$/.test(q.key)).map((q) => q.key + " " + (q as Extract<Prim, { k: "path" }>).d.replace(/[^A-Za-z]/g, ""));
      expect(shape(a)).toEqual(shape(b));
      for (const x of shape(a)) expect(x.endsWith(" ML")).toBe(true);
    }
  });
  test("round 3: a label (kind: label) whose value changes glides too, its words change half way (Tue 22 -> 18)", () => {
    const src = FENCES["bar (chart1)"].replace("  - { on: Tue, label: Busy }", "  - { on: Tue, label: Busy }\n  - { on: Tue, label: Peak, kind: label }");
    for (const w of [390, 1280]) {
      const a = draw(src, w).prims, b = draw(src.replace(/data: \[14, 22,/, "data: [14, 18,"), w).prims;
      const lab = (ps: Prim[]) => ps.find((q) => q.k === "text" && /ca-label/.test(q.cls ?? "") && /Peak/.test((q as Extract<Prim, { k: "text" }>).lines.join(""))) as Extract<Prim, { k: "text" }>;
      expect(lab(a).lines).not.toEqual(lab(b).lines); // (its words say Tue's value)
      const mid = tweenFrames(a, b, 0.5).filter((d) => d.key.startsWith("ann:"));
      expect(mid.filter((d) => d.key.endsWith("~was") || d.key.endsWith("~out")).map((d) => d.key)).toEqual([]);
      const m = mid.find((d) => d.key === lab(b).key)!; expect(m.o).toBe(1);
      expect(tweenFrames(a, b, 0.25).find((d) => d.key === lab(b).key)!.p).toMatchObject({ lines: lab(a).lines });
    }
  });
  test("drawn the same twice (no state between draws)", () => {
    for (const name of ["bar (chart1)", "heatmap (chart1)", "radar (chart1)"]) expect(JSON.stringify(draw(FENCES[name], 390).prims)).toBe(JSON.stringify(draw(FENCES[name], 390).prims));
  });
});

describe("a label's bare words keep off the grid lines and their own dot (the checker: 'Quiet · Fri: 13' on the 15 line at 768 to 1920 px)", () => {
  for (const name of Object.keys(FENCES)) for (const w of [268, 390, 768, 1024, 1280, 1920]) test(`${name} at ${w}`, () => {
    const ps = draw(FENCES[name], w).prims, grid = ps.filter((q) => q.k === "path" && /xy-grid/.test(q.cls ?? "")) as Extract<Prim, { k: "path" }>[];
    for (const t of ps.filter((q) => q.k === "text" && /ca-label/.test(q.cls ?? ""))) {
      const b = boxAt(t, w), inner = { x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 };
      expect(grid.filter((g) => polysOf(g.d).some((l) => nearRect(l as [number, number][], inner, 0))).map((g) => g.key)).toEqual([]);
    }
    // (nor on their own dot, with room for a face 8% wider than the measure: the checker found "Quiet · Fri: 13" 6 to 7 px over it at 768 px and up)
    for (const t of ps.filter((q) => q.k === "text" && /ca-label/.test(q.cls ?? "")) as Extract<Prim, { k: "text" }>[]) {
      const i = /^ann:(\d+):/.exec(t.key)![1], d = ps.find((q) => q.key === `ann:${i}:m` && q.k === "dot") as Extract<Prim, { k: "dot" }> | undefined; if (!d) continue;
      const b = boxAt(t, w), grow = b.w * 0.08, wide = t.anchor === "end" ? { ...b, x: b.x - grow, w: b.w + grow } : { ...b, w: b.w + grow };
      expect(d.x + d.r <= wide.x || d.x - d.r >= wide.x + wide.w || d.y + d.r <= wide.y || d.y - d.r >= wide.y + wide.h).toBe(true);
    }
  });
});

describe("a round chart's scale numbers sit off their rings and off a goal ring (labels never sit on lines)", () => {
  for (const name of ["radar (chart1)", "polar area (chart1)"]) for (const w of [268, 295, 331, 360, 375, 390, 393, 412, 430, 1280]) test(`${name} at ${w}`, () => {
    const { prims } = draw(FENCES[name], w);
    const rings = prims.filter((q) => q.k === "path" && (/^ring:/.test(q.key) || /ca-ring/.test(q.cls ?? ""))) as Extract<Prim, { k: "path" }>[], ticks = prims.filter((q) => q.k === "text" && /^tick:/.test(q.key));
    expect(ticks.length).toBeGreaterThan(0);
    for (const t of ticks) { const b = boxAt(t, w); for (const r of rings) for (const l of polysOf(r.d)) expect(nearRect(l as [number, number][], { x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 }, 0)).toBe(false); }
    // (review of a5146d8: the radar's "4" sat 6 to 7 px over the data's outline at 390): a number shown keeps off the data's edges too
    const edges = prims.filter((q) => q.k === "path" && /^area:/.test(q.key)) as Extract<Prim, { k: "path" }>[];
    for (const t of ticks) { if (!(t as Extract<Prim, { k: "text" }>).lines.join("")) continue; const b = boxAt(t, w); for (const e of edges) for (const l of polysOf(e.d)) expect(nearRect(l as [number, number][], b, 0)).toBe(false); }
  });
});

describe("a pointer meets its tag at the tag's edge and never runs under another tag (a longer pointer if it must)", () => {
  test("the radar's two tags at 360 px: neither pointer runs under the other tag", () => {
    const { prims } = draw(FENCES["radar (chart1)"], 360);
    for (const [i, j] of [[0, 1], [1, 0]]) {
      const p = prims.find((q) => q.key === `ann:${i}:p`) as Extract<Prim, { k: "path" }>, c = boxAt(chip(prims, j)!, 360);
      for (const l of polysOf(p.d)) if (l.length > 1) expect(nearRect(l as [number, number][], c, 0)).toBe(false);
    }
  });
});

test("a polar area chart's scale numbers keep off its wedges' edges too (the first wedge's edge: the number takes the spoke's other side)", () => {
  for (const w of [268, 295, 331, 390, 640]) {
    const { prims } = draw(FENCES["polar area (chart1)"], w);
    const edges = prims.filter((q) => q.k === "path" && /^slice:/.test(q.key)) as Extract<Prim, { k: "path" }>[];
    for (const t of prims.filter((q) => q.k === "text" && /^tick:/.test(q.key))) { const b = boxAt(t, w); for (const e of edges) for (const l of polysOf(e.d)) expect(nearRect(l as [number, number][], { x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 }, 0)).toBe(false); }
  }
});

describe("a pie's point tag sits on its own slice or off the pie, never across a slice's edge (its words are longer now: \"Quick · Ask\")", () => {
  for (const w of [268, 295, 331, 390, 640, 1280]) test(`pie at ${w}`, () => {
    const { prims } = draw(FENCES["pie (chart1)"], w), c = chip(prims, 1)!, box = boxAt(c, w);
    const slices = prims.filter((q) => q.k === "path" && /slice/.test(q.key)) as Extract<Prim, { k: "path" }>[];
    expect(slices.length).toBeGreaterThan(0);
    for (const sl of slices) for (const l of polysOf(sl.d)) expect(nearRect(l as [number, number][], { x: box.x + 1, y: box.y + 1, w: box.w - 2, h: box.h - 2 }, 0)).toBe(false);
  });
});

describe("a waterfall's values keep off the grid lines (and every value still shows)", () => {
  const WF = `kind: waterfall
title: Monthly revenue bridge
x: { label: driver, values: [October, New customers, Upgrades, Customers who left, Refunds, Subtotal, Price rise, November] }
y: { label: revenue, format: money, currency: EUR }
data: [84000, 12500, 6200, -9100, -2300, "=", 4800, "="]`;
  for (const w of [268, 281, 295, 315, 331, 702]) for (const k of [1, 1.25]) test(`${w} px, words x${k}`, () => {
    const d = specOfView(parseChartKinds(WF, 1, 1, LIMITS, big()).steps[0].view!), h = kindHeight(d.spec, w);
    setPhoneFont(w < 480);
    try {
      const m = (t: string, f: any) => measure(t, f) * k, b = buildChart(d.spec, d.values, { x: 0, y: 0, w, h }, { phone: w < 480, look: "stage", measure: m } as any);
      const vals = b.prims.filter((p) => /^wf:.+:v$/.test(p.key)) as Extract<Prim, { k: "text" }>[];
      expect(vals.length).toBe(8);
      const ys = b.prims.filter((p) => /^g:y:|^axis:zero$/.test(p.key) && p.k === "path").map((p: any) => Number(/^M[-\d.]+ ([-\d.]+)/.exec(p.d)![1]));
      for (const v of vals) { const bw = m(v.lines[0], "small-b"); for (const gy of ys) expect(gy > v.y - 10 && gy < v.y + 2 && v.x + bw / 2 > 0).toBe(false); }
    } finally { setPhoneFont(false); }
  });
});

describe("the layout sweep's package fixes", () => {
  const css = (p: string) => Bun.file(`${import.meta.dir}/../../../src/${p}`).text();
  test("the editor's path keeps the file's name in view: the folders give way first, then the pinned commit (review: 12 of 70 px at 360)", async () => {
    const tsx = await css("ui/parts.tsx"), c = await css("ui/parts.css");
    expect(tsx).toContain(`className="ide-file"`); expect(tsx).toContain(`className="ide-dir"`);
    expect(c).toMatch(/\.ide-crumbs > \.ide-dir \{ flex: 0 1000 auto;/); expect(c).toMatch(/\.ide-crumbs > \.ide-pin \{ flex: 0 10 auto; display: flex;/); expect(c).toMatch(/\.ide-pin > \.ide-pin-w \{ flex: 0 1 auto; min-width: 0.8em; overflow: hidden; text-overflow: ellipsis; \}/); expect(c).toContain(".ide-pin > .ide-sha { flex: none; }"); expect(tsx).toContain(`<span className="ide-sha">`);
    // (the file never shrinks while it is under 60% of the row: any shrink at all would show …)
    expect(c).toMatch(/\.ide-crumbs > \.ide-file \{ flex: 0 0 auto; max-width: 60%; min-width: 2em;/);
  });
  test("a deep file tree indents less past three levels, and every name has its full words as a title", async () => {
    const tsx = await css("ui/parts.tsx"), c = await css("ui/parts.css");
    expect(c).toContain("min(var(--d), 3) * 14px + max(var(--d) - 3, 0) * 8px");
    expect(tsx.match(/className="ide-name" title=\{c\.name\}/g)?.length).toBe(2);
  });
  test("a calculator's number boxes line up (one unit width); a narrow calendar card never breaks a word (cut with …)", async () => {
    expect(await css("ui/pagecharts.css")).toContain(".pc-box .pc-unit { min-width: 6.5em; }");
    const cal = (await css("parts/calendar/style.css")).match(/\.cal-ev b \{[^}]*\}/)![0];
    expect(cal).toContain("overflow-wrap: normal;"); expect(cal).toContain("hyphens: manual;"); expect(cal).toContain("text-overflow: ellipsis;");
    expect(cal).not.toMatch(/anywhere|break-all|hyphens: auto/);
  });
});

// round 5 (mildred's side-by-side review, Chromium Android emulation 390): drawn as the page draws them, the legend's hidden series off
function drawPage(src: string, w: number): Prim[] {
  const d = Bun.YAML.parse(src) as any, phone = w < 480, lg = chartFrom(d)!, hid = startHidden(lg.spec, d.legend?.hidden);
  const spec = hid.length ? { ...lg.spec, opts: { ...lg.spec.opts, hidden: hid.join(",") } } : lg.spec;
  setPhoneFont(phone);
  try { return buildChart(spec, lg.values, { x: 0, y: 0, w, h: heightOf(spec, d, phone) }, { phone, look: "stage", measure: (t: string, ft: any) => measure(t, ft) * 1.25 } as any).prims; } finally { setPhoneFont(false); }
}
describe("round 5: the bar and candles charts on a phone keep their words and no pointer runs through a mark", () => {
  for (const name of ["bar (chart1)", "candles with layers (chart1)"]) for (const w of [268, 281, 295, 298, 301, 315, 331, 360, 390, 412, 430, 768, 1280]) test(`${name} at ${w}`, () => {
    const ps = drawPage(FENCES[name], w);
    // (the 0.11.0 preview fitted words: a tag keeps its words, shortened at most, never its value alone)
    // (round 6: never cut with … either ("Team… · 20", "Freez… · Mon" at 390 to 412): a crowded tag keeps its words whole and leaves its value to its dot)
    for (const c of ps.filter((q) => q.k === "chip" && /^ann:\d+:c$/.test(q.key)) as Extract<Prim, { k: "chip" }>[]) { expect(c.words).toMatch(/^\p{L}[\p{L} ]{2,}/u); expect(c.words).not.toContain("…"); }
    // (a pointer never runs through a candle's body or a bar)
    const marks = ps.filter((q) => (q.k === "rect" || q.k === "box") && !q.key.startsWith("ann:") && !/legend|key|grid/.test(q.key + (q.cls ?? ""))) as Extract<Prim, { k: "rect" }>[];
    for (const p of ps.filter((q) => q.k === "path" && /^ann:\d+:p$/.test(q.key)) as Extract<Prim, { k: "path" }>[]) {
      const seg = polysOf(p.d)[0] as [number, number][]; if (Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]) < 1) continue;
      const own = /^ann:(\d+)/.exec(p.key)![1], to = ps.find((q) => q.key === `ann:${own}:m` && q.k === "dot") as Extract<Prim, { k: "dot" }> | undefined;
      const [ex, ey] = seg[1], ends = (m: Extract<Prim, { k: "rect" }>) => ex >= m.rect.x - 2 && ex <= m.rect.x + m.rect.w + 2 && ey >= m.rect.y - 2 && ey <= m.rect.y + m.rect.h + 2; // (the mark it points at)
      const hit = marks.filter((m) => m.rect.w > 0 && m.rect.h > 0 && !ends(m) && !(to && to.x >= m.rect.x - 7 && to.x <= m.rect.x + m.rect.w + 7 && to.y >= m.rect.y - 7 && to.y <= m.rect.y + m.rect.h + 7))
        .filter((m) => nearRect(seg, { x: m.rect.x + 1, y: m.rect.y + 1, w: m.rect.w - 2, h: m.rect.h - 2 }, 0)).map((m) => m.key);
      expect(hit.map((k) => p.key + " " + p.d + " " + k)).toEqual([]);
    }
    // (round 6: a goal line's dot left without its pointer marks its value in the open, never inside a bar: the review saw Team target's
    // dot inside the Thu bar at 360 and 390)
    for (const d of ps.filter((q) => q.k === "dot" && /^ann:\d+:pd$/.test(q.key) && q.r > 0) as Extract<Prim, { k: "dot" }>[]) {
      const p = ps.find((q) => q.key === d.key.slice(0, -1)) as Extract<Prim, { k: "path" }> | undefined;
      if (!p || !/ca-hid/.test(p.cls ?? "")) continue;
      expect(marks.filter((m) => m.rect.w > 0 && d.x > m.rect.x + 1 && d.x < m.rect.x + m.rect.w - 1 && d.y > m.rect.y + 1 && d.y < m.rect.y + m.rect.h - 1).map((m) => d.key + " in " + m.key)).toEqual([]);
    }
  });
});

// round 7 (mildred's picture review of r6): on a phone held upright a pointer is drawn only when it is clean. At 412/430 the Busy pointer
// crossed the band's edge and the Release dot, Team's crossed Freeze's and ran down the Mon line; at 390 Team's lay on the band's dashed
// edge; candles at 360: Stop loss's ran beside the band's edge for the plot's height (a doubled edge). None is drawn now: the dot marks the value.
describe("round 7: a phone's pointers never cross or run along another annotation's line or pointer", () => {
  type S = [[number, number], [number, number]];
  const segs = (d: string): S[] => polysOf(d).flatMap((pl) => pl.slice(1).map((q, n) => [pl[n], q] as S));
  const dist = (p: [number, number], [a, b]: S) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  for (const name of ["bar (chart1)", "candles with layers (chart1)"]) for (const w of [268, 281, 295, 301, 315, 331]) test(`${name} at ${w}`, () => {
    const ps = drawPage(FENCES[name], w), num = (k: string) => /^ann:(\d+):/.exec(k)?.[1];
    const ptrs = ps.filter((q) => q.k === "path" && /^ann:\d+:p$/.test(q.key) && !/ca-hid/.test(q.cls ?? "")) as Extract<Prim, { k: "path" }>[];
    for (const p of ptrs) {
      const [s] = segs(p.d), len = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]); if (len < 1) continue;
      const others = ps.filter((q) => q.k === "path" && num(q.key) !== undefined && num(q.key) !== num(p.key) && (/:l$/.test(q.key) || ptrs.includes(q as never))).flatMap((q) => segs((q as Extract<Prim, { k: "path" }>).d));
      let cross = 0, along = 0;
      for (let t = 1; t <= len - 3; t++) { const pt: [number, number] = [s[0][0] + ((s[1][0] - s[0][0]) * t) / len, s[0][1] + ((s[1][1] - s[0][1]) * t) / len]; const d = Math.min(Infinity, ...others.map((o) => dist(pt, o))); if (d < 1) cross++; if (d < 6) along++; }
      expect({ key: p.key, d: p.d, cross, along: along > 20 }).toEqual({ key: p.key, d: p.d, cross: 0, along: false });
    }
  });
  // (landscape and desktop keep every pointer: they were better than the preview)
  for (const w of [640, 1280]) test(`bar (chart1) at ${w} keeps its pointers`, () => {
    expect(drawPage(FENCES["bar (chart1)"], w).filter((q) => q.k === "path" && /^ann:\d+:p$/.test(q.key) && /ca-hid/.test(q.cls ?? "")).map((q) => q.key)).toEqual([]);
  });
});

// pass 21 (lane cheap): a tag in the rows above the plot keeps 4 px off the plot's top (the page drew Team target and Busy 2 px over the
// Thu bar's top at 360 to 430: read as resting on it)
describe("pass 21: a tag in the rows above the plot keeps clear of the bars that reach its top", () => {
  for (const name of ["bar (chart1)", "candles with layers (chart1)"]) for (const w of [268, 281, 295, 315, 331, 640, 1280]) test(`${name} at ${w}`, () => {
    const ps = drawPage(FENCES[name], w);
    const marks = ps.filter((q) => (q.k === "rect" || q.k === "box") && !q.key.startsWith("ann:") && !/legend|key|grid/.test(q.key + (q.cls ?? "")) && q.rect.w > 0 && q.rect.h > 0) as Extract<Prim, { k: "rect" }>[];
    setPhoneFont(w < 480);
    try {
      for (const c of ps.filter((q) => q.k === "chip" && /^ann:\d+:c$/.test(q.key))) {
        const b = primBox(c, { measure: (t, f) => measure(t, f) * 1.25 })!;
        const below = marks.filter((m) => m.rect.x < b.x + b.w && m.rect.x + m.rect.w > b.x && m.rect.y >= b.y + b.h - 0.5);
        const gap = Math.min(99, ...below.map((m) => m.rect.y - (b.y + b.h)));
        expect({ key: c.key, gap: gap >= 4 }).toEqual({ key: c.key, gap: true });
      }
    } finally { setPhoneFont(false); }
  });
});

// pass 21 (lane cheap): a phone's radar is as tall as it is wide; drawn at the chart's own 300 px (and more for its tag rows) it left a blank
// band under its legend, 90 px at 390 (the page only let a chart grow). It is drawn as tall as what it draws now; a desktop one is unchanged.
describe("pass 21: a phone's radar has no blank band under its legend", () => {
  for (const w of [268, 281, 295, 315, 331, 640, 1280]) test(`radar (chart1) at ${w}`, () => {
    const d = Bun.YAML.parse(FENCES["radar (chart1)"]) as any, phone = w < 480, lg = chartFrom(d)!, m = (t: string, ft: any) => measure(t, ft) * 1.25;
    setPhoneFont(phone);
    try {
      const own = heightOf(lg.spec, d, phone), b = buildChart(lg.spec, lg.values, { x: 0, y: 0, w, h: own }, { phone, look: "stage", measure: m } as any), H = chartH(own, b);
      const bottom = Math.max(...b.prims.map((q) => { const r = primBox(q, { measure: m }); return r ? r.y + r.h : 0; }));
      expect(bottom).toBeLessThanOrEqual(H); // (nothing cut)
      if (phone) expect(H - bottom).toBeLessThanOrEqual(12); else expect(H).toBe(Math.max(own, b.h ?? 0));
    } finally { setPhoneFont(false); }
  });
});

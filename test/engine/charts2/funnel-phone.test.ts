// p21j (Kirin, 4.png: "the funnel does not work for mobile, the words need to be put elsewhere"): a funnel in a part narrower than 560 px draws each stage in TWO rows.
// Row 1: the name on the left (wrapped to more lines, never cut) and "count · share · drop-off" on the right as one line. Row 2: the shape across the whole width
// (Bars: the bar and its faint lost part; Funnel: the band on one axis, the neck between bands behind the words). From 560 px the laptop layout is unchanged (funnel-layout.test.ts).
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { kindBuild, kindHeight, specOfView } from "../../../src/engine/charts/kinds";
import { PHONE_W } from "../../../src/engine/charts/kinds/funnel";
import { funnelMeasure } from "../../../src/engine/render/font";
import type { Prim } from "../../../src/engine/types";
import { wordBox } from "./funnel-box";

type T = Extract<Prim, { k: "text" }>;
const nums = (d: string): number[] => (d.match(/-?\d+\.?\d*/g) ?? []).map(Number);
const ROWS: [string, number][] = [["Visited the site", 48200], ["Opened the sign-up page", 19600], ["Created an account", 8700], ["Started a trial", 4100], ["Paid", 1350]];
const LONG: [string, number][] = [["Visited the site", 48200], ["Opened the sign-up page and read the whole of the pricing table", 19600], ["Created an account", 8700], ["Averyveryveryveryverylongwordwithnospacesatalltotestabreak", 4100], ["Paid", 1350]];
const BIG: [string, number][] = [["Visited", 4820000000], ["Opened", 1960000000], ["Paid", 135000000]];
const view = (rows: [string, number][], style: string, noted = false): any => ({ kind: "funnel", title: "T", yLabel: "", fmt: { format: "number" }, tone: "c1", style, ...(noted ? { noted: true } : {}),
  stages: rows.map(([name, value], i) => ({ name, value, ofFirst: value / rows[0][1], ofPrev: i ? value / rows[i - 1][1] : null })) });
const draw = (v: any, w: number) => {
  const { spec } = specOfView(v), h = kindHeight(spec, w);
  setPhoneFont(w < 480);
  const b = kindBuild(spec, { x: 0, y: 0, w, h }, { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any);
  return { h, ...b };
};
const text = (ps: Prim[], key: string): T => ps.find((p): p is T => p.k === "text" && p.key === key)!;
const path = (ps: Prim[], key: string): number[] => nums((ps.find((p) => p.k === "path" && p.key === key) as any).d);
const WIDTHS = [344, 360, 390, 412, 520];

describe("a funnel under 560 px: two rows a stage, the words above the shape", () => {
  test("the phone layout starts at 560 px", () => { expect(PHONE_W).toBe(560); });
  for (const style of ["bars", "funnel"]) for (const w of WIDTHS) for (const [what, rows] of [["the page's names", ROWS], ["long names", LONG], ["big numbers", BIG]] as const) for (const noted of [false, true]) {
    test(`${style} at ${w}, ${what}, notes ${noted}: name left, numbers on one line at the right, shape across the width, nothing cut or overlapping`, () => {
      const { prims, marks, h } = draw(view(rows, style, noted), w), total = w - 2;
      const words = prims.filter((p): p is T => p.k === "text");
      rows.forEach(([name], i) => {
        const n = text(prims, `stage:${i}:name`), val = text(prims, `stage:${i}:val`), share = text(prims, `stage:${i}:share`), bar = path(prims, `stage:${i}`);
        // row 1: the name from the left edge, every letter of it (wrapped, no ellipsis)
        expect(n.anchor).toBe("start"); expect(n.x).toBe(0);
        expect(n.lines.join("").includes("…")).toBe(false);
        expect(n.lines.join("").replace(/\s+/g, "")).toBe(name.replace(/\s+/g, ""));
        for (const l of n.lines) expect(funnelMeasure(l, n.cls!), `${name}: line "${l}"`).toBeLessThanOrEqual(total + 0.5);
        // the numbers: count, share and (Bars look, after the first stage) the drop-off on ONE baseline, ending at the right edge of the part, in that order
        const drop = prims.find((p): p is T => p.k === "text" && p.key === `stage:${i}:drop`);
        expect(!!drop).toBe(style === "bars" && i > 0);
        expect(share.y).toBe(val.y); expect(share.x).toBeGreaterThan(val.x);
        if (drop) { expect(drop.y).toBe(val.y); expect(drop.x).toBeGreaterThan(share.x); expect(drop.cls).toContain("kd-st-drop"); expect(drop.lines[0].startsWith("\u2212")).toBe(true); }
        const last = drop ?? share, right = wordBox(last).x1;
        const stacked = val.x === 0; // numbers too wide to share the name's line (big counts on a narrow part) sit on a line under the name, from the left edge
        expect(right).toBeLessThanOrEqual(total + 1); if (!stacked) expect(right).toBeGreaterThanOrEqual(total - 4); else expect(val.y).toBeGreaterThan(n.y + (n.lines.length - 1) * 20);
        // row 1 is above row 2: the shape starts under the words (the name's last line and the numbers)
        const lastBase = n.y + (n.lines.length - 1) * 20;
        expect(bar[1]).toBeGreaterThan(Math.max(val.y, lastBase));
        // row 2: the shape is across the part (the first is 100% of it; a note's pin keeps a little room past it)
        if (i === 0) { expect(bar[2] - bar[0]).toBeGreaterThanOrEqual(total * 0.9); expect(bar[2]).toBeLessThanOrEqual(total + 0.5); }
        expect(bar[0]).toBeGreaterThanOrEqual(0);
        // no number line over the name's lines
        const nb = n.lines.map((l, k) => { const wb = wordBox({ ...n, lines: [l], y: n.y + k * 20 }); return wb; }), vb = wordBox(val);
        if (!stacked) { expect(nb[0].x1 + 8, `${name}: the name and the numbers share row 1`).toBeLessThanOrEqual(vb.x0); }
      });
      // every word is inside the picture, and no two words touch
      const boxes = words.filter((p) => /^stage:\d+:(name|val|share|drop|sep\d)$/.test(p.key)).map((p) => ({ key: p.key, ...wordBox(p) }));
      for (const b of boxes) { expect(b.x0, b.key).toBeGreaterThanOrEqual(-0.5); expect(b.x1, b.key).toBeLessThanOrEqual(w + 0.5); expect(b.y1, b.key).toBeLessThanOrEqual(h); }
      for (let a = 0; a < boxes.length; a++) for (let c = a + 1; c < boxes.length; c++) { const A = boxes[a], B = boxes[c]; expect(Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) > 0.5 && Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0) > 0.5, `${A.key} over ${B.key}`).toBe(false); }
      // the words are clear of every bar and ghost (the Funnel look's neck passes behind them by design)
      for (const p of prims) if (p.k === "path" && /^stage:\d+(:lost)?$/.test(p.key) && !(style === "funnel" && p.key.endsWith(":lost"))) {
        const s = nums(p.d), sb = { x0: s[0], x1: s[2], y0: s[1], y1: s[4] };
        for (const b of boxes) expect(Math.min(b.x1, sb.x1) - Math.max(b.x0, sb.x0) > 0.5 && Math.min(b.y1, sb.y1) - Math.max(b.y0, sb.y0) > 0.5, `${b.key} over ${p.key}`).toBe(false);
      }
      // no leader lines (there is no number column to lead to) and the marks cover the rows, inside the picture
      expect(prims.some((p) => /:lead$/.test(p.key))).toBe(false);
      for (const m of marks.filter((m) => m.kind === "stage")) { expect(m.rect.x).toBeGreaterThanOrEqual(0); expect(m.rect.y + m.rect.h).toBeLessThanOrEqual(h + 1); }
      // a note's pin is level with the shape, just past it, inside the picture
      if (noted) rows.forEach((_, i) => { const m = marks.find((x) => x.key === `stage:${i}`)!, bar = path(prims, `stage:${i}`); expect(m.pin!.y).toBeGreaterThan(bar[1]); expect(m.pin!.y).toBeLessThan(bar[4]); expect(m.pin!.x).toBeLessThanOrEqual(total); });
    });
  }
  test("Bars: the lost part (ghost) is the length of the stage before and starts at the bar's left edge", () => {
    const { prims } = draw(view(ROWS, "bars"), 360);
    for (let i = 1; i < ROWS.length; i++) { const g = path(prims, `stage:${i}:lost`), b = path(prims, `stage:${i}`), before = path(prims, `stage:${i - 1}`); expect(g[0]).toBe(b[0]); expect(g[2]).toBeGreaterThan(b[2]); expect(Math.abs(g[2] - before[2])).toBeLessThan(1); expect(g[1]).toBe(b[1]); }
  });
  test("Funnel: bands across the width on one axis, the neck joins them, 'count · share' above each band", () => {
    const { prims } = draw(view(ROWS, "funnel"), 360);
    const b0 = path(prims, "stage:0"); expect(b0[2] - b0[0]).toBeGreaterThanOrEqual(352 * 0.9);
    for (let i = 1; i < ROWS.length; i++) { const b = path(prims, `stage:${i}`), prev = path(prims, `stage:${i - 1}`), neck = path(prims, `stage:${i}:lost`); expect((b[0] + b[2]) / 2).toBeCloseTo((b0[0] + b0[2]) / 2, 1); expect(neck[4] - neck[1]).toBeCloseTo(30, 1); expect(neck[4]).toBeCloseTo(b[1], 1); }
  });
  test("the drop-off is in its red tone class and a rise keeps the muted one", () => {
    const v = view([["A", 100], ["B", 50], ["C", 80]], "bars"), { prims } = draw(v, 360);
    expect(text(prims, "stage:1:drop").cls).not.toContain("kd-st-rise"); expect(text(prims, "stage:2:drop").cls).toContain("kd-st-rise"); expect(text(prims, "stage:2:drop").lines[0].startsWith("+")).toBe(true);
  });
  test("at 560 and over the laptop layout is unchanged: names right-aligned beside the bars, a leader to the number column", () => {
    for (const w of [560, 1378]) { const { prims } = draw(view(ROWS, "bars"), w); expect(text(prims, "stage:1:name").anchor).toBe("end"); expect(prims.some((p) => p.key === "stage:1:lead")).toBe(true); }
  });
});

import { estimateCard, slotData } from "../../../src/parts/kit/popover";
describe("a funnel stage's card on a phone is its name and one line of numbers (p21j)", () => {
  const stage = { title: "Opened the sign-up page", meta: "19,600 · 40.7% of the first", text: "40.7% of the stage before; 59.3% dropped out.", rows: [{ label: "Count", value: "19,600" }, { label: "Of the first", value: "40.7%" }, { label: "Of the stage before", value: "40.7%" }, { label: "Dropped out", value: "59.3%" }], compact: "19,600 · 40.7% of the first · 59.3% dropped" };
  test("the slot shows the title and the line, never the rows; a laptop's card keeps its rows", () => {
    const d = slotData(stage); expect(d.rows).toBeUndefined(); expect(d.title).toBe(stage.title); expect(d.meta).toBe(stage.compact);
    expect(stage.rows.length).toBe(4); expect(slotData({ title: "x", rows: stage.rows }).rows?.length).toBe(4);
  });
  test("the server's estimate for the slot is the compact card's height (about 53 px), not the 121 px of four rows", () => {
    expect(estimateCard(stage)).toBeLessThan(60); expect(estimateCard({ ...stage, compact: undefined })).toBe(121);
    expect(estimateCard({ ...stage, compact: "x".repeat(60) })).toBeGreaterThan(estimateCard(stage)); // a line that must wrap takes a second line
  });
});

describe("numbers wider than the whole row (p21j, CI's 'stage:1:drop' past the right edge)", () => {
  const HUGE: [string, number][] = [["Visitors to the website", 111111111111111], ["Registered users", 1111111111111], ["Paid", 11111111111]];
  for (const style of ["bars", "funnel"]) for (const w of [260, 302, 344, 360]) test(`${style} at ${w}: every number word is inside the part; the drop-off goes on a line under when the line is too wide`, () => {
    const { prims, h } = draw(view(HUGE, style), w), total = w - 2;
    for (const p of prims.filter((p): p is T => p.k === "text" && /:(val|share|drop|sep\d)$/.test(p.key))) { const b = wordBox(p); expect(b.x0, p.key).toBeGreaterThanOrEqual(-0.5); expect(b.x1, p.key).toBeLessThanOrEqual(total + 0.5); expect(b.y1, p.key).toBeLessThanOrEqual(h); }
    if (style === "bars" && w === 260) { const drop = text(prims, "stage:1:drop"), val = text(prims, "stage:1:val"); expect(drop.y).toBeGreaterThan(val.y); expect(drop.x).toBe(0); expect(prims.some((p) => p.key === "stage:1:sep2")).toBe(false); }
  });
});

// p21j review (mildred): the words never sit on a shape, every stage of a chart is laid out the same way, and the bar spans the whole row even with a note
describe("a funnel under 560 px: words above the shape, one rule for every stage, the whole row", () => {
  const SHORT: [string, number][] = [["Visited", 4820], ["Phone screen", 1960], ["On-site", 135], ["Offer", 40]];
  const SETS: [string, [string, number][]][] = [["the page's names", ROWS], ["short names", SHORT], ["long names", LONG], ["big numbers", BIG]];
  for (const style of ["bars", "funnel"]) for (const w of WIDTHS) for (const [what, rows] of SETS) test(`${style} at ${w}, ${what}: no word touches any shape, and every stage puts its numbers the same way`, () => {
    const { prims } = draw(view(rows, style, true), w);
    const words = prims.filter((p): p is T => p.k === "text"), shapes = prims.filter((p) => p.k === "path").map((p) => nums((p as any).d));
    for (const t of words) { const b = wordBox(t); for (const sh of shapes) { const ox = Math.min(b.x1, Math.max(sh[0], sh[2], sh[3], sh[5])) - Math.max(b.x0, Math.min(sh[0], sh[2], sh[3], sh[5])), oy = Math.min(b.y1, sh[4]) - Math.max(b.y0, sh[1]); expect(ox > 0.5 && oy > 0.5, `${t.key} on a shape`).toBe(false); } }
    // one rule: the numbers sit on the name's first line in EVERY stage, or under the name in EVERY stage
    const under = rows.map((_, i) => text(prims, `stage:${i}:val`).y > text(prims, `stage:${i}:name`).y + 1);
    expect(new Set(under).size).toBe(1);
  });
  for (const style of ["bars", "funnel"]) for (const w of WIDTHS) test(`${style} at ${w}, with a note: the first shape spans the whole row, and a pin stays inside the row`, () => {
    const { prims, marks } = draw(view(ROWS, style, true), w), total = w - 2, b0 = path(prims, "stage:0");
    expect(b0[2] - b0[0]).toBeCloseTo(total, 0);
    for (const m of marks) expect(m.pin!.x).toBeLessThanOrEqual(total);
  });
  test("short names whose numbers fit beside them go on one line in every stage", () => {
    const { prims } = draw(view(SHORT, "bars"), 390);
    for (let i = 0; i < SHORT.length; i++) expect(text(prims, `stage:${i}:val`).y).toBe(text(prims, `stage:${i}:name`).y);
  });
});

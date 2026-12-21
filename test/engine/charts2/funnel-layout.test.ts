// Kirin's reference: a single readable number column in Bars; Funnel (Kirin, p21e: no circles, keep the drop-off) uses the same column.
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { kindBuild, kindHeight, specOfView } from "../../../src/engine/charts/kinds";
import { buildChart } from "../../../src/engine/charts/build";
import { funnelMeasure } from "../../../src/engine/render/font";
import type { Prim } from "../../../src/engine/types";

type Text = Extract<Prim, { k: "text" }>;
const rows: [string, number][] = [["Visited the site", 48200], ["Opened the sign-up page", 19600], ["A stage with a really long name that must wrap without losing any words", 8700], ["Paid", 1350]];
const draw = (style: "bars" | "funnel", w: number) => {
  const view = { kind: "funnel", title: "T", yLabel: "", fmt: { format: "number" }, tone: "c1", style,
    stages: rows.map(([name, value], i) => ({ name, value, ofFirst: value / rows[0][1], ofPrev: i ? value / rows[i - 1][1] : null })) } as const;
  const { spec } = specOfView(view), h = kindHeight(spec, w);
  setPhoneFont(w < 480);
  return { h, ...kindBuild(spec, { x: 0, y: 0, w, h }, { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [] }) };
};
const text = (ps: Prim[], key: string) => ps.find((p): p is Text => p.k === "text" && p.key === key)!;
const path = (ps: Prim[], key: string) => (ps.find((p) => p.k === "path" && p.key === key) as Extract<Prim, { k: "path" }>).d;
const nums = (d: string) => (d.match(/-?\d+\.?\d*/g) ?? []).map(Number);

describe("the reference's number layout", () => {
  for (const w of [296, 330, 360, 390, 430, 640, 768, 1378, 1920]) {
    test(`Bars at ${w}: names on the left, a shared bar origin, count over percent in one right column, leaders to the numbers`, () => {
      const { prims } = draw("bars", w);
      const bars = rows.map((_, i) => nums(path(prims, `stage:${i}`)));
      const vals = rows.map((_, i) => text(prims, `stage:${i}:val`));
      for (const [i, [name]] of rows.entries()) {
        const n = text(prims, `stage:${i}:name`), v = vals[i], s = text(prims, `stage:${i}:share`);
        expect(n.anchor).toBe("end"); expect(n.x).toBeLessThan(bars[i][0]);
        expect(n.lines.length).toBe(1); expect(n.lines[0] === name || (n.lines[0].endsWith("…") && name.startsWith(n.lines[0].slice(0, -1)))).toBe(true); // p21g TYPE: one line, whole or cut
        expect(bars[i][0]).toBe(bars[0][0]);
        expect(v.x).toBe(vals[0].x); expect(s.x).toBe(v.x); expect(s.anchor).toBe(v.anchor);
        expect(v.x).toBeGreaterThan(bars[0][2]); expect(s.y - v.y).toBeGreaterThanOrEqual(20);
        const lead = nums(path(prims, `stage:${i}:lead`));
        expect(lead[0]).toBeGreaterThanOrEqual(bars[i][2]); expect(lead[2]).toBeLessThan(v.x);
      }
    });
    test(`Funnel at ${w}: no circles; names right-aligned at the left, bands from one edge with the drop-off between them, count over percent in the Bars column`, () => {
      const { prims, marks, h } = draw("funnel", w), bars = draw("bars", w).prims;
      expect(prims.some((p) => /:badge$|:link$/.test(p.key))).toBe(false); // Kirin: "i dont like the circle"
      const bands = rows.map((_, i) => nums((prims.find((p) => p.key === `stage:${i}`) as any).d));
      for (const [i] of rows.entries()) {
        const n = text(prims, `stage:${i}:name`), v = text(prims, `stage:${i}:val`), s = text(prims, `stage:${i}:share`);
        expect(n.anchor).toBe("end"); expect(n.x).toBe(text(prims, "stage:0:name").x); expect(n.x).toBeLessThan(bands[i][0]);
        expect((bands[i][0] + bands[i][2]) / 2).toBeCloseTo((bands[0][0] + bands[0][2]) / 2, 1); // p21g (Kirin): every band is centred on one vertical axis
        const lead = nums(path(prims, `stage:${i}:lead`)); // the horizontal guide from the band's right edge to its number is kept
        expect(lead[0]).toBeGreaterThanOrEqual(bands[i][2]); expect(lead[0]).toBeLessThan(bands[i][2] + 3); expect(lead[2]).toBeLessThan(v.x); expect(lead[1]).toBeCloseTo((bands[i][1] + bands[i][4]) / 2, 1);
        // the same right-hand column as Bars: count (start) over percent (start), at the Bars view's x
        expect(v.anchor).toBe("start"); expect(s.anchor).toBe("start"); expect(s.x).toBe(v.x); expect(s.y).toBeGreaterThan(v.y);
        expect(v.x).toBe(text(bars, `stage:${i}:val`).x);
        expect(v.x).toBeGreaterThan(bands[0][2]);
        expect(s.y + 6).toBeLessThanOrEqual(h);
        if (i) { // the drop-off shape is symmetric: its top is the band above, its bottom is this band, on both sides
          const lost = nums((prims.find((p) => p.key === `stage:${i}:lost`) as any).d);
          expect(lost[0]).toBeCloseTo(bands[i - 1][0], 1); expect(lost[2]).toBeCloseTo(bands[i - 1][2], 1);
          expect(lost[5]).toBeCloseTo(bands[i][0], 1); expect(lost[3]).toBeCloseTo(bands[i][2], 1);
          expect((lost[0] + lost[2]) / 2).toBeCloseTo((lost[5] + lost[3]) / 2, 1);
        }
      }
      // even spacing: every band the same height and the same gap between bands
      const gaps = bands.slice(1).map((b, i) => b[1] - bands[i][4]);
      for (const g of gaps) expect(Math.abs(g - gaps[0])).toBeLessThan(0.6);
      expect(marks[1].text).toContain("of the stage before");
      expect(marks[1].text).toContain("dropped out");
    });
  }
});

describe("a side legend leaves enough room for the readable columns", () => {
  for (const style of ["bars", "funnel"] as const) for (const w of [268, 296, 390, 640, 1378]) test(`${style} at ${w}: the key and every name (whole, or cut with an ellipsis) fit; a narrow side key moves above`, () => {
    const view = { kind: "funnel", title: "T", yLabel: "", fmt: { format: "number" }, tone: "c1", style,
      stages: rows.map(([name, value], i) => ({ name, value, ofFirst: value / rows[0][1], ofPrev: i ? value / rows[i - 1][1] : null })) } as const;
    const d = specOfView(view), spec = { ...d.spec, opts: { ...d.spec.opts, "legend.at": "right" } }, h = kindHeight(spec, w);
    setPhoneFont(w < 480);
    const b = buildChart(spec, d.values, { x: 0, y: 0, w, h }, { phone: w < 480, look: "stage", measure });
    const hidden = buildChart({ ...spec, opts: { ...spec.opts, hidden: "2" } }, d.values, { x: 0, y: 0, w, h }, { phone: w < 480, look: "stage", measure });
    expect(hidden.h ?? h).toBe(b.h ?? h); // hiding the longest name retains the plot's room
    const key = b.marks.filter(m=>m.kind==="key"), stage = b.marks.filter(m=>m.kind==="stage");
    expect(key.length).toBeGreaterThanOrEqual(rows.length);
    if(w < 480) expect(Math.max(...key.map(m=>m.rect.y+m.rect.h))).toBeLessThanOrEqual(Math.min(...stage.map(m=>m.rect.y)));
    for(const p of b.prims) if(p.k==="text" && /^stage:/.test(p.key)) {
      const width = Math.max(...p.lines.map(l=>funnelMeasure(l,p.cls ?? ""))); // p21g TYPE: the data face, at the size and weight each word is drawn
      const left = p.anchor==="end"?p.x-width:p.anchor==="middle"?p.x-width/2:p.x;
      expect(left).toBeGreaterThanOrEqual(-0.5);expect(left+width).toBeLessThanOrEqual(w+0.5);
      expect(p.y+5+(p.lines.length-1)*18).toBeLessThanOrEqual((b.h??h)+0.5);
    }
  });
});

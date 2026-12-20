// Pass 21e, lane PIE (Kirin: "for pie charts, the clicking is broken"), the drawing's side (test/pie-click-browser.test.ts presses them):
// a slice's mark takes a tap only on its own slice (a `hit` shape, not its bounding box: the boxes of a round chart overlap), its card points at
// the slice's middle, and no legend item moves when one hides (a hidden slice's words drop their share, so the item kept the room of fewer words).
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { buildChart } from "../../../src/engine/charts/build";
import type { ChartSpec } from "../../../src/engine/types";
import { DOUGHNUT, PIE, POLAR } from "../chradial/fixtures";

const at = (w: number) => { setPhoneFont(w < 480); return { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any; };
const RINGS: ChartSpec = { ...DOUGHNUT, x: ["hit", "stale", "miss"], series: [{ name: "first hour", role: null, values: [7400, 600, 1200] }, { name: "second hour", role: null, values: [8200, 800, 1800] }] };
const build = (s: ChartSpec, w: number, hidden = "") => buildChart({ ...s, opts: { ...s.opts, ...(hidden ? { hidden } : {}) } }, s.series.map((x) => x.values), { x: 0, y: 0, w, h: w < 480 ? 300 : 340 }, at(w));
const CASES: [string, ChartSpec][] = [["pie", PIE], ["doughnut, two rings", RINGS], ["polar area", POLAR]];

describe("a slice's mark is its own slice", () => {
  for (const [name, s] of CASES) for (const w of [1280, 358]) test(`${name} at ${w}: every slice mark has a tap shape and its card points inside its box`, () => {
    const ms = build(s, w).marks.filter((m) => m.kind === "slice");
    expect(ms.length).toBe(s.series.length * s.x.length);
    for (const m of ms) {
      expect(m.hit).toMatch(/^M/);
      const c = (m as any).card as { x: number; y: number };
      expect(c.x >= m.rect.x && c.x <= m.rect.x + m.rect.w && c.y >= m.rect.y && c.y <= m.rect.y + m.rect.h).toBe(true);
    }
  });
  test("a doughnut's inner ring keeps its tap shape inside its own ring (no help shape over the outer ring)", () => {
    const ms = build(RINGS, 1280).marks.filter((m) => m.kind === "slice" && m.key.startsWith("slice:0:"));
    for (const m of ms) expect(m.help).toBeUndefined();
  });
});

// the Format page's pie: a tag on Ask ("Quick") takes a row above the pie; hiding Ask took the row away and the chart, legend too, moved up
const TAGGED: ChartSpec = { ...PIE, opts: { ...PIE.opts, ann: JSON.stringify([{ kind: "point", label: "Quick", on: "Ask" }, { kind: "note", label: "Generate is the slow part", on: "Generate" }]) } };
CASES.push(["pie with a tag on a slice", TAGGED]);
// review 21e: shares that grow when a slice hides (1, 8, 91: hide Gamma and Alpha reads 11%, Beta 89%); a right column and rows that wrap
const SHARES: ChartSpec = { ...PIE, x: ["Alpha", "Beta", "Gamma"], series: [{ name: "n", role: null, values: [1, 8, 91] }] };
const SHARES5: ChartSpec = { ...PIE, x: ["Alpha one", "Beta two", "Gamma three", "Delta four", "Epsilon five"], series: [{ name: "n", role: null, values: [1, 2, 3, 4, 990] }] };
CASES.push(["pie, shares that grow", SHARES], ["pie, five shares that grow", SHARES5]);

describe("no legend item moves when one hides", () => {
  for (const [name, s] of CASES) for (const w of [1280, 358, 295]) test(`${name} at ${w}`, () => {
    const keys = (h: string) => build(s, w, h).marks.filter((m) => m.kind === "key" && (m.series ?? -1) >= 0).map((m) => `${m.series} ${Math.round(m.rect.x)},${Math.round(m.rect.y)} ${Math.round(m.rect.w)}x${Math.round(m.rect.h)}`);
    const all = keys(""), n = s.x.length;
    // every item alone, then every pair (one hidden after another)
    for (let i = 0; i < n; i++) { expect(keys(String(i))).toEqual(all); for (let j = i + 1; j < n; j++) expect(keys(`${i},${j}`)).toEqual(all); }
  });
});

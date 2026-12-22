// Pass 21h: neighbouring lines of one chart are easy to tell apart. A line has no fill to help, so a series that took a close family by name
// (`tone: 5` teal after `tone: 1` blue, "Library loans per month") is given the first Chart.js family that is clear of every earlier line.
import { describe, expect, test } from "bun:test";
import { apartLines, LINE_CLASH, type Ser } from "../../src/engine/charts/xy/model";
const HUE: Record<string, number | null> = { c1: 204, c2: 348, c3: 31, c4: 43, c5: 180, c6: 258, c7: null, c8: 140 };
const gap = (a: string, b: string) => { const x = HUE[a], y = HUE[b]; if (x == null || y == null) return 180; const d = Math.abs(x - y) % 360; return Math.min(d, 360 - d); };
const ser = (i: number, role: string, kind = "line") => ({ i, role, kind }) as unknown as Ser;
const run = (roles: string[], named = true) => { const s = roles.map((r, i) => ser(i, r)); apartLines(s, () => named); return s.map((x) => x.role); };
describe("lines of one chart take colours that are clearly apart", () => {
  test("Library loans: blue, teal (tone 5), purple becomes blue, red, purple", () => { expect(run(["c1", "c5", "c6"])).toEqual(["c1", "c2", "c6"]); });
  test("no two lines of any named set are closer than the limit, whatever the tones", () => {
    for (let a = 1; a <= 8; a++) for (let b = 1; b <= 8; b++) for (let c = 1; c <= 8; c++) {
      const out = run([`c${a}`, `c${b}`, `c${c}`]);
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (out[i] === out[j]) expect([a, b, c, out]).toBe("a repeated colour only when the author repeated it");
      // an earlier line is never moved; a later one that was moved is clear of all before it
      expect(out[0]).toBe(`c${a}`);
      for (let j = 1; j < 3; j++) if (out[j] !== [`c${a}`, `c${b}`, `c${c}`][j]) for (let i = 0; i < j; i++) expect(gap(out[i], out[j])).toBeGreaterThanOrEqual(LINE_CLASH);
    }
  });
  test("series with no tone keep the palette order; bars are never moved", () => {
    expect(run(["c1", "c2", "c3", "c4"], false)).toEqual(["c1", "c2", "c3", "c4"]);
    const bars = [ser(0, "c1", "bar"), ser(1, "c5", "bar")]; apartLines(bars, () => true); expect(bars.map((s) => s.role)).toEqual(["c1", "c5"]);
  });
});

import { rowsOfLines } from "../../src/engine/charts/xy/shared";
describe("a card's dot matches the drawn mark", () => {
  test("a line, area or point series' dot is its edge colour; a bar's is the fill (its family)", () => {
    const sers = [{ i: 0, name: "A", role: "c1", kind: "line" }, { i: 1, name: "B", role: "c2", kind: "bar" }, { i: 2, name: "C", role: "c3", kind: "area" }];
    const rows = rowsOfLines([{ s: 0, v: "A: 1" }, { s: 1, v: "B: 2" }, { s: 2, v: "C: 3" }], sers)!;
    expect(rows.map((r) => r.role)).toEqual(["var(--c1-mark-edge)", "c2", "var(--c3-mark-edge)"]);
  });
});

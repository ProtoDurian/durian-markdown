// pass 21g TYPE (jaeda's (c)): on the page a horizontal bar chart's category label is ONE line and its column gets its room first (up to 46% of a phone's plot, 40% of a desktop's);
// a label that still does not fit ends in an ellipsis (the bar's card and the table keep the whole label). Never "Run a / CyanPrint…" and never "Copy an old repo by / hand".
// The stage's bars (ctx without oneLine, test/engine/polish/lines.test.tsx) keep their wrapped labels and old column.
import { expect, test } from "bun:test";
import { CHART } from "../../../src/engine/charts";
import { dataMeasure } from "../../../src/engine/charts/data-type";
import type { Prim } from "../../../src/engine/types";

const X = ["Copy an old repo by hand", "Run a CyanPrint template", "Follow a wiki checklist"];
const draw = (w: number, phone: boolean, one: boolean) => {
  const spec = { kind: "bar", title: "", unit: null, x: X, series: [{ name: "minutes", role: null, values: [18, 2, 12] }], flags: ["horizontal"], opts: {} } as any;
  const ctx = { phone, look: "stage" as const, oneLine: one, measure: dataMeasure, step: 0, prev: null, max: [[18, 2, 12]], lit: [] as string[] };
  return CHART.bar.draw(spec, [[18, 2, 12]], { x: 0, y: 0, w, h: 300 }, ctx) as Prim[];
};
const cats = (f: Prim[]) => f.filter((q): q is Extract<Prim, { k: "text" }> => q.k === "text" && /^c:/.test((q as any).key ?? ""));

for (const [w, phone] of [[268, true], [300, true], [340, true], [800, false], [1100, false]] as const) test(`a label is one line, whole or ending in an ellipsis, at a ${phone ? "phone" : "desktop"} plot ${w} px wide`, () => {
  const all = cats(draw(w, phone, true));
  expect(all.length).toBe(X.length); // one text per label: no second line
  for (const c of all) {
    expect(c.lines.length).toBe(1);
    const t = c.lines[0], whole = X.includes(t);
    expect(whole || (t.endsWith("…") && X.some((x) => x.startsWith(t.slice(0, -1))))).toBe(true);
  }
  if (!phone) expect(all.map((c) => c.lines[0])).toEqual(X); // a desktop gives all three their whole width
});

test("the stage's bars (no oneLine) keep their wrapped labels", () => {
  const all = cats(draw(800, false, false));
  expect(all.length).toBeGreaterThan(X.length - 1);
  expect(all.some((c) => c.lines.length > 1 || all.length > X.length)).toBe(true);
});

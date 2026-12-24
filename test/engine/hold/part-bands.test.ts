// Pass 21k, the jump: the height a sankey, a trace and a wardley map hold from the first paint is the height the woken part draws, at every width.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../../../src/index";
import { holdAt } from "../../../src/ui/hold";
import { sankeyBands, sankeyHeightAt } from "../../../src/parts/sankey/view";
import { wardleyBands, wardleyHeightAt } from "../../../src/parts/wardley/view";
import { traceHeight } from "../../../src/parts/trace/view";

const blocks = (parse(readFileSync(join(import.meta.dir, "../../../fixtures/parts/samples.dh.md"), "utf8")).blocks as any[]);
test("sankey: the band is never shorter than the plan, at any width", () => {
  const all = blocks.filter((b) => b.type === "sankey" && !b.data.errors.length);
  expect(all.length).toBeGreaterThan(0);
  for (const b of all) { const bands = sankeyBands(b.data); for (let w = 200; w <= 1400; w += 5) expect(holdAt(bands, w), `sankey w=${w}`).toBeGreaterThanOrEqual(sankeyHeightAt(b.data, w) - 0.5); }
});
test("wardley: the band is the drawing's height (within a rung's slope: the map stops growing at 1.5 times its width, 960, a few px before rung 968) at every width", () => {
  const all = blocks.filter((b) => b.type === "wardley" && !b.data.errors.length);
  expect(all.length).toBeGreaterThan(0);
  for (const b of all) { const bands = wardleyBands(b.data); for (let w = 240; w <= 1400; w += 5) expect(Math.abs(holdAt(bands, w) - wardleyHeightAt(b.data, w)), `wardley w=${w}`).toBeLessThan(6); }
});
test("trace: a phone's rows are 20 px taller and the axis 16 px; the class changes at 560, a rung of the ladder", () => {
  expect(traceHeight(5, false)).toBe(28 + 5 * 28 + 6);
  expect(traceHeight(5, true)).toBe(44 + 5 * 48 + 6);
});
test("compare: the phone's One or All choice is a pure function of the width (criteria column + 112 px per option)", async () => {
  const { compareNeed } = await import("../../../src/parts/compare/view");
  const all = blocks.filter((b) => b.type === "compare" && b.data.compare);
  expect(all.length).toBeGreaterThan(0);
  for (const b of all) { const c = b.data.compare, need = compareNeed(c); expect(need).toBeGreaterThanOrEqual(120 + c.options.length * 112 + 2); expect(compareNeed({ ...c, options: [...c.options, c.options[0]] })).toBe(need + 112); }
});
test("flame: a phone's rows are 28 px, a wide drawing's 24, the class changes at 560", async () => {
  const { flameHeightAt, flameBands } = await import("../../../src/parts/flame/view");
  const all = blocks.filter((b) => b.type === "flame" && b.data.frames?.length);
  expect(all.length).toBeGreaterThan(0);
  for (const b of all) { const bands = flameBands(b.data); for (let w = 240; w <= 1400; w += 7) expect(holdAt(bands, w), `flame w=${w}`).toBeGreaterThanOrEqual(flameHeightAt(b.data, w) - 0.5); }
});

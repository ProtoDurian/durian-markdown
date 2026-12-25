// Pass 21k, the jump: a chart's canvas box has its final height from the first paint. The server writes the bands (chartBands); the box is as tall
// as the tallest the drawing is anywhere in a rung of the width ladder, so a drawing is never clipped (and a phone's radar, as tall as it is wide,
// is exactly a + w). This guards every chart in the fixtures: for every width the band is at least what the drawing needs.
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../../../src/index";
import { chartFrom } from "../../../src/engine/charts/legacy";
import { canvasHeightAt, chartBands } from "../../../src/engine/charts/page";
import { holdAt } from "../../../src/ui/hold";
import { flattenLayers } from "../../../src/core/chart-layers";

const dir = join(import.meta.dir, "../../../fixtures/format");
test("every fixture chart: the band is never shorter than the drawing, at any width", () => {
  let n = 0; const short: string[] = [];
  for (const f of readdirSync(dir).filter((x) => /^(1[1-9]|2\d|3[01]|7[5-9]|8[23])-/.test(x))) {
    for (const b of parse(readFileSync(join(dir, f), "utf8")).blocks as any[]) {
      if (b.type !== "chart" || !b.chart) continue;
      const spec = flattenLayers(b.chart), start = Object.fromEntries((b.controls ?? []).filter((c: any) => c.kind !== "button").map((c: any) => [c.name, c.value]));
      const lg = chartFrom(spec, start, 0); if (!lg || lg.error) continue;
      const p = { spec: lg.spec, values: lg.values, legacy: spec } as any, bands = chartBands(p); n++;
      expect(bands, f).toBeDefined();
      for (let w = 200; w <= 1400; w += 7) { const need = canvasHeightAt(p, w), got = holdAt(bands!, w); if (got < need - 4) short.push(`${f} w=${w}: band ${Math.round(got)} < drawing ${Math.round(need)}`); }
    }
  }
  expect(n).toBeGreaterThan(15);
  expect(short.slice(0, 8)).toEqual([]);
}, 120000);

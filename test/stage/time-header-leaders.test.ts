// @ts-nocheck: a stage test as the others in this folder
// pass 21 ("Time, the details", Parcel holders: tick numbers 840..871 stacked over a phone's 32 header columns): each number
// wider than its column stands on a shelf over the header band, tied to its column by a short leader. The leaders ran through
// the number on the shelf above or below (Chromium Android emulation and WebKit iPhone emulation, 375 to 393 px pages).
// No leader comes within 3 px of another number now, at the browser's glyph width.
import { expect, test } from "bun:test";
import { join } from "node:path";
import { compile } from "../../src/engine/pipeline";
import { curvePoints } from "../../src/engine/render/route";
import { textBox } from "../../src/engine/render/svg";
import { fencesOf } from "../engine/parse/fixtures";

test("a stacked tick number's leader keeps 3 px clear of every other number (Parcel holders, phone widths)", () => {
  const c = compile(fencesOf(join(import.meta.dir, "samples/format-stages.dh.md")).find((f) => f.text.includes("title: Parcel holders"))!.src);
  const rows: string[] = []; let leaders = 0;
  for (let w = 290; w <= 340; w++) { const plan = c.plan(w);
    for (let k = 0; k < c.states.length; k++) { const fr = plan.frame(k);
      const nums = fr.filter((p) => p.k === "text" && !p.rotate && /^8[4-7]\d$/.test(p.lines.join(" ")));
      for (const l of fr.filter((p) => p.k === "path" && /stg-time-leader/.test(p.cls ?? ""))) {
        const pts = curvePoints(l.d), x = pts[0].x, top = Math.min(...pts.map((q) => q.y)), bot = Math.max(...pts.map((q) => q.y)); leaders++;
        // a browser draws these glyphs up to 12% wider than measured; the glyphs fill the text box less 3 px at its top
        for (const t of nums) { const m = textBox(t, plan.phone), b = { x: m.x - m.w * .06 - 3, w: m.w * 1.12 + 6, y: m.y + 3, h: m.h - 4 };
          const own = x > m.x && x < m.x + m.w && (bot <= b.y + 1 || top >= b.y + b.h - 1);
          if (!own && x > b.x && x < b.x + b.w && top < b.y + b.h && bot > b.y) rows.push(`w${w} k${k}: leader at ${x.toFixed(1)} (${top.toFixed(0)}..${bot.toFixed(0)}) through "${t.lines.join(" ")}" ${b.x.toFixed(1)}..${(b.x + b.w).toFixed(1)}, ${b.y.toFixed(0)}`); } }
    } }
  expect(leaders).toBeGreaterThan(0);
  expect(rows.slice(0, 12)).toEqual([]);
});

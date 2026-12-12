// @ts-nocheck: a stage test as the others in this folder
// pass 20, late fixes for "chips on lines" in the time scenes (Format page sweep, all 21 views):
//  1. "Units on a ruler": on a wide page "queued" was repeated in each one-hour cell and ran over every cell border
//  2. a dashed time marker ran through the end letters of a word it judged clear at its measured size ("rolling")
//  3. a window's name sat on its dashed top edge; a ruler dot's "newest" sat on the window's bottom edge on a phone
import { expect, test } from "bun:test";
import { compile } from "../../src/engine/pipeline";
import { curvePoints } from "../../src/engine/render/route";
import { textBox } from "../../src/engine/render/svg";
import { allFixtureFences } from "../engine/parse/fixtures";

const fence = (id: string) => compile(allFixtureFences().find((f) => f.id === id)!.src);
const words = (fr, s: string) => fr.filter((p) => p.k === "text" && p.lines.join(" ") === s);

test("on a wide page a cell word keeps 3 px inside its cell at the browser's glyph width, or stands under the row", () => {
  const c = fence("stage/09-animation-units-on-a-ruler#1"), rows: string[] = [];
  let seen = 0;
  for (const w of [640, 700, 760, 1000]) { const plan = c.plan(w);
    for (let k = 0; k < c.states.length; k++) { const fr = plan.frame(k);
      const cells = fr.filter((p) => p.k === "rect" && /stg-time-cell/.test(p.cls ?? "")).map((p) => p.rect);
      for (const t of fr.filter((p) => p.k === "text")) { const m = textBox(t, plan.phone), cx = m.x + m.w / 2, half = m.w * 1.2 / 2;
        for (const r of cells) { const cy = t.y - 4; if (!(cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h)) continue; seen++;
          if (cx - half < r.x + 3 || cx + half > r.x + r.w - 3) rows.push(`w${w} k${k}: "${t.lines.join(" ")}" ${(cx - half).toFixed(1)}..${(cx + half).toFixed(1)} in cell ${r.x.toFixed(1)}..${(r.x + r.w).toFixed(1)}`); } }
      // every state's word is still drawn: in its cells or once under the row
      for (const s of ["queued", "working"]) if (k === 0) expect(words(fr, s).length).toBeGreaterThan(0);
    } }
  expect(seen).toBeGreaterThan(0);
  expect(rows).toEqual([]);
});

test("a time marker breaks for a word whose last letters come within 3 px of it", () => {
  const rows: string[] = [];
  let seen = 0;
  for (const id of ["stage/05-animation-time#1", "stage/06-animation-time-up-close#1", "stage/08-animation-time-detail-static#1"]) { const c = fence(id);
  for (let w = 300; w <= 760; w += w < 440 ? 2 : 20) { const plan = c.plan(w);
    for (let k = 0; k < c.states.length; k++) { const fr = plan.frame(k);
      const lines = fr.filter((p) => p.k === "path" && /:at:/.test(p.id ?? "")).map((p) => curvePoints(p.d)).filter((pts) => pts.every((q) => Math.abs(q.x - pts[0].x) < .01)).map((pts) => [pts[0], ...pts.slice(1)].sort((p, q) => p.y - q.y)).map((pts) => [pts[0], pts.at(-1)]);
      for (const t of fr.filter((p) => p.k === "text" && !p.rotate)) { const m = textBox(t, plan.phone), top = m.y + 4, bot = m.y + m.h - 2;
        for (const pts of lines) { const x = pts[0].x, y0 = Math.min(pts[0].y, pts[1].y), y1 = Math.max(pts[0].y, pts[1].y);
          if (y0 >= bot || y1 <= top) continue;
          // a word beside the line at its anchored edge is that line's own label; a word that grows towards the line keeps 3 px
          const grow = t.anchor === "middle" ? [3, 3] : t.anchor === "end" ? [3, 0] : [0, 3];
          seen++;
          if (x > m.x - grow[0] + .01 && x < m.x + m.w + grow[1] - .01) rows.push(`${id} w${w} k${k}: line at ${x.toFixed(1)} (${y0.toFixed(0)}..${y1.toFixed(0)}) beside "${t.lines.join(" ")}" ${m.x.toFixed(1)}..${(m.x + m.w).toFixed(1)}`); } }
    } } }
  expect(seen).toBeGreaterThan(0);
  expect(rows).toEqual([]);
});

test("a window's name and a ruler dot's words keep clear of the window's dashed edges", () => {
  const c = fence("stage/11-test-dots-on-a-ruler#1"), rows: string[] = [];
  let seen = 0;
  for (const w of [360, 375, 390, 412, 700, 1000]) { const plan = c.plan(w);
    for (let k = 0; k < c.states.length; k++) { const fr = plan.frame(k);
      const win = fr.find((p) => p.k === "rect" && /stg-dash/.test(p.cls ?? "") && p.fill === "none")?.rect; if (!win) continue;
      const inside = fr.filter((p) => p.k === "text" && !p.rotate).map((t) => ({ t, m: textBox(t, plan.phone) })).filter(({ m }) => m.x + m.w > win.x && m.x < win.x + win.w && m.y + m.h > win.y - 2 && m.y < win.y + win.h + 2);
      for (const { t, m } of inside) { seen++;
        // glyphs: cap top 0.78 em over the baseline, descenders 0.25 em under it (12 px words)
        const base = t.y, capTop = base - 12 * .78, foot = base + 12 * .25;
        if (capTop < win.y + 3 && foot > win.y - 3) rows.push(`w${w} k${k}: "${t.lines.join(" ")}" ${capTop.toFixed(1)}..${foot.toFixed(1)} on the top edge ${win.y.toFixed(1)}`);
        if (capTop < win.y + win.h + 3 && foot > win.y + win.h - 3) rows.push(`w${w} k${k}: "${t.lines.join(" ")}" ${capTop.toFixed(1)}..${foot.toFixed(1)} on the bottom edge ${(win.y + win.h).toFixed(1)}`); }
    } }
  expect(seen).toBeGreaterThan(0);
  expect(rows).toEqual([]);
});

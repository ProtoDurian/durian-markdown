// @ts-nocheck: a stage test as the others in this folder
// pass 20 (C3, "the chips are still on lines"): a bar too narrow for its name puts the name under the row, tied to the bar by a
// leader. The names were stacked left to right, so a later name's leader ran down through the name before it (the Format page's
// "Repeated pings" on a phone: the second ping's leader through the first "ping"). No leader passes through another name now.
import { expect, test } from "bun:test";
import { compile } from "../../src/engine/pipeline";
import { curvePoints } from "../../src/engine/render/route";
import { textBox } from "../../src/engine/render/svg";
import { allFixtureFences } from "../engine/parse/fixtures";

test("no name's leader under a time row runs through another name (short pulses, every phone and desktop width)", () => {
  const c = compile(allFixtureFences().find((f) => f.id === "stage/32-test-short-pulses-readable-intervals#1")!.src);
  const rows: string[] = []; let leaders = 0;
  for (const w of [300, 313, 327, 330, 347, 356, 363, 380, 700]) { const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) { const fr = plan.frame(k);
      const leads = fr.filter((p) => p.k === "path" && /stg-time-leader/.test(p.cls ?? "")), names = fr.filter((p) => p.k === "text" && p.lines.join(" ") === "ping");
      leaders += leads.length;
      for (const l of leads) { const pts = curvePoints((l as { d: string }).d), x = pts[0].x, top = Math.min(...pts.map((q) => q.y)), bot = Math.max(...pts.map((q) => q.y));
        // a browser draws these glyphs up to 12% wider than measured (stage-time.ts allows for it), and the leader keeps 2 px off
        for (const t of names) { const m = textBox(t, plan.phone), b = { x: m.x - m.w * 0.06 - 2, y: m.y, w: m.w * 1.12 + 4, h: m.h };
          if (x > b.x - 1 && x < b.x + b.w + 1 && top < b.y + 2 && bot > b.y + b.h - 2) rows.push(`w${w} k${k}: leader at ${x.toFixed(1)} (${top.toFixed(0)}..${bot.toFixed(0)}) through "ping" ${b.x.toFixed(1)}..${(b.x + b.w).toFixed(1)}, ${b.y.toFixed(0)}`); } }
    } }
  expect(leaders).toBeGreaterThan(0);
  expect(rows).toEqual([]);
});

// pass 20: a leader touched the top of its own name's glyphs in a browser (2 px crossings); it stops 3 px above the name now
test("a leader under a time row stops clear above its own name", () => {
  const c = compile(allFixtureFences().find((f) => f.id === "stage/32-test-short-pulses-readable-intervals#1")!.src);
  const rows: string[] = []; let seen = 0;
  for (const w of [300, 327, 356, 380, 700]) { const plan = c.plan(w), fr = plan.frame(1);
    const names = fr.filter((p) => p.k === "text" && p.lines.join(" ") === "ping");
    for (const l of fr.filter((p) => p.k === "path" && /stg-time-leader/.test(p.cls ?? ""))) {
      const pts = curvePoints((l as { d: string }).d), x = pts[0].x, bot = Math.max(...pts.map((q) => q.y));
      const own = names.map((t) => textBox(t, plan.phone)).filter((b) => x > b.x && x < b.x + b.w && b.y + b.h > bot).sort((a, b) => a.y - b.y)[0];
      if (!own) continue; seen++;
      // (the engine's text box starts above the glyphs: the old end was 3 px inside it, which a browser drew as a 2 px crossing)
      if (own.y - bot < -1.5) rows.push(`w${w}: leader at ${x.toFixed(1)} ends ${(own.y - bot).toFixed(1)} px above its name`);
    } }
  expect(seen).toBeGreaterThan(0);
  expect(rows).toEqual([]);
});

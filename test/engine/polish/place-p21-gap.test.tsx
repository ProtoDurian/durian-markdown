// pass 21, place round 3 (stepped review: "now touching its edge instead of covering it"): words clear the checker's 2 px
// rule but still touch a border or a line to the eye. A words chip keeps at least 2 px of clear gap from a holder card's
// border and from every line, at every phone width.
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import { frameOf } from "../../../src/engine/render/svg";
import { allFixtureFences } from "../parse/fixtures";
import type { Rect } from "../../../src/engine/types";
afterAll(() => beginDocument());
const PHONES = Array.from({ length: 161 }, (_, i) => 280 + i);
// the gap between rect b and rect h's outline (its border drawn up to 1.6 px either side of the edge): negative when it crosses
const rimGap = (b: Rect, h: Rect) => { const inside = b.x >= h.x && b.y >= h.y && b.x + b.w <= h.x + h.w && b.y + b.h <= h.y + h.h;
  if (inside) return Math.min(b.x - h.x, b.y - h.y, h.x + h.w - b.x - b.w, h.y + h.h - b.y - b.h) - 1.6;
  const dx = Math.max(h.x - b.x - b.w, b.x - h.x - h.w, 0), dy = Math.max(h.y - b.y - b.h, b.y - h.y - h.h, 0); return dx || dy ? Math.hypot(dx, dy) - 1.6 : -1; };

test("cards inside cards: drop-off keeps 2 px clear of a holder card's border at every phone width", () => {
  const c = compile(allFixtureFences().find((x) => x.id === "stage/15-animation-cards-inside-cards#1")!.src);
  const holders = new Set(Object.values(c.model.things).flatMap((t) => (t.parent ? [t.parent] : [])));
  const rows: string[] = []; let seen = 0;
  for (const w of PHONES) { beginDocument(); const plan = c.plan(w); const fr = frameOf(plan, 1), rects = plan.rects(1);
    for (const p of fr) { if (p.k !== "rect" || !/(^|\s)stg-chip(\s|$)/.test(p.cls ?? "") || !/(^|\s)eng-top(\s|$)/.test(p.cls ?? "")) continue; seen++;
      for (const h of holders) { const r = rects[h]; if (!r) continue; const g = rimGap(p.rect, r); if (g < 2) rows.push(`w${w} ${p.key} ${h} gap ${g.toFixed(1)}`); } } }
  expect(seen).toBeGreaterThan(100);
  expect(rows).toEqual([]);
}, 300000);

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Draw, cameraOf } from "../../../src/engine/render/svg";
import { curvePoints } from "../../../src/engine/render/route";
// streams' "storm: every second" touched the line from the hub down; pods-nodes' "service: web" started under the stage's
// left fade (a shaded edge with more of the scene beyond it). A line's words pill keeps 3 px from another line's middle (2 px clear
// of its stroke) and out of a shaded edge, at every phone width.
test("a line's words pill keeps 2 px clear of every line and out of the shaded edges on phones (storm, service: web)", () => {
  const rows: string[] = []; let pills = 0;
  for (const id of ["format/56-animation-streams-meters-and-colours#1", "format/52-animation-pods-nodes-a-service#1"]) {
    const c = compile(allFixtureFences().find((f) => f.id === id)!.src);
    for (const w of PHONES.filter((x) => x % 2 === 0)) { beginDocument(); const plan = c.plan(w);
      for (let k = 1; k < c.states.length; k++) { const cam = cameraOf(c, plan, k, w);
        const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cam} still={true} />);
        const lines = [...html.matchAll(/data-key="rel:([^"]*)"[^>]*><path d="([^"]*)"/g)].map((m) => ({ id: m[1], pts: curvePoints(m[2]) }));
        const shades = [...html.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)" fill="url\(#eng-sh-/g)].map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }));
        for (const m of html.matchAll(/data-key="pill:([^"]*)"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) { pills++;
          const b = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }, name = `${id.slice(7, 30)} w${w} k${k} ${m[1].replace(/&gt;/g, ">")}`;
          let d = Infinity; for (const { id: lid, pts: ln } of lines) if (lid !== m[1]) for (let j = 1; j < ln.length; j++) for (let u = 0; u <= 20; u++) { const x = ln[j - 1].x + (ln[j].x - ln[j - 1].x) * u / 20, y = ln[j - 1].y + (ln[j].y - ln[j - 1].y) * u / 20; d = Math.min(d, Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h))); }
          if (d < 3) rows.push(`${name} line ${d.toFixed(1)}`);
          for (const s of shades) if (b.x < s.x + s.w && s.x < b.x + b.w && b.y < s.y + s.h && s.y < b.y + b.h) rows.push(`${name} under the shaded edge`);
        } } } }
  expect(pills).toBeGreaterThan(100);
  expect(rows).toEqual([]);
}, 300000);

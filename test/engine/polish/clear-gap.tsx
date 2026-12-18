// pass 21b (test helper): a line's words pill keeps at least 2 px CLEAR of every card's drawn border (a card that holds cards, a
// card inside one, a plain card: the border is drawn up to 1.6 px either side of its edge) and of every line it does not belong
// to (3 px from the line's middle), at one width and step. Both kinds of words: a lanes stage's words chip (a stg-chip rect
// followed by its words) and the renderer's pill (data-key="pill:<line>").
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Draw, cameraOf, frameOf } from "../../../src/engine/render/svg";
import { curvePoints } from "../../../src/engine/render/route";
import type { Compiled, Plan, Prim, Rect } from "../../../src/engine/types";

type Pt = { x: number; y: number };
/** the clear gap between rect b and rect h's drawn border (up to 1.6 px either side of its edge); negative when it crosses */
export const rimGap = (b: Rect, h: Rect) => {
  const inside = b.x >= h.x && b.y >= h.y && b.x + b.w <= h.x + h.w && b.y + b.h <= h.y + h.h;
  if (inside) return Math.min(b.x - h.x, b.y - h.y, h.x + h.w - b.x - b.w, h.y + h.h - b.y - b.h) - 1.6;
  const dx = Math.max(h.x - b.x - b.w, b.x - h.x - h.w, 0), dy = Math.max(h.y - b.y - b.h, b.y - h.y - h.h, 0);
  if (dx || dy) return Math.hypot(dx, dy) - 1.6;
  // the rects overlap with b not inside h: b covers part of h's edge unless h is inside b... either way it crosses the border
  return -1;
};
/** the gap between a polyline's middle and rect b */
export const lineGap = (b: Rect, ln: Pt[]) => {
  let d = Infinity;
  for (let j = 1; j < ln.length; j++) { const a = ln[j - 1], q = ln[j], n = Math.max(1, Math.ceil(Math.hypot(q.x - a.x, q.y - a.y)));
    for (let u = 0; u <= n; u++) { const x = a.x + ((q.x - a.x) * u) / n, y = a.y + ((q.y - a.y) * u) / n; d = Math.min(d, Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h))); } }
  return d;
};

export type Pill = { name: string; box: Rect; own: Set<string> };
/** every words pill drawn at step k (lanes chips from the frame, renderer pills from the drawing) and the lines and cards */
export function drawnAt(c: Compiled, plan: Plan, k: number, w: number) {
  const fr: Prim[] = frameOf(plan, k);
  const things = c.model.things;
  const cards = fr.flatMap((p) => (p.k === "box" && p.id && things[p.id] ? [{ id: p.id, r: p.rect }] : []));
  const lines = fr.flatMap((p) => (p.k === "path" && p.key.startsWith("rel:") ? [{ id: p.key.slice(4), pts: curvePoints(p.d) }] : []));
  // a line's words: the lines that carry them (at any step)
  const byWords = new Map<string, Set<string>>();
  for (const s of c.model.steps) for (const f of s.facts) if (f.k === "rel" && f.words) { const set = byWords.get(f.words) ?? new Set(); set.add(f.rel); byWords.set(f.words, set); }
  const pills: Pill[] = [];
  fr.forEach((p, i) => {
    if (p.k !== "rect" || !/(^|\s)stg-chip(\s|$)/.test(p.cls ?? "")) return;
    const t = fr[i + 1]; if (!t || t.k !== "text") return;
    const own = byWords.get(t.lines.join(" ")) ?? byWords.get(t.lines.join("")); if (!own) return;
    pills.push({ name: `chip "${t.lines.join(" ")}"`, box: p.rect, own });
  });
  // the renderer draws a pill only for a line that does not draw its own words (a lanes stage draws its own: no render needed)
  if (!fr.some((p) => p.k === "path" && p.key.startsWith("rel:") && !/(^|\s)eng-(words-own|inside-closed)(\s|$)/.test(p.cls ?? ""))) return { pills, cards, lines };
  const cam = cameraOf(c, plan, k, w);
  const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cam} still={true} />);
  for (const m of html.matchAll(/data-key="pill:([^"]*)"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) {
    const id = m[1].replace(/&gt;/g, ">"); pills.push({ name: `pill ${id}`, box: { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }, own: new Set([id]) });
  }
  return { pills, cards, lines };
}

/** the rows where a words pill is closer than 2 px clear to a card's border or another line, at width w, step k. A card at an
 *  end of the pill's own line is tagged "own-end" (its words may have no room in a short gap); any other card is "foreign" */
export function gapHits(c: Compiled, plan: Plan, k: number, w: number): string[] {
  const { pills, cards, lines } = drawnAt(c, plan, k, w), rows: string[] = [];
  for (const p of pills) {
    const ends = new Set([...p.own].flatMap((id) => { const r = c.model.relations[id]; return r ? [r.from, r.to] : []; }));
    for (const h of cards) { const g = rimGap(p.box, h.r); if (g < 2) rows.push(`w${w} k${k} ${p.name} card ${h.id} ${ends.has(h.id) ? "own-end" : "foreign"} gap ${g.toFixed(1)}`); }
    for (const ln of lines) { if (p.own.has(ln.id)) continue; const g = lineGap(p.box, ln.pts) - 1; if (g < 2) rows.push(`w${w} k${k} ${p.name} line ${ln.id} gap ${g.toFixed(1)}`); }
  }
  return rows;
}
/** how many pills were checked at width w, step k (a test that checks nothing passes nothing) */
export const pillsAt = (c: Compiled, plan: Plan, k: number, w: number) => drawnAt(c, plan, k, w).pills.length;

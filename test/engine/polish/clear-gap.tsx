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
/** the clear gap between rect b and rect h's drawn border (up to `half` px either side of its edge: 1.6 for a card's border, 1
 *  for a lit card's ring); negative when it crosses */
export const rimGap = (b: Rect, h: Rect, half = 1.6) => {
  const inside = b.x >= h.x && b.y >= h.y && b.x + b.w <= h.x + h.w && b.y + b.h <= h.y + h.h;
  if (inside) return Math.min(b.x - h.x, b.y - h.y, h.x + h.w - b.x - b.w, h.y + h.h - b.y - b.h) - half;
  const dx = Math.max(h.x - b.x - b.w, b.x - h.x - h.w, 0), dy = Math.max(h.y - b.y - b.h, b.y - h.y - h.h, 0);
  if (dx || dy) return Math.hypot(dx, dy) - half;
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

export type Pill = { name: string; box: Rect; own: Set<string>; half: number };
/** every words pill drawn at step k (lanes chips from the frame, renderer pills from the drawing) and the lines and cards */
export function drawnAt(c: Compiled, plan: Plan, k: number, w: number) {
  const fr: Prim[] = frameOf(plan, k);
  const things = c.model.things;
  const cards: { id: string; r: Rect; half?: number }[] = fr.flatMap((p) => (p.k === "box" && p.id && things[p.id] ? [{ id: p.id, r: p.rect }] : []));
  const lines = fr.flatMap((p) => (p.k === "path" && p.key.startsWith("rel:") ? [{ id: p.key.slice(4), pts: curvePoints(p.d) }] : []));
  // a line's words: the lines that carry them (at any step)
  const byWords = new Map<string, Set<string>>();
  for (const s of c.model.steps) for (const f of s.facts) if (f.k === "rel" && f.words) { const set = byWords.get(f.words) ?? new Set(); set.add(f.rel); byWords.set(f.words, set); }
  const pills: Pill[] = [];
  fr.forEach((p, i) => {
    if (p.k !== "rect" || !/(^|\s)stg-chip(\s|$)/.test(p.cls ?? "")) return;
    const t = fr[i + 1]; if (!t || t.k !== "text") return;
    const own = byWords.get(t.lines.join(" ")) ?? byWords.get(t.lines.join("")); if (!own) return;
    pills.push({ name: `chip "${t.lines.join(" ")}"`, box: p.rect, own, half: PILL_HALF });
  });
  // the renderer draws a pill only for a line that does not draw its own words (a lanes stage draws its own: no render needed)
  if (!fr.some((p) => p.k === "path" && p.key.startsWith("rel:") && !/(^|\s)eng-(words-own|inside-closed)(\s|$)/.test(p.cls ?? ""))) return { pills, cards, lines };
  const cam = cameraOf(c, plan, k, w);
  const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cam} still={true} />);
  // pass 21b r3: a lit card's ring is drawn 4 px outside it (a 2 px stroke): an outline too (the parcel's "load" by the lit van)
  for (const m of html.matchAll(/<g[^>]*data-key="t:([^"]*)"[^>]*>(?:(?!<\/g>).)*?<rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"[^>]*class="eng-ring/g))
    cards.push({ id: `${m[1]} ring`, r: { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }, half: 1 });
  for (const m of html.matchAll(/data-key="pill:([^"]*)"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) {
    const id = m[1].replace(/&gt;/g, ">"); pills.push({ name: `pill ${id}`, box: { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }, own: new Set([id]), half: 0.5 }); // the renderer's pill: a 1 px stroke
  }
  return { pills, cards, lines };
}

/** pass 21b r5: the pill's own outline is painted too, up to 1.6 px outside its rect for a lanes chip (a lit chip's 3.2 px stroke),
 *  0.5 px for the renderer's pill (1 px): the clear gap is between the two painted outlines (cards inside cards' "next" was 4 px from
 *  the nested check in card: 0.8 px of clear ink) */
export const PILL_HALF = 1.6;
/** the rows where a words pill is closer than 2 px clear to a card's border or another line, at width w, step k. A card at an
 *  end of the pill's own line is tagged "own-end" (its words may have no room in a short gap); any other card is "foreign" */
export function gapHits(c: Compiled, plan: Plan, k: number, w: number): string[] {
  const { pills, cards, lines } = drawnAt(c, plan, k, w), rows: string[] = [];
  for (const p of pills) {
    const ends = new Set([...p.own].flatMap((id) => { const r = c.model.relations[id]; return r ? [r.from, r.to] : []; }));
    for (const h of cards) { const g = rimGap(p.box, h.r, h.half) - p.half; if (g < 2) rows.push(`w${w} k${k} ${p.name} card ${h.id} ${ends.has(h.id.split(" ")[0]) ? "own-end" : "foreign"} gap ${g.toFixed(1)}`); }
    for (const ln of lines) { if (p.own.has(ln.id)) continue; const g = lineGap(p.box, ln.pts) - 1; if (g < 2) rows.push(`w${w} k${k} ${p.name} line ${ln.id} gap ${g.toFixed(1)}`); }
  }
  return rows;
}
/** how many pills were checked at width w, step k (a test that checks nothing passes nothing) */
export const pillsAt = (c: Compiled, plan: Plan, k: number, w: number) => drawnAt(c, plan, k, w).pills.length;

/** pass 21b r4: a lanes words chip reads as its own line's label: the line nearest it carries its words and is within `near` px (16: drop-off inside its van, the van's border between),
 *  and chips with the same words at a step sit by different lines (cards inside cards' two "next"s both sat by shelve -> lend,
 *  the check in -> shelve one 27 px from its line). A numbered mark (the words in the key under the picture) counts by its key words. */
export function besideHits(c: Compiled, plan: Plan, k: number, w: number, near = 16): string[] {
  const fr: Prim[] = frameOf(plan, k), rows: string[] = [];
  const lines = fr.flatMap((p) => (p.k === "path" && p.key.startsWith("rel:") ? [{ id: p.key.slice(4), pts: curvePoints(p.d) }] : []));
  const byWords = new Map<string, Set<string>>();
  for (const s of c.model.steps) for (const f of s.facts) if (f.k === "rel" && f.words) { const set = byWords.get(f.words) ?? new Set(); set.add(f.rel); byWords.set(f.words, set); }
  const key = new Map((plan.key?.(k) ?? []).map((e) => [String(e.n), e.s]));
  const taken = new Map<string, string>();
  fr.forEach((p, i) => {
    if (p.k !== "rect" || !/(^|\s)stg-chip(\s|$)/.test(p.cls ?? "")) return;
    const t = fr[i + 1]; if (!t || t.k !== "text") return;
    const mark = /(^|\s)stg-keymark(\s|$)/.test(p.cls ?? ""), words = mark ? key.get(t.lines.join(" ")) : t.lines.join(" ");
    const own = words ? byWords.get(words) : undefined; if (!own) return;
    const ds = lines.map((l) => ({ id: l.id, d: lineGap(p.rect, l.pts) })).sort((a, b) => a.d - b.d);
    const name = `w${w} k${k} ${mark ? `mark ${t.lines.join(" ")} ` : ""}"${words}"`;
    if (!ds.length) return;
    if (!own.has(ds[0].id)) rows.push(`${name} nearest ${ds[0].id} ${ds[0].d.toFixed(1)}, own ${Math.min(...ds.filter((x) => own.has(x.id)).map((x) => x.d)).toFixed(1)}`);
    else if (ds[0].d > (mark ? 24 : near)) rows.push(`${name} own ${ds[0].id} ${ds[0].d.toFixed(1)} px off`); // a number may stand just past the cards by a short line
    else if (taken.has(`${words}|${ds[0].id}`)) rows.push(`${name} by ${ds[0].id}, as another "${words}"`);
    else taken.set(`${words}|${ds[0].id}`, name);
  });
  return rows;
}

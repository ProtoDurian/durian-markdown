// Arrows of a picture that asks for "phone: columns" (SPEC.md 6.16). Its boxes stand close, so three things are said by the arrow's own place:
//  1. an arrow between a column and a band under or over the columns starts (or ends) at the box it names, also when that box stands in a group:
//     straight when nothing is between, else out of the box's side and along the gap between the columns;
//  2. two arrows between the same two boxes stay apart, at both ends;
//  3. an arrow's words stand at the middle of their own arrow: beside it, or on it where the gap has no room beside.
// An arrow has one way for the whole story, so nothing moves from step to step.
import type { Item } from "../../../core/stage-core";
import { measure } from "../../../core/stage-core";
import type { Model, Rect } from "../../types";
import { rectGap } from "./chips";
import { idOfBox, isWire, shownAt } from "./items";
import { wirePts, type Pt } from "./wire-pts";

type Path = Extract<Item, { k: "path" }>; type Box = Extract<Item, { k: "box" }>;
const EDGE = 12, LEG = 12, APART = 8, HEAD = 28; // HEAD: an arrowhead's straight run and the corner before it; from a box's corner; between two arrows in a gap; half of what is between two arrows at a box
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const isChip = (it: Item): it is Box => it.k === "box" && /(^|\s)stg-chip(\s|$)/.test(it.cls ?? "") && it.bar?.["edge-label"] !== undefined;
const mid = (r: Rect): Pt => [r.x + r.w / 2, r.y + r.h / 2];
const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));

type Boxes = Map<string, Rect & { it: Box }>;
function boxesOf(items: Item[], model: Model): Boxes {
  const out: Boxes = new Map();
  for (const it of items) if (it.k === "box" && it.id && !/(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "")) { const id = idOfBox(it.id)!; if (model.things[id] && !out.has(id)) out.set(id, { x: it.x, y: it.y, w: it.w, h: it.h, it }); }
  return out;
}
const chainOf = (model: Model, id: string) => { const out = [id]; for (let p = model.things[id]?.parent, i = 0; p && i < 8; p = model.things[p]?.parent, i++) out.push(p); return out; };
const stepsOf = (it: Item, last: number) => { const s: number[] = []; for (let k = 1; k <= last; k++) if (shownAt(it, k)) s.push(k); return s; };
const share = (a: number[], b: number[]) => a.some((k) => b.includes(k));

/** the arrows' own ways (1 and 2) */
export function ownWays(items: Item[], model: Model, last: number, width: number): Item[] {
  const boxes = boxesOf(items, model), isBand = (id: string) => / (under|above) .*\.\./.test(model.regions.find((r) => r.id === model.things[id]?.region)?.title ?? "");
  // one way for each arrow of the story: `a>b`, and a second one drawn in the same step apart from it
  type Way = { key: string; from: string; to: string; at: number[]; steps: number[] }; const ways = new Map<string, Way>();
  items.forEach((it, i) => { if (it.k !== "path" || !isWire(it) || !it.ends || !boxes.has(it.ends[0]) || !boxes.has(it.ends[1])) return; const [from, to] = it.ends, steps = stepsOf(it, last); if (!steps.length) return;
    for (let n = 0; ; n++) { const key = `${from}>${to}#${n}`, w = ways.get(key); if (w && share(w.steps, steps)) continue; if (w) { w.at.push(i); w.steps.push(...steps); } else ways.set(key, { key, from, to, at: [i], steps }); break; } });
  if (!ways.size) return items;
  const out = items.slice(), all = [...ways.values()], top = (id: string) => chainOf(model, id).at(-1)!, box = (id: string) => boxes.get(id)!;
  const wordsOf = (w: Way) => Math.max(0, ...items.flatMap((it) => (isChip(it) && it.ends?.[0] === w.from && it.ends[1] === w.to ? [it.w + 8] : [])));
  const lay = (w: Way, pts: Pt[], curve: string) => { for (const i of w.at) out[i] = { ...(out[i] as Path), pts: pts.map((p): Pt => [...p]), curve } as Item; };
  /** a box that stands on this stretch in one of these steps (not the arrow's own boxes, nor what holds them) */
  const onWay = (r: Rect, steps: number[], own: string[]) => [...boxes].some(([id, b]) => !own.includes(id) && meets(r, b) && steps.some((k) => shownAt(b.it, k)));

  /** the stage's own way does: from box to box, behind no other */
  const on = ([x, y]: Pt, id: string) => { const b = box(id); return x >= b.x - 1 && x <= b.x + b.w + 1 && y >= b.y - 1 && y <= b.y + b.h + 1; }, joins = (w: Way) => w.at.every((i) => { const pts = wirePts(out[i] as Path); return on(pts[0], w.from) && on(pts.at(-1)!, w.to); });
  const well = (w: Way) => w.at.every((i) => { const pts = wirePts(out[i] as Path), [p, q] = (out[i] as Path).pts, c = box(w.from); if (Math.min(Math.abs(p[1] - c.y), Math.abs(p[1] - c.y - c.h)) < 1 && Math.abs(q[1] - p[1]) < EDGE && Math.abs(q[0] - p[0]) > EDGE) return false; /* it runs along the edge it starts at */ if (!on(pts[0], w.from) || !on(pts.at(-1)!, w.to) || pts.some(([x]) => x < 3 || x > width - 3)) return false; const own = [...chainOf(model, w.from), ...chainOf(model, w.to)];
    return pts.slice(1).every((b, j) => !onWay({ x: Math.min(pts[j][0], b[0]) - 0.5, y: Math.min(pts[j][1], b[1]) - 0.5, w: Math.abs(b[0] - pts[j][0]) + 1, h: Math.abs(b[1] - pts[j][1]) + 1 }, w.steps, own)); });

  // 1. between a column and a band
  const legs: { x: number; y0: number; y1: number; steps: number[] }[] = [], taken = (x: number, ya: number, yb: number, steps: number[], gap = LEG - 2) => legs.some((l) => Math.abs(l.x - x) < gap && Math.min(ya, yb) < l.y1 && Math.max(ya, yb) > l.y0 && share(l.steps, steps));
  const leg = (x: number, ya: number, yb: number, steps: number[]) => legs.push({ x, y0: Math.min(ya, yb), y1: Math.max(ya, yb), steps });
  const toBand = all.flatMap((w) => { const [a, b] = [top(w.from), top(w.to)], ba = isBand(a), bb = isBand(b); if (ba === bb) return []; const inner = ba ? w.to : w.from, outer = ba ? w.from : w.to; return [{ w, inner, outer, down: box(outer).y > box(inner).y }]; });
  // the lowest box takes the leg nearest to its column, so no arrow crosses another
  // (of two at one box: first the one that leaves it; a head needs the longer run, so it takes the outer leg)
  toBand.sort((p, q) => (p.down ? box(q.inner).y - box(p.inner).y : box(p.inner).y - box(q.inner).y) || Number(p.w.to === p.inner) - Number(q.w.to === q.inner));
  const far: { side: number; group: string; d: number; steps: number[] }[] = [];
  const late: typeof toBand = []; // (1 again, below: after the others, which have fewer ways)
  const pairKey = (p: (typeof toBand)[number]) => `${p.inner}|${p.outer}`;
  for (const p of toBand) {
    const c = box(p.inner), o = box(p.outer), g = box(top(p.inner)), own = [...chainOf(model, p.inner), ...chainOf(model, p.outer)], mates = toBand.filter((q) => pairKey(q) === pairKey(p) && (q === p || share(q.w.steps, p.w.steps))), n = mates.indexOf(p);
    if (mates.length === 1 && well(p.w)) continue;
    const y0 = p.down ? c.y + c.h : c.y, y1 = p.down ? o.y : o.y + o.h, turn = (pts: Pt[]) => (p.w.from === p.inner ? pts : pts.slice().reverse());
    // several stand so that the first has room for its words left of it, and the last right of it; at the edge of the picture both move in by what the last one's words need
    const lo = Math.max(c.x, o.x) + EDGE, hi = Math.min(c.x + c.w, o.x + o.w) - EDGE, x = mates.length < 2 ? clamp(mid(c)[0], lo, hi) : (() => { const a = clamp(c.x + c.w / (mates.length + 1), Math.max(lo, 14 + wordsOf(mates[0].w)), hi), z = clamp(c.x + (c.w * mates.length) / (mates.length + 1), lo, Math.min(hi, width - 14 - wordsOf(mates.at(-1)!.w))), wide = Math.max(z, Math.min(hi, a + 18)), edge = width - wordsOf(mates.at(-1)!.w), pull = wide > edge && edge - 18 >= Math.max(lo, wordsOf(mates[0].w)), far = pull ? edge : wide, near = Math.min(a, Math.max(lo, far - 18)); return near + ((far - near) * n) / (mates.length - 1); })(), stretch: Rect = { x: x - 4, y: Math.min(y0, y1), w: 8, h: Math.abs(y1 - y0) };
    if (hi >= lo && !onWay(stretch, p.w.steps, own)) { lay(p.w, turn([[x, y0], [x, y1]]), "v"); continue; } // (a straight run needs the two to overlap)
    const tops = [...new Set([...boxes.keys()].map(top))].filter((id) => !isBand(id)), left = tops.some((id) => box(id).x + box(id).w < g.x), right = tops.some((id) => box(id).x > g.x + g.w), order = [left ? -1 : 0, right ? 1 : 0].filter(Boolean);
    const y = clamp(mid(c)[1] + (mates.length > 1 ? (mates.length - 1 - 2 * n) * APART * (p.down ? 1 : -1) : 0), c.y + EDGE / 2, c.y + c.h - EDGE / 2);
    let placed = false;
    for (const side of order) for (const free of [false, true]) for (let slot = 0; slot < 4 && !placed; slot++) {
      const past = free ? 0 : Math.max(0, ...far.filter((q) => q.side === side && q.group === top(p.inner) && share(q.steps, p.w.steps)).map((q) => q.d + LEG)), near = Math.max(past, p.w.to === p.inner ? Math.max(LEG, HEAD - (side < 0 ? c.x - g.x : g.x + g.w - c.x - c.w)) : LEG), gx = side < 0 ? g.x - near - LEG * slot : g.x + g.w + near + LEG * slot; if (taken(gx, y, y1, p.w.steps) || gx < o.x + EDGE || gx > o.x + o.w - EDGE) continue;
      if (onWay({ x: gx - 3, y: Math.min(y, y1), w: 6, h: Math.abs(y1 - y) }, p.w.steps, own)) continue;
      leg(gx, y, y1, p.w.steps); far.push({ side, group: top(p.inner), d: Math.abs(gx - (side < 0 ? g.x : g.x + g.w)), steps: p.w.steps }); lay(p.w, turn([[side < 0 ? c.x : c.x + c.w, y], [gx, y], [gx, y1]]), "round"); placed = true; break;
    }
    if (!placed && !well(p.w)) late.push(p);
  }

  // two boxes of one column: straight when nothing is between, else out of their sides and along the gap; a pair of them stays apart
  const inside: Way[] = all.filter((w) => { const a = box(w.from), b = box(w.to); return isBand(top(w.from)) === isBand(top(w.to)) && a.x < b.x + b.w - 2 * EDGE && b.x < a.x + a.w - 2 * EDGE && (a.y >= b.y + b.h || b.y >= a.y + a.h); });
  for (const w of inside) {
    const a = box(w.from), b = box(w.to), own = [...chainOf(model, w.from), ...chainOf(model, w.to)], low = a.y > b.y, mates = inside.filter((q) => ((q.from === w.from && q.to === w.to) || (q.from === w.to && q.to === w.from)) && (q === w || share(q.steps, w.steps))), n = mates.indexOf(w); if (mates.length === 1 && well(w)) continue;
    const lo = Math.max(a.x, b.x) + EDGE, hi = Math.min(a.x + a.w, b.x + b.w) - EDGE, x = clamp((lo + hi) / 2 + (2 * n - (mates.length - 1)) * 14, lo, hi), y0 = low ? a.y : a.y + a.h, y1 = low ? b.y + b.h : b.y;
    if (Math.abs(y1 - y0) >= 16 && !onWay({ x: x - 4, y: Math.min(y0, y1), w: 8, h: Math.abs(y1 - y0) }, w.steps, own)) { lay(w, [[x, y0], [x, y1]], "v"); continue; }
    const ga = box(top(w.from)), gb = box(top(w.to)), y = (r: Rect, up: boolean) => clamp(mid(r)[1] + (mates.length > 1 ? (1 - 2 * n) * APART * (up ? 1 : -1) : 0), r.y + EDGE / 2, r.y + r.h - EDGE / 2), wa = y(a, !low), wb = y(b, low);
    const both = [Math.max(ga.x + ga.w, gb.x + gb.w), Math.min(ga.x, gb.x)].map((e, i) => ({ dir: i ? -1 : 1, e, room: i ? e : width - e })), sides = both.filter((s) => s.room > LEG + 4).sort((p, q) => q.room - p.room);
    let set = false; for (const s of sides) for (let slot = 0; slot < 5 && !set; slot++) { const near = Math.max(LEG, HEAD - Math.abs(s.e - (s.dir > 0 ? box(w.to).x + box(w.to).w : box(w.to).x))), gx = s.e + s.dir * (near + LEG * slot); if (taken(gx, wa, wb, w.steps) || gx < 5 || gx > width - 5 || onWay({ x: gx - 3, y: Math.min(wa, wb), w: 6, h: Math.abs(wa - wb) }, w.steps, own)) continue;
      const out1 = (r: Rect): number => (s.dir > 0 ? r.x + r.w : r.x); leg(gx, wa, wb, w.steps); lay(w, [[out1(a), wa], [gx, wa], [gx, wb], [out1(b), wb]], "round"); set = true; }
    // no such place left: the narrow strip beside the column, between it and the edge of the picture
    for (const s of both) { const gx = s.e + (s.dir * Math.min(s.room, 2 * LEG)) / 2; if (set || s.room < LEG - 2 || onWay({ x: gx - 1, y: Math.min(wa, wb), w: 2, h: Math.abs(wa - wb) }, w.steps, own) || legs.some((l) => Math.abs(l.x - gx) < 5 && Math.min(wa, wb) < l.y1 && Math.max(wa, wb) > l.y0 && share(l.steps, w.steps))) continue;
      const side = (r: Rect): number => (s.dir > 0 ? r.x + r.w : r.x); leg(gx, wa, wb, w.steps); lay(w, [[side(a), wa], [gx, wa], [gx, wb], [side(b), wb]], "round"); set = true; }
  }

  // 2. two arrows between the same two boxes of two columns
  const done = new Set<Way>();
  for (const w of all) {
    if (done.has(w) || isBand(top(w.from)) || isBand(top(w.to))) continue;
    const v = all.find((q) => q !== w && !done.has(q) && ((q.from === w.from && q.to === w.to) || (q.from === w.to && q.to === w.from)) && share(q.steps, w.steps)); if (!v) continue;
    const [l, r] = box(w.from).x < box(w.to).x ? [w.from, w.to] : [w.to, w.from], L = box(l), R = box(r), x0 = L.x + L.w, x1 = R.x; if (x1 - x0 < 2 * LEG) continue; // (not side by side)
    done.add(w).add(v); const own = [...chainOf(model, l), ...chainOf(model, r)];
    if (onWay({ x: x0 + 1, y: Math.min(mid(L)[1], mid(R)[1]) - APART, w: x1 - x0 - 2, h: Math.abs(mid(L)[1] - mid(R)[1]) + 2 * APART }, [...w.steps, ...v.steps], own)) continue; // a column between them: the stage's own way round it
    const lo = Math.max(L.y, R.y) + EDGE / 2, hi = Math.min(L.y + L.h, R.y + R.h) - EDGE / 2, put = (q: Way, pts: Pt[], curve: string) => lay(q, q.from === l ? pts : pts.slice().reverse(), curve);
    if (hi - lo >= 2 * APART) { const y = clamp((mid(L)[1] + mid(R)[1]) / 2, lo + APART, hi - APART); put(w, [[x0, y - APART], [x1, y - APART]], "h"); put(v, [[x0, y + APART], [x1, y + APART]], "h"); continue; }
    // the upper one turns later on the way down (sooner on the way up), so they do not cross
    const falls = mid(R)[1] > mid(L)[1], m = (x0 + x1) / 2, d = Math.min(APART, (x1 - x0) / 6), way = (up: number): Pt[] => { const ya = mid(L)[1] + up * APART, yb = mid(R)[1] + up * APART, x = m - up * (falls ? d : -d); return [[x0, ya], [x, ya], [x, yb], [x1, yb]]; };
    const first = w.to === (falls ? l : r) || w.to === v.to ? w : v; // (each head has the longer straight run)
    put(first, way(-1), "round"); put(first === w ? v : w, way(1), "round");
  }
  // two arrows of one step that meet at one side of a box, from different boxes: the one from higher up takes the higher end
  for (const w of all) { if (done.has(w) || isBand(top(w.from)) || isBand(top(w.to)) || top(w.from) === top(w.to)) continue;
    const at = w.at[0], it = out[at] as Path; if (it.pts.length !== 2 || it.curve === "v") continue; /* (one that goes down has no side to move along) */ const pts = it.pts.map((p): Pt => [...p]); let moved = false;
    for (const e of [0, 1]) { const id = e ? w.to : w.from, far = mid(box(e ? w.from : w.to))[1], c = box(id), p = pts[e];
      const near = all.filter((q) => q !== w && share(q.steps, w.steps)).flatMap((q) => { const o = out[q.at[0]] as Path; return ([[q.from, o.pts[0], q.to], [q.to, o.pts.at(-1)!, q.from]] as [string, Pt, string][]).filter(([b, z]) => b === id && Math.abs(z[0] - p[0]) < 2 && Math.abs(z[1] - p[1]) < 2 * APART - 2).map(([, z, b]) => ({ y: z[1], far: mid(box(b))[1] })); }); if (!near.length) continue;
      const up = far < near[0].far, y = up ? Math.min(...near.map((q) => q.y)) - 2 * APART : Math.max(...near.map((q) => q.y)) + 2 * APART, to = clamp(y, c.y + 6, c.y + c.h - 6); if (near.some((q) => Math.abs(q.y - to) < APART)) continue; p[1] = to; moved = true; }
    if (moved) lay(w, pts, it.curve ?? "h"); }

  // 1 again. what has no such way, or hangs on a group instead of its box (a band under the group's own column; a box behind another one of the band): along the gap, else along
  // the edge of the picture, and into the side of the other box; where that does not lead there, across between the boxes to the other side of it
  const lost = all.filter((w) => late.some((p) => p.w === w) || !joins(w)), tops = [...new Set([...boxes.keys()].map(top))].map(box);
  /** a way with its upright stretches and its level ones */
  const line = (pts: Pt[]) => { const up: { x: number; y0: number; y1: number }[] = [], flat: { y: number; x0: number; x1: number }[] = []; pts.slice(1).forEach(([x, y], j) => { const [u, v] = pts[j]; if (Math.abs(y - v) > Math.abs(x - u)) up.push({ x: (x + u) / 2, y0: Math.min(y, v), y1: Math.max(y, v) }); else flat.push({ y, x0: Math.min(x, u), x1: Math.max(x, u) }); }); return { pts, up, flat }; };
  type Line = ReturnType<typeof line>; const long = (pts: Pt[]) => pts.slice(1).reduce((s, q, j) => s + Math.abs(q[0] - pts[j][0]) + Math.abs(q[1] - pts[j][1]), 0);
  /** how far two ways run along one line, nearer than `gap`; and how often they cross */
  const along = (a: Line, b: Line, gap: number) => { let s = 0; for (const m of a.up) for (const l of b.up) if (Math.abs(l.x - m.x) < gap) s += Math.max(0, Math.min(l.y1, m.y1) - Math.max(l.y0, m.y0)); return s; };
  const over = (a: Line, b: Line) => a.up.reduce((s, l) => s + b.flat.filter((f) => f.x0 < l.x && f.x1 > l.x && f.y > l.y0 - 1 && f.y < l.y1 + 1).length, 0);
  /** every arrow's way, also of one that keeps the stage's own: it is in the way of the others too */
  const laid = new Map(all.filter((w) => !lost.includes(w)).map((w) => [w, line(wirePts(out[w.at[0]] as Path))])), many = Array.from({ length: last + 1 }, (_, k) => all.filter((w) => w.steps.includes(k)).length), few = (steps: number[]) => Math.min(...steps.map((k) => many[k]));
  /** what it costs that two arrows share a line: most where a step shows only the two, or they join the same two boxes; least in a full step */
  const cost = (v: Way, w: Way) => (v === w || !share(v.steps, w.steps) ? 0 : [v.from, v.to].sort().join() === [w.from, w.to].sort().join() ? 100 : 10 ** Math.max(0, 4 - few(v.steps.filter((k) => w.steps.includes(k)))));
  // the blocks above do not see every way that stays: here one of those that runs close beside another (under 8 px apart, for more than 20) is placed again too; its own way stays a choice
  // (two of the stage's curves do not count: they bend apart)
  const bent = (w: Way) => (out[w.at[0]] as Path).curve === "round", shares = (w: Way) => [...laid].some(([v, q]) => cost(w, v) && (bent(v) || bent(w)) && along(laid.get(w)!, q, 8) > 20);
  const rest = [...late, ...all.flatMap((w) => { const p = toBand.find((q) => q.w === w); if (late.some((q) => q.w === w) || (!lost.includes(w) && !((p || inside.includes(w)) && shares(w)))) return []; return [!lost.includes(w) && p ? p : { w, inner: w.from, outer: w.to, down: box(w.to).y > box(w.from).y }]; })];
  const clear = (w: Way, pts: Pt[]) => pts.every(([x, y], j) => x >= 5 && x <= width - 5 && (!j || !onWay({ x: Math.min(pts[j - 1][0], x) - 1, y: Math.min(pts[j - 1][1], y) - 1, w: Math.abs(pts[j - 1][0] - x) + 2, h: Math.abs(pts[j - 1][1] - y) + 2 }, w.steps, [...chainOf(model, w.from), ...chainOf(model, w.to)])));
  const routes = rest.slice().sort((p, q) => Number(lost.includes(q.w)) - Number(lost.includes(p.w)) || few(p.w.steps) - few(q.w.steps)).map((p) => {
    const c = box(p.inner), o = box(p.outer), g = box(top(p.inner)), h = box(top(p.outer)), mates = rest.filter((q) => [q.inner, q.outer].sort().join() === [p.inner, p.outer].sort().join() && (q === p || share(q.w.steps, p.w.steps)));
    const turn = (pts: Pt[]) => (p.w.from === p.inner ? pts : pts.slice().reverse()), y = clamp(mid(c)[1] + (mates.length - 1 - 2 * mates.indexOf(p)) * APART * (p.down ? 1 : -1), c.y + EDGE / 2, c.y + c.h - EDGE / 2), yo = mid(o)[1];
    /** the places beside a column: with a head's straight run, and the middle of a narrow strip */
    const by = (b: Rect) => [-1, 1].flatMap((side) => { const e = side < 0 ? b.x : b.x + b.w, next = tops.flatMap((q) => (side < 0 ? (q.x + q.w <= e ? [e - q.x - q.w] : []) : q.x >= e ? [q.x - e] : [])), gap = next.length > 0, room = Math.min(side < 0 ? e : width - e, ...next); return [...(gap ? [0, 1, 2, 3].map((slot) => HEAD + LEG * slot) : []), Math.min(room, 2 * LEG) / 2].map((d) => ({ x: e + side * d, gap, tight: gap && d < HEAD && room > HEAD + LEG })); });
    const into = (x: number): Pt[] => (x > o.x + EDGE && x < o.x + o.w - EDGE ? [[x, p.down ? o.y : o.y + o.h]] : [[x, yo], [x < mid(o)[0] ? o.x : o.x + o.w, yo]]), out1 = (x: number): Pt[] => [[x < c.x ? c.x : c.x + c.w, y], [x, y]];
    const first = by(g).sort((q, r) => Number(r.gap) - Number(q.gap));
    const one = (tight: boolean) => first.filter((q) => q.tight === tight).map(({ x }) => [...out1(x), ...into(x)]), two = [...new Set(tops.map((q) => (p.down ? q.y + q.h : q.y)))].flatMap((e) => [6, 12, 18, 24].flatMap((d) => { const ym = e + (p.down ? d : -d); return first.flatMap(({ x }) => by(h).map((q): Pt[] => [...out1(x), [x, ym], [q.x, ym], ...into(q.x)])); })).sort((q, r) => long(q) - long(r));
    const own = lost.includes(p.w) ? [] : [{ ...laid.get(p.w)!, kind: -1 }], ways = [one(false), one(true), two].flatMap((l, kind) => l.filter((pts) => clear(p.w, pts)).map((pts) => ({ ...line(pts), kind })));
    return { w: p.w, turn, ways: [...own, ...ways], others: all.flatMap((v) => { const c = cost(p.w, v); return c ? [{ v, c }] : []; }) };
  });
  // each takes the way that shares least with the others, and again when all have one
  for (let round = 0; round < 3; round++) for (const { w, ways, others } of routes) {
    const near = others.flatMap(({ v, c }) => { const q = laid.get(v); return q ? [{ q, c }] : []; }), toll = (f: (q: Line) => number) => near.reduce((s, { q, c }) => s + c * f(q), 0);
    const ranked = ways.map((q) => ({ q, over: toll((l) => along(q, l, 5)), kind: q.kind < 0 ? q.kind : q.kind + (toll((l) => along(q, l, LEG - 2)) ? 0.5 : 0) })).sort((q, r) => q.over - r.over || q.kind - r.kind), equal = ranked.filter((q) => q.over === ranked[0].over && q.kind === ranked[0].kind).map(({ q }) => ({ q, long: long(q.pts) })), least = Math.min(...equal.map((q) => q.long));
    // (fewest crossings, but no long way round for that)
    const best = equal.filter((q) => q.long <= Math.max(1.3 * least, least + 100)).map(({ q }) => ({ q, cross: toll((l) => over(q, l) + over(l, q)) })).sort((q, r) => q.cross - r.cross)[0]; if (best) laid.set(w, best.q); }
  const moved = routes.filter(({ w, turn, ways }) => { const q = ways.find((l) => l === laid.get(w)); if (!q || q.kind < 0) return false; lay(w, turn(q.pts), "round"); return true; }).map((q) => q.w);
  // several at one side of a box: each has its own height, in the order of their legs, so they do not cross; one that keeps its way keeps its height too
  const atOne = (w: Way, id: string, p: Pt) => all.some((q) => q !== w && share(q.steps, w.steps) && (out[q.at[0]] as Path).pts.some((z, j, a) => (j ? j === a.length - 1 && q.to === id : q.from === id) && Math.abs(z[0] - p[0]) < 2 && Math.abs(z[1] - p[1]) < 4));
  const sides = all.flatMap((w) => [0, 1].flatMap((e) => { const id = e ? w.to : w.from, b = box(id), pts = (out[w.at[0]] as Path).pts, [p, q] = e ? [pts.at(-1)!, pts.at(-2)!] : pts, far = (e ? pts[0] : pts.at(-1)!)[1], left = Math.abs(p[0] - b.x) < 1.5, d = Math.abs(q[0] - p[0]); if ((!left && Math.abs(p[0] - b.x - b.w) > 1.5) || d < 1) return [];
    return [{ w, e, b, at: `${id}|${left}`, y: p[1], free: pts.length > 2 && (moved.includes(w) || (bent(w) && atOne(w, id, p))), rank: far < p[1] ? d - 1e4 : 1e4 - d }]; }));
  for (const s of sides) { if (!s.free) continue;
    const same = sides.filter((q) => q.at === s.at && (q === s || share(q.w.steps, s.w.steps))).sort((p, q) => p.rank - q.rank), i = same.indexOf(s); if (same.length < 2) continue;
    const i0 = same.reduce((l, q, j) => (j < i && !q.free ? j : l), -1), i1 = same.findIndex((q, j) => j > i && !q.free), lo = i0 < 0 ? s.b.y : same[i0].y, hi = i1 < 0 ? s.b.y + s.b.h : same[i1].y, y = lo + ((hi - lo) * (i - i0)) / ((i1 < 0 ? same.length : i1) - i0);
    const pts = (out[s.w.at[0]] as Path).pts.map((p): Pt => [...p]); for (const j of s.e ? [-1, -2] : [0, 1]) pts.at(j)![1] = y; if (clear(s.w, pts)) lay(s.w, pts, "round"); }

  // last: two of the stage's curves through one gap, between four boxes, that look like one for a part of their way (under 2.5 px apart, for more than 30): each gets an upright stretch of its own there,
  // the heads with their straight run. Nothing else moves for it, and it is not done where a third arrow runs beside it
  const drawn = (w: Way) => wirePts(out[w.at[0]] as Path), curve = (w: Way) => !lost.includes(w) && w.at.every((i) => { const it = out[i] as Path; return it.curve !== "v" && it.curve !== "round" && it.pts.length === 2; });
  const off = ([x, y]: Pt, [a, b]: Pt, [c, d]: Pt) => { const t = clamp(((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1), 0, 1); return Math.hypot(x - a - t * (c - a), y - b - t * (d - b)); };
  const near = (a: Pt[], b: Pt[], gap: number) => a.slice(1).reduce((s, [x, y], j) => { const [u, v] = a[j], l = Math.hypot(x - u, y - v), n = Math.ceil(l / 3); return s + Array.from({ length: n }, (_, i): Pt => [u + ((x - u) * (i + 0.5)) / n, v + ((y - v) * (i + 0.5)) / n]).filter((p) => b.some((q, m) => m > 0 && off(p, b[m - 1], q) < gap)).length * (l / n); }, 0);
  all.forEach((w, i) => { for (const v of all.slice(i + 1)) { if (!share(w.steps, v.steps) || !curve(w) || !curve(v) || new Set([w.from, w.to, v.from, v.to]).size < 4 || near(drawn(w), drawn(v), 2.5) <= 30) continue;
    const two = [w, v].map((q) => { const { pts } = out[q.at[0]] as Path, back = pts[0][0] > pts[1][0]; return { q, back, ends: back ? [pts[1], pts[0]] : pts }; }), x0 = Math.max(...two.map((q) => q.ends[0][0])), x1 = Math.min(...two.map((q) => q.ends[1][0])), d = Math.min(APART, (x1 - x0) / 6); if (x1 - x0 < 2 * LEG) continue;
    const room = (back: boolean) => (two.some((q) => q.back === back) ? HEAD - EDGE / 2 : EDGE / 2), m = clamp((x0 + x1) / 2, x0 + room(true) + d, x1 - room(false) - d), alone = (pts: Pt[], q: Way) => all.every((o) => o === w || o === v || !share(o.steps, q.steps) || near(pts, drawn(o), 14) <= 40);
    const [best] = [d, -d].map((e) => two.map(({ ends: [p, q] }, j): Pt[] => { const x = j ? m - e : m + e; return [p, [x, p[1]], [x, q[1]], q]; })).filter((l) => l.every((pts, j) => clear(two[j].q, pts) && alone(pts, two[j].q))).map((l) => ({ l, cross: over(line(l[0]), line(l[1])) + over(line(l[1]), line(l[0])) })).sort((p, q) => p.cross - q.cross);
    if (best) two.forEach(({ q, back }, j) => lay(q, back ? best.l[j].slice().reverse() : best.l[j], "round")); } });
  return out;
}

/** no arrow leaves the picture: a head that was given a longer straight run may have pushed its line over the edge */
export const inPicture = (items: Item[], width: number): Item[] => items.map((it) => (it.k === "path" && isWire(it) && it.ends && it.pts.some(([x]) => x < 5 || x > width - 5) ? { ...it, pts: it.pts.map(([x, y]): Pt => [clamp(x, 5, width - 5), y]) } : it));

/** 3. words at the middle of their own arrow. Words that have such a place already stay where they are. */
export function wordsAtWay(items: Item[], model: Model, last: number, width: number, height: number, tagsAt: (k: number) => Rect[]): Item[] {
  const boxes = boxesOf(items, model), holders = new Set(Object.values(model.things).flatMap((t) => (t.parent ? [t.parent] : []))), out = items.slice();
  const wires = items.flatMap((it) => (it.k === "path" && isWire(it) ? [{ it, pts: wirePts(it), steps: stepsOf(it, last) }] : []));
  const textRect = (t: Extract<Item, { k: "text" }>): Rect => { const w = measure(t.s, t.f); return { x: (t.anchor === "middle" ? t.x - w / 2 : t.anchor === "end" ? t.x - w : t.x) - 2, y: t.y - 13, w: w + 4, h: 17 }; };
  const settled = new Set<number>(items.flatMap((it, i) => (isChip(it) && !it.ends ? [i] : []))); // words that have their place: only these are in the way of the next ones
  items.forEach((it, i) => {
    if (!isChip(it) || !it.ends || typeof it.bar?.mark === "number") return;
    const steps = stepsOf(it, last); if (!steps.length) return;
    const goes = (q: { it: Path }, a: number) => q.it.ends?.[0] === it.ends![a] && q.it.ends?.[1] === it.ends![1 - a]; // (a pair and its reverse may be one line)
    const own = wires.find((q) => goes(q, 0) && share(q.steps, steps)) ?? wires.find((q) => goes(q, 1) && share(q.steps, steps)); if (!own) return;
    const mine: number[] = []; for (let j = i + 1; j < out.length && out[j].k === "text" && (out[j] as { f?: string }).f === "chip"; j++) mine.push(j);
    const seen = (o: Item) => steps.some((k) => shownAt(o, k)), others = wires.filter((q) => q !== own && share(q.steps, steps) && !goes(q, own.it.ends![0] === it.ends![0] ? 0 : 1));
    const cards = [...boxes].filter(([, b]) => seen(b.it)), tags = steps.flatMap(tagsAt), chips = out.filter((o, j): o is Box => settled.has(j) && isChip(o) && seen(o)); settled.add(i);
    const words = out.flatMap((t, j) => (t.k === "text" && t.s && !mine.includes(j) && seen(t) && t.f !== "chip" ? [textRect(t)] : []));
    const cum = [0]; for (let j = 1; j < own.pts.length; j++) cum.push(cum[j - 1] + Math.hypot(own.pts[j][0] - own.pts[j - 1][0], own.pts[j][1] - own.pts[j - 1][1]));
    const len = cum.at(-1)!, along = (f: number): Pt => { const d = len * f; let j = 1; while (j < cum.length - 1 && cum[j] < d) j++; const u = (d - cum[j - 1]) / Math.max(0.01, cum[j] - cum[j - 1]), a = own.pts[j - 1], b = own.pts[j]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
    const heads = [own.pts[0], own.pts.at(-1)!];
    /** which part of its arrow a place is nearest to (0 to 1) */
    const part = (r: Rect) => { let best = 0, bd = Infinity; for (let f = 0; f <= 1.001; f += 0.05) { const [x, y] = along(f), d = Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)); if (d < bd - 0.5 || (Math.abs(d - bd) <= 0.5 && Math.abs(f - 0.5) < Math.abs(best - 0.5))) { bd = d; best = f; } } return best; };
    const free = (r: Rect, loose: boolean) => r.x >= 3 && r.x + r.w <= width - 3 && r.y >= 2 && r.y + r.h <= height - 2 && !cards.some(([id, b]) => !(loose && holders.has(id)) && meets({ x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }, b)) && !chips.some((c) => meets({ x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }, c)) && !tags.some((t) => meets(r, t)) && !words.some((t) => meets(r, t))
      && !heads.some(([x, y]) => x > r.x - 5.9 && x < r.x + r.w + 5.9 && y > r.y - 5.9 && y < r.y + r.h + 5.9);
    const nearest = (r: Rect) => { const g = rectGap(own.pts, r); return others.every((q) => { const o = rectGap(q.pts, r); return o >= 3 && o > g; }); };
    const box: Rect = { x: it.x, y: it.y, w: it.w, h: it.h }, g0 = rectGap(own.pts, box), p0 = part(box);
    if (g0 >= 2 && g0 <= 10 && p0 >= 0.33 && p0 <= 0.67 && free(box, false) && nearest(box)) return;
    const find = (loose: boolean, cross: boolean): Rect | null => { let best: Rect | null = null, cost = Infinity;
      for (const f of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.12, 0.88, 0.06, 0.94]) { const [cx, cy] = along(f), far = Math.abs(f - 0.5) * 60;
        const tries: [number, number, number, boolean?][] = [[0, 0, 14, true]]; for (let d = 3; d <= box.w / 2 - 10; d += 3) for (const s of [-1, 1]) tries.push([s * d, 0, 40 + d, true]); /* on it, but not at its middle: where the gap is as wide as the words */ for (let dy = -box.h; dy <= box.h; dy += 4) for (const s of [-1, 1]) for (const e of [4, 6, 9]) tries.push([s * (box.w / 2 + e), dy, e + Math.abs(dy) * 0.3]); for (let dx = -box.w / 2; dx <= box.w / 2; dx += 6) for (const s of [-1, 1]) for (const e of [4, 6, 9]) tries.push([dx, s * (box.h / 2 + e), e + Math.abs(dx) * 0.3]);
        for (const [dx, dy, c, on] of tries) { if (far + c >= cost) continue; const r = { x: cx - box.w / 2 + dx, y: cy - box.h / 2 + dy, w: box.w, h: box.h }, g = rectGap(own.pts, r); if (!on && (g < 3 || g > 10)) continue; if (!free(r, loose) || (!cross && !nearest(r))) continue; best = r; cost = far + c; } }
      return best; };
    // on another arrow only when nothing else is left
    const at = find(false, false) ?? find(true, false) ?? find(false, true) ?? find(true, true); if (!at) return;
    const dx = at.x - box.x, dy = at.y - box.y, on = rectGap(own.pts, at) === 0; out[i] = { ...it, x: at.x, y: at.y, bar: { ...it.bar!, placed: on ? 2 : 1 } };
    for (const j of mine) { const t = out[j] as Extract<Item, { k: "text" }>; out[j] = { ...t, x: t.x + dx, y: t.y + dy }; }
  });
  return out;
}

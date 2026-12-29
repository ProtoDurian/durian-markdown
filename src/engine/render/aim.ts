// The writer's camera in a flat picture (`camera a b [close|far]`, SPEC 6.5): the same picture for the whole story, moved close to the
// boxes a step talks about and back to the whole. Two answers, both worked out from the plan alone:
// - aimOf + aimFrame: where the camera stands. The named boxes are whole, at up to 1.5 times natural size (`close`: 2), and a neighbour
//   always peeks in at the edge, so the reader sees where the part lies. A step that touches a box outside the frame widens the frame.
// - strengthOf: how strongly each piece is drawn. The named boxes, what they hold, what holds them and what the step touches stay at
//   full strength; the rest is pale. No word is cut in half: a pale box at the edge keeps as many words of its name as its part in view
//   holds, and one with no room for a word is only a faint shape.
// The first frame of a story is the whole picture, and so is every still form (print, no script, `static`). With reduced motion the
// reader steps through the same frames without the glide.
// Only pages of format 12 say it so: an older page draws as it did.
import type { Compiled, Id, Plan, Prim, Rect, StepState } from "../types";
import { clampTo, MARGIN, MIN_GAIN, PHONE_MARGIN, storyCamera, toAspect, union } from "./camera";

export const PALE = 0.4, FAINT = 0.16, PLAIN_ZOOM = 1.5, CLOSE_ZOOM = 2;
/** how much of the nearest neighbour the frame shows (scene units) */
export const PEEK = 18;
export interface Aim { ids: Id[]; close: boolean; far: boolean }

/** what a layout marks as said or lit in this step (the columns' word chips) */
const HOT = /(^|\s)(stg-hot|stg-w-hot)(\s|$)/;
/** the part of the view its shaded edge covers (svg.tsx): words under it count as cut */
export const SHADE = 0.045;
const has = (o: Rect, r: Rect) => o.x <= r.x + 0.5 && o.y <= r.y + 0.5 && o.x + o.w >= r.x + r.w - 0.5 && o.y + o.h >= r.y + r.h - 0.5;
const shared = (a: Rect, b: Rect) => ({ x: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), y: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) });

/** the boxes the camera names at a step; null: the whole picture */
export function aimOf(c: Compiled, k: number): Aim | null {
  if (c.model.origin !== "format12" || c.model.view !== "2d") return null;
  if (!c.from && k < (c.lead || !c.start.own ? 2 : 1)) return null; // the first frame shows the whole (a part that continues a picture says how it begins)
  const s = stateAt(c, k), cam = s?.camera;
  if (!s || !cam || cam.ids === "all" || !cam.ids.length) return null;
  const ids = cam.ids.filter((id) => s.things[id]?.visible || s.things[id.split(".")[0]]?.visible);
  return ids.length ? { ids, close: !!cam.close, far: !!cam.far } : null;
}
const stateAt = (c: Compiled, k: number): StepState | undefined => { const s = c.states[k]; return s?.scene && s.inner?.[s.scene] ? s.inner[s.scene] : s; };

const sameAim = (a: Aim | null, b: Aim | null) => a === b || (!!a && !!b && a.close === b.close && a.far === b.far && a.ids.join() === b.ids.join());
/** whether the writer's camera moves between two steps */
export const aimMoves = (c: Compiled, from: number, to: number): boolean => !sameAim(aimOf(c, from), aimOf(c, to));
/** whether a story moves the camera at all: its steps are what the reader is meant to look at, one by one */
export const aims = (c: Compiled): boolean => c.states.some((_, k) => !!aimOf(c, k));

type View = { w: number; h: number };
/** a step's drawn frame (the renderer's, worked out once) */
type Frames = (k: number) => readonly Prim[];
/** what the frame must hold (the named boxes, what the step touches and says) and the width that does it; null: no close view here */
function wanted(c: Compiled, plan: Plan, k: number, aim: Aim, base: Rect, whole: Rect, view: View, frame: Frames): { u: Rect; w: number; named: Rect[] } | null {
  const r = plan.rects(k), named = aim.ids.map((id) => r[id]).filter(Boolean), u0 = union(named);
  if (aim.far || !u0) return null;
  const touched = (c.motions[k]?.touched ?? []).map((id) => r[id]).filter(Boolean), said = frame(k).flatMap((p) => (p.k === "rect" && HOT.test(p.cls ?? "") ? [p.rect] : []));
  const u = union([u0, ...touched, ...said])!, ar = view.w / view.h, m = plan.phone ? PHONE_MARGIN : MARGIN;
  let w = Math.max(toAspect({ x: u.x - m, y: u.y - m, w: u.w + 2 * m, h: u.h + 2 * m }, ar).w, view.w / (aim.close ? CLOSE_ZOOM : PLAIN_ZOOM));
  // a neighbour peeks in: the frame grows until some other box shows PEEK units of itself
  const others = Object.entries(r).filter(([id, b]) => !named.includes(b) && !aim.ids.some((a) => id.startsWith(a + ".")) && !has(b, u) && !has(u, b)).map(([, b]) => b);
  for (let i = 0; i < 24 && others.length && w < base.w; i++) { const f = at(u, w, ar, whole); if (others.some((b) => { const s = shared(f, b); return s.x >= Math.min(PEEK, b.w) && s.y >= Math.min(PEEK, b.h); })) break; w += view.w * 0.04; }
  return { u, w, named };
}
const at = (u: Rect, w: number, ar: number, whole: Rect): Rect => clampTo({ x: u.x + u.w / 2 - w / 2, y: u.y + u.h / 2 - w / ar / 2, w, h: w / ar }, whole);

/** the frame of an aimed step, in the shape of the stage; `base(k)` is the frame a step has without a camera word */
export function aimFrame(c: Compiled, plan: Plan, k: number, base: (k: number) => Rect, whole: Rect, view: View, frame: Frames): Rect {
  const aim = aimOf(c, k)!, b = base(k), want = wanted(c, plan, k, aim, b, whole, view, frame), ar = view.w / view.h;
  if (!want) return b;
  // boxes that do not fit the stage at natural size: a window on the first of them, as for any step
  if (want.w > Math.max(b.w, view.w) + 0.5) return toAspect(storyCamera(k, whole, view, Object.values(plan.rects(k)), want.named), ar);
  if (b.w / want.w < MIN_GAIN) return b; // not worth a move
  // one size for all the close steps of a drawing, the widest any of them needs: a box keeps its size from step to step and the view only
  // slides (steps that stay at the whole do not count)
  let w = want.w;
  for (let j = 1; j < c.states.length; j++) {
    const other = j === k ? null : aimOf(c, j); if (!other || other.close !== aim.close || c.states[j].scene !== c.states[k].scene) continue;
    const bj = base(j), o = wanted(c, plan, j, other, bj, whole, view, frame); if (o && bj.w / o.w >= MIN_GAIN) w = Math.max(w, o.w);
  }
  return at(want.u, Math.min(w, b.w), ar, whole);
}

export interface Strength {
  /** how strongly a piece is drawn: 1, PALE, FAINT (a box at the edge with no room for its name) or 0 (words the frame cuts) */
  of: (p: Prim) => number;
  rel: (id: Id) => number;
  /** a box's name, or the lines under it, when the frame cuts them: as many of their words as the part in view holds; null: drawn as they are */
  name: (p: Prim) => Prim | null;
}
/** how an aimed step's pieces are drawn; null: the step has no camera word. `drawn` is the step's own frame, `wordBox` measures words as the renderer does */
export function strengthOf(c: Compiled, plan: Plan, k: number, frame: Rect, whole: Rect, drawn: readonly Prim[], wordBox: (p: Prim) => Rect | null): Strength | null {
  const aim = aimOf(c, k); if (!aim) return null;
  const s = stateAt(c, k)!, scene = c.states[k].scene, m = (scene && c.model.scenes[scene]) || c.model, r = plan.rects(k);
  const up = (id: Id): Id | null => s.things[id]?.in ?? m.things[id]?.parent ?? null, own = (id: Id): Id => (m.things[id] ? id : id.split(".")[0]);
  const on = new Set<Id>([...aim.ids.map(own), ...(c.motions[k]?.touched ?? [])]), strong = new Set(on);
  for (const id of m.order) {
    for (let p = up(id), i = 0; p && i < 32; p = up(p), i++) if (on.has(p)) strong.add(id); // what a named box holds
    const sits = s.things[id]?.at; if (sits && on.has(own(sits))) strong.add(id); // a token on it
  }
  for (const id of on) for (let p = up(id), i = 0; p && i < 32; p = up(p), i++) strong.add(p); // what holds it
  // the shaded edge covers a strip of the view on each side that has more beyond it
  // (a frame that cuts nothing but a few pixels of border has no shaded edge: svg.tsx BORDER_CUT)
  const open = Object.values(r).every((q) => has({ x: frame.x - 6, y: frame.y - 6, w: frame.w + 12, h: frame.h + 12 }, q));
  const e = open ? -6 : frame.w * SHADE, l = open || frame.x > whole.x + 2 ? e : 0, t = open || frame.y > whole.y + 2 ? e : 0, rr = open || frame.x + frame.w < whole.x + whole.w - 2 ? e : 0, bb = open || frame.y + frame.h < whole.y + whole.h - 2 ? e : 0;
  const clear: Rect = { x: frame.x + l, y: frame.y + t, w: frame.w - l - rr, h: frame.h - t - bb };
  const sent = new Set((c.motions[k]?.events ?? []).flatMap((e) => (e.k === "send" ? [e.rel] : e.k === "light" ? e.ids : [])));
  const rel = (id: Id) => { const q = m.relations[id]; return sent.has(id) || (q && strong.has(own(q.from)) && strong.has(own(q.to))) ? 1 : PALE; };
  const boxes = [...on].map((id) => r[id]).filter(Boolean);
  const idOf = (p: Prim): Id | null => { const id = "id" in p && p.id ? p.id : /^t:([^:]+)/.exec(p.key)?.[1]; return id ? id : null; };
  // a column's or a layer's name is as strong as the boxes under it
  const heads = new Set([...on].flatMap((id) => { for (let p: Id | null = id, i = 0; p && i < 32; p = up(p), i++) if (m.things[p]?.region) return [m.things[p].region]; return []; })), titles = new Set(m.regions.filter((g) => heads.has(g.id)).map((g) => g.title));
  // the words of the boxes the frame cuts (pale ones, and what holds a named box), worked out once from the step's own frame: a box's name
  // and the lines under it stay where they are as far as they are in view, and are shortened at the edge; only words the edge would cut on
  // their left, or above or below, move into the part in view
  // (a box that is wholly in the picture shows all its words, also where they reach into the shaded edge)
  const wholly = (id: Id) => !!r[id] && has({ x: frame.x + 2, y: frame.y + 2, w: frame.w - 4, h: frame.h - 4 }, r[id]);
  type Kept = { /** null: drawn as they are */ as: Prim | null; moved: boolean };
  const names = new Map<Id, Kept>(), subs = new Map<Id, Kept>(), faint = new Set<Id>();
  const keep = (p: Extract<Prim, { k: "text" }>, box: Rect, b: Rect, isTitle: boolean, by: number | null): Kept | null => {
    const x1 = Math.min(box.x + box.w, clear.x + clear.w) - 4, y0 = Math.max(box.y, clear.y) + 3, y1 = Math.min(box.y + box.h, clear.y + clear.h) - 3;
    let q = p; // whole in view from side to side: as it is
    if (b.x < clear.x - 0.5 || b.x + b.w > clear.x + clear.w + 0.5) {
      const x0 = b.x >= clear.x - 0.5 ? b.x : Math.max(box.x, clear.x) + 6, row = (lines: string[]) => ({ ...p, lines, runs: undefined, anchor: "start" as const, x: x0 });
      const fits = (l: string) => wordBox(row([l]))!.w <= x1 - x0, short = (l: string) => { const w = l.split(" "); if (fits(l)) return l; for (let n = w.length - 1; n > 0; n--) { const c = w.slice(0, n).join(" ") + "…"; if (fits(c)) return c; } return ""; };
      let lines = p.lines.map(short);
      if (isTitle) { if (lines.some((l, i) => l !== p.lines[i])) lines = [short(p.lines.join(" "))]; }
      else if (lines.some((l, i) => l !== p.lines[i])) {
        // the lines under a name: broken into more lines where the box has the height for them, else shortened, but never to a scrap ("the…")
        const more = p.lines.flatMap((l) => l.split(" ").reduce<string[]>((out, w) => { const t = out.length ? `${out.at(-1)} ${w}` : w; if (out.length && fits(t)) out[out.length - 1] = t; else out.push(w); return out; }, []));
        const top = b.y + (by ?? 0); if (more.every(fits) && top >= y0 - 3.5 && top + wordBox(row(more))!.h <= y1 + 3.5) lines = more;
        else if (lines.some((l, i) => l !== p.lines[i] && l.length * 2 <= p.lines[i].length)) return null;
      }
      if (lines.some((l) => !l)) return null; // no room for a word
      q = row(lines);
    }
    const qb = wordBox(q)!, dy = by ?? Math.max(0, y0 - qb.y) - Math.max(0, qb.y + qb.h - y1);
    if (qb.h > y1 - y0 || qb.y + dy < y0 - 3.5 || qb.y + qb.h + dy > y1 + 3.5) return null;
    return { as: q === p && Math.abs(dy) < 0.5 ? null : { ...q, y: q.y + dy }, moved: Math.abs(dy) > 0.5 };
  };
  const texts = (part: string) => drawn.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text" && !!p.id && p.key === `t:${p.id}:${part}` && !!m.things[p.id] && !on.has(p.id) && !!r[p.id] && !wholly(p.id));
  for (const p of texts("title")) { const b = wordBox(p); if (!b || has(clear, b)) continue; const k = keep(p, r[p.id!], b, true, null); if (k) names.set(p.id!, k); else faint.add(p.id!); }
  for (const p of texts("lines")) {
    const id = p.id!, b = wordBox(p), name = names.get(id); if (!b || faint.has(id) || (has(clear, b) && !name?.moved)) continue;
    const at = drawn.find((q) => q.k === "text" && q.key === `t:${id}:title`) as { y: number } | undefined, k = keep(p, r[id], b, false, name?.moved && name.as?.k === "text" && at ? name.as.y - at.y : 0); if (k) subs.set(id, k);
  }
  const isPart = (p: Prim, id: Id, part: string) => p.k === "text" && p.key.replace(/~(out|was)$/, "") === `t:${id}:${part}`, isName = (p: Prim, id: Id) => isPart(p, id, "title");
  const keptOf = (p: Prim, id: Id): Kept | undefined => (isName(p, id) ? names.get(id) : isPart(p, id, "lines") ? subs.get(id) : undefined);
  const of = (p: Prim): number => {
    const key = p.key.replace(/~(out|was)$/, ""), id = idOf(p);
    const b = p.k === "text" || p.k === "chip" ? wordBox(p) : p.k === "box" || p.k === "rect" ? p.rect : p.k === "dot" ? { x: p.x, y: p.y, w: 0, h: 0 } : null;
    const words = p.k === "text" || p.k === "chip";
    if (key.startsWith("rel:")) return rel(key.slice(4));
    if (id && m.things[own(id)]) {
      if (keptOf(p, id)) return strong.has(id) ? 1 : PALE;
      if (strong.has(own(id))) return isName(p, id) && faint.has(id) ? 0 : 1;
      if (words && (faint.has(id) || names.get(id)?.moved || (b && !has(clear, b) && !wholly(own(id))))) return 0;
      return faint.has(id) ? FAINT : PALE;
    }
    if (id && m.relations[id]) return rel(id);
    if (HOT.test(p.cls ?? "") || (b && boxes.some((q) => has(q, b) || has(b, q)))) return 1;
    if (words && b && !has(clear, b)) return 0;
    return p.k === "text" && titles.has(p.lines.join(" ")) ? 1 : PALE;
  };
  return { of, rel, name: (p) => { const id = idOf(p); return id ? keptOf(p, id)?.as ?? null : null; } };
}

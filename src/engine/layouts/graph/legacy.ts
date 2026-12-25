// The legacy graph front-end keeps its source so measured graph10 layouts can move by call.
// New models use the rank port in ranks.ts; this bridge preserves the old slot and phone decisions.
import { compileScene, edgeGeom, bezPath, union, pad, MARGIN, type Compiled } from "../../../core/scene";
import { phoneScene, narrowWins, leastScale } from "../../../core/readable";
import { wholeLayout } from "../../../core/whole";
import { LINE_H } from "../../../core/stage-core";
import { thingPrims } from "../../render/prims";
import { structureMember } from "./draw";
import type { Id, LayoutCtx, LayoutInput, Model, Placed, Rect } from "../../types";
import { raise12 } from "./raise"; // render2
import { work } from "../../../core/work";
import { headRoute, placed as placedLine, routeLine } from "../../../core/route";

type Source = { head: string; steps: { title: string; raw: string; line: number }[]; base: number; info: Record<string, string>; setup?: string };
// render2: a format 12 graph scene is raised into the graph engine's words once per model (raise.ts), so it gets the
// same measured layout as the old form of the same scene; null when it uses words the graph engine does not have
const raised = new WeakMap<Model, string | null>();
/** tests of the rank port (graph.ts) turn raise12On off (the rank layout alone) */
export const raise12On = { on: true };
function sourceOf(input: LayoutInput): string | undefined {
  const { model } = input;
  if (model.origin === "graph10") return model.fence["graph-src"];
  if (model.origin !== "format12" || !raise12On.on) return undefined;
  if (!raised.has(model)) { const r = raise12(model, input.states); raised.set(model, r ? JSON.stringify(r) : null); }
  return raised.get(model) ?? undefined;
}
const cache = new WeakMap<Model, { source: string; wide: Compiled; widths: Map<number, Compiled> }>();
const phoneColumns = new WeakMap<Model, boolean>();
/** Decide once for the whole model, rather than once per container and width. */
function needsPhoneRanks(input: LayoutInput): boolean {
  const { model } = input, hit = phoneColumns.get(model);
  if (hit !== undefined) return hit;
  const columns = new Set(model.order.filter((id) => model.things[id].container && (model.things[id].keys["legacy-layout"] ?? model.things[id].keys.layout) === "column"));
  if (columns.size) for (const state of input.states) {
    const ancestors = new Map<Id, Set<Id>>();
    const within = (id: Id): Set<Id> => {
      const hit = ancestors.get(id); if (hit) return hit;
      const found = new Set<Id>(), seen = new Set<Id>(), original = id;
      while (!seen.has(id)) {
        work(1); seen.add(id);
        if (columns.has(id)) found.add(id);
        const parent = state.things[id]?.in ?? model.things[id]?.parent;
        if (!parent) break;
        id = parent;
      }
      ancestors.set(original, found); return found;
    };
    for (const rel of Object.values(model.relations)) {
      work(1);
      const a = within(rel.from), b = within(rel.to);
      if (a.size !== b.size || [...a].some((id) => !b.has(id))) { phoneColumns.set(model, true); return true; }
    }
  }
  phoneColumns.set(model, false); return false;
}

// Port of ui/anim.tsx cutAt/laptopKey: use the downward plan on a laptop when only that plan fits at readable words.
const cutAt = (c: Compiled, width: number): boolean => width > 0 && c.frames.some((f) => pad(f.bounds, MARGIN).w * leastScale(f, width) > width + 1);
function laptopLayout(wide: Compiled, width: number): Compiled {
  if (!cutAt(wide, width)) return wide;
  const narrow = phoneScene(wide, true);
  return narrow && !cutAt(narrow, width) ? narrow : wide;
}

export function legacyGraph(input: LayoutInput, ctx: LayoutCtx): Placed | null {
  const { model, container } = input;
  // The legacy phone layout turns columns with external links into rows. Format 12 keeps its
  // requested columns; legacy scenes retain their measured layout wherever it already fits.
  const preserveColumns = ctx.phone && model.view === "2d" && needsPhoneRanks(input);
  if (preserveColumns && model.origin === "format12" && model.order.some((id) => model.things[id].keys.layout === "column" && !model.things[id].keys["legacy-layout"])) return null;
  const source = sourceOf(input); // render2
  if (!source) return null;
  let memo = cache.get(model);
  if (!memo || memo.source !== source) {
    let src: Source;
    try { src = JSON.parse(source); } catch { return null; }
    if (!src || typeof src.head !== "string" || !Array.isArray(src.steps) || !src.info) return null;
    // The model has state 0 as well as steps 1..n. The same story sizing pass places that setup frame too.
    const steps = src.steps.length ? [{ title: "Setup", raw: src.setup ?? "", line: src.base }, ...src.steps] : []; // render2: a raised scene's setup step hides what step 0 hides
    const wide = compileScene(src.head, steps, src.base, src.info);
    if (model.origin !== "graph10" && wide.errors.length) { raised.set(model, null); return null; } // render2: refused raised words: rank it instead
    memo = { source, wide, widths: new Map() }; cache.set(model, memo);
    for (const p of [...wide.errors, ...wide.warnings.map((p) => ({ ...p, warn: true }))]) ctx.problem(p);
  }
  let compiled = memo.widths.get(ctx.width);
  if (!compiled) {
    const whole = model.steps.length === 0 || "static" in model.fence;
    compiled = whole ? wholeLayout(memo.wide, ctx.width)
      : ctx.phone ? phoneScene(memo.wide, narrowWins(memo.wide, ctx.width)) ?? memo.wide : laptopLayout(memo.wide, ctx.width);
    memo.widths.set(ctx.width, compiled);
  }
  // a clipped column is one whose boxes do not fit; words of a note or a label that reach past the phone are the camera's (format 53)
  if (preserveColumns && compiled.frames.some((f) => { const xs = f.boxes.flatMap((b) => [b.x, b.x + b.w]); return xs.length > 0 && Math.max(...xs) - Math.min(...xs) > ctx.width + 12; })) return null;
  // Recursion stays with the pipeline: the current plugin only returns its immediate members.
  // eng-stagebars: a hash table's box is as wide as its widest row (the data layout's own size), not only as the old scene's box
  const wider = new Map<Id, { w: number; h: number }>();
  const frames = compiled.frames;
  // fmt12: a group whose members grew (below) grows with them, so its parent makes room for it too
  const most = (id: Id) => frames.reduce((a, f) => { const b = f.boxes.find((x) => x.id === id); return b ? { w: Math.max(a.w, b.w), h: Math.max(a.h, b.h) } : a; }, { w: 0, h: 0 });
  for (const id of input.members) if (model.things[id].container || model.things[id].layout) { const c = ctx.child(id); if (["map", "array", "list", "stack", "queue"].includes(model.things[id].layout ?? "")) wider.set(id, { w: c.w, h: c.h }); else if (model.things[id].container) { const o = most(id); if (o.w && (c.w > o.w + 0.5 || c.h > o.h + 0.5)) wider.set(id, { w: c.w, h: c.h }); } } // render3: every data structure, not only a map: raised on the page, an array drew its cells past its frame
  // fmt12: a member drawn wider (or taller) than the old scene's box pushes the members after it in its row (or below it in
  // its column) over by what it grew, and the group's box takes the room: before, the box grew over its neighbours (format 63:
  // the sorted ids over the price index, the cart sizes past the service's frame)
  const spread = (boxes: { id: Id; x: number; y: number; w: number; h: number; w0: number; h0: number }[]) => {
    for (const b of [...boxes].sort((p, q) => p.x - q.x)) { const dw = b.w - b.w0; if (dw > 0.5) for (const o of boxes) if (o !== b && o.x >= b.x + b.w0 - 1 && o.y < b.y + b.h && b.y < o.y + o.h) o.x += dw; }
    for (const b of [...boxes].sort((p, q) => p.y - q.y)) { const dh = b.h - b.h0; if (dh > 0.5) for (const o of boxes) if (o !== b && o.y >= b.y + b.h0 - 1 && o.x < b.x + b.w && b.x < o.x + o.w) o.y += dh; }
    return boxes;
  };
  // render3: a grown list, stack or queue keeps its middle where the graph engine put it, so straight lines stay straight
  const lift = (id: Id, b: { h: number; h0: number }) => (["array", "list", "stack", "queue"].includes(model.things[id]?.layout ?? "") ? Math.max(0, b.h - b.h0) / 2 : 0);
  const placed = frames.map((frame) => spread(input.members.flatMap((id) => { const box = frame.boxes.find((b) => b.id === id); if (!box) return []; const g = wider.get(id); return [{ id, x: box.x, y: box.y, w: Math.max(box.w, g?.w ?? 0), h: Math.max(box.h, g?.h ?? 0), w0: box.w, h0: box.h }]; })));
  const reach = (k: number) => { const bs = placed[k], f = frames[k]; let dx = 0, dy = 0; for (const b of bs) { const o = f.boxes.find((x) => x.id === b.id)!; dx = Math.max(dx, b.x + b.w - (o.x + o.w)); dy = Math.max(dy, b.y + b.h - (o.y + o.h)); } return { dx, dy }; };
  const extra = frames.reduce((a, _, k) => { const r = reach(k); return { dx: Math.max(a.dx, r.dx), dy: Math.max(a.dy, r.dy) }; }, { dx: 0, dy: 0 });
  const bounds = union(frames.map((f) => f.bounds));
  const owners = container === null ? [] : frames.flatMap((f) => f.boxes.filter((b) => b.id === container));
  const pad = 16;
  const ox = container === null ? pad - bounds.x : 0, oy = container === null ? pad - bounds.y : 0;
  const w = (container === null ? bounds.w + 2 * pad : Math.max(40, ...owners.map((b) => b.w))) + extra.dx;
  const h = (container === null ? bounds.h + 2 * pad : Math.max(40, ...owners.map((b) => b.h))) + extra.dy;
  const at = (step: number): Record<Id, Rect> => {
    const state = input.states[step], frame = frames[step];
    if (!state || !frame) return {};
    const owner = container === null ? null : frame.boxes.find((b) => b.id === container);
    const out: Record<Id, Rect> = {};
    for (const id of input.members) {
      const st = state.things[id];
      if (!st?.visible || st.at || (st.in ?? model.things[id].parent) !== container) continue;
      const box = placed[step]?.find((b) => b.id === id);
      if (box) out[id] = { x: box.x - (owner?.x ?? 0) + ox, y: box.y - (owner?.y ?? 0) + oy - lift(id, box), w: box.w, h: box.h }; // fmt12: placed = moved over by a grown neighbour
    }
    return out;
  };
  const headGeoms = new Map<number, Map<string, ReturnType<typeof edgeGeom>>>();
  const grown = <T extends { id: string; x: number; y: number; w: number; h: number }>(step: number, q: T): T => { const p = placed[step]?.find(b => b.id === q.id); return p ? { ...q, x: p.x, y: p.y - lift(q.id, p), w: p.w, h: p.h } : q; };
  const geoms = (step: number) => {
    const hit = headGeoms.get(step); if (hit) return hit;
    const frame = frames[step], boxes = frame.boxes.map(b => grown(step, b)), byKey = new Map(boxes.map(b => [b.key, b]));
    const gs = new Map(frame.edges.flatMap(e => { const a = byKey.get(e.from), b = byKey.get(e.to); return a && b ? [[e.key, edgeGeom(e, a, b)] as const] : []; }));
    const oldByKey = new Map(frame.boxes.map(b => [b.key, b]));
    const words = boxes.flatMap(box => box.lbl ? [{ ...box.lbl, x: box.lbl.x + box.x - oldByKey.get(box.key)!.x, y: box.lbl.y + box.y - oldByKey.get(box.key)!.y }] : []);
    // Include the graph's line labels, which have already been placed, as well as its box headings.
    words.push(...frame.edges.flatMap(e => e.lr ? [e.lr] : []));
    for (const edge of frame.edges) {
      if (!edge.rt || edge.implicit) continue;
      const a = byKey.get(edge.from), b = byKey.get(edge.to); if (!a || !b) continue;
      const others = frame.edges.flatMap(e => { const g = gs.get(e.key); return e !== edge && g ? [placedLine(routeLine(g), [e.from, e.to])] : []; });
      // pass 21g (wires2): the containers that hold neither end, so a lengthened head stays out of them (router -> shard 3)
      const holds = (o: { x: number; y: number; w: number; h: number }, x: { x: number; y: number; w: number; h: number }) => o.x <= x.x + 0.5 && o.y <= x.y + 0.5 && o.x + o.w >= x.x + x.w - 0.5 && o.y + o.h >= x.y + x.h - 0.5;
      const away = boxes.filter(o => o.container && o.kind !== "layer" && o.key !== a.key && o.key !== b.key && !holds(o, a) && !holds(o, b));
      gs.set(edge.key, headRoute({ id: edge.key, a, b, back: edge.style === "<->", words, shapes: boxes.filter(o => !o.container && o.key !== a.key && o.key !== b.key), away }, edge.rt, others));
    }
    headGeoms.set(step, gs); return gs;
  };
  return {
    w, h, at, decor: () => [],
    draw(step, id, rect, state) {
      const data = structureMember(model.things[id], state, rect, ctx);
      if (data) return data;
      const box = frames[step]?.boxes.find((b) => b.id === id);
      if (!box?.container || !box.lbl) return null;
      // layoutState chooses a heading position clear of every story line, sometimes on the right.
      // Keep that choice when the common renderer supplies the container's shape and text.
      return thingPrims(model.things[id], state, rect, ctx.look, ctx.phone).map((p) => p.k === "text" && p.key === `t:${id}:title`
        ? { ...p, x: rect.x + box.lbl!.x - box.x, y: rect.y + box.lbl!.y - box.y + LINE_H.lane - 5 }
        : p);
    },
    routes(step, rel, from, to) {
      const frame = frames[step]; if (!frame) return null;
      const a = frame.boxes.find((b) => b.id === rel.from), b = frame.boxes.find((b) => b.id === rel.to);
      if (!a || !b) return null;
      // pass 21g (wires2): a line owned by a group's layout can end at a thing this layout does not place (orders, in the
      // services group, -> order events, a queue the root draws taller). Its drawn rect is the truth: when it is not where
      // and how big the old graph put it, the engine routes the line against the drawn rects (it ran 3 px beside orders
      // database with three turns, into a side of the queue's old outline)
      if (to && !placed[step]?.some((p) => p.id === b.id)) {
        const gb0 = grown(step, b), ga0 = grown(step, a), ox = from.x - ga0.x, oy = from.y - ga0.y;
        if (Math.abs(to.x - (gb0.x + ox)) > 0.5 || Math.abs(to.y - (gb0.y + oy)) > 0.5 || Math.abs(to.w - gb0.w) > 0.5 || Math.abs(to.h - gb0.h) > 0.5) return null;
      }
      // pass 21g (wires2): a sibling (a line from the same thing to a data structure this layout does not place, which the
      // engine routes, above) leaves the middle of the side they share; this layout's own straight line steps 8 px aside
      // from that middle, away from the sibling (orders -> orders database sat 8 px right of Orders' middle, so "publishes"
      // left from Orders' corner to stay clear of it)
      const data = (id: string) => ["map", "array", "list", "stack", "queue"].includes(model.things[id]?.layout ?? "");
      const sib = Object.values(model.relations).find((r2) => r2.id !== rel.id && r2.from === rel.from && data(r2.to) && !placed[step]?.some((p) => p.id === r2.to));
      const sibBox = sib ? frame.boxes.find((x) => x.id === sib.to) : undefined;
      // Data layouts draw full frames and reserve room for every arriving item. Their grown outlines no longer
      // match the old graph's open queue walls or its ports. Route those relations against the actual plan rects:
      // keeping the old ports made stacked send/receive buffers hook around their sides and bent the app arrow.
      const changed = (box: typeof a) => {
        const g = grown(step, box);
        return Math.abs(g.x - box.x) > 0.5 || Math.abs(g.y - box.y) > 0.5 || Math.abs(g.w - box.w) > 0.5 || Math.abs(g.h - box.h) > 0.5;
      };
      if (changed(a) || changed(b)) return null;
      const edge = frame.edges.find((e) => e.from === a.key && e.to === b.key);
      if (!edge) return null;
      // render3: a data structure drawn bigger than the graph engine sized it (wider) is left and entered at its drawn border
      // fmt12: as placed (a member moved over by a grown neighbour is left and entered where it is drawn)
      const ga = grown(step, a), gb = grown(step, b), geom0 = geoms(step).get(edge.key) ?? edgeGeom(edge, ga, gb), dx = from.x - ga.x, dy = from.y - ga.y;
      // a stored route (rt) keeps the graph engine's ports: an end that lies inside a grown box moves out to its nearest
      // drawn border (its control point with it), so the line meets the border and the fanned ports stay
      const out = (pt: { x: number; y: number }, c: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }) => {
        if (pt.x <= r.x || pt.x >= r.x + r.w || pt.y <= r.y || pt.y >= r.y + r.h) return [pt, c];
        const d = [[pt.y - r.y, 0, r.y - 3 - pt.y], [r.y + r.h - pt.y, 0, r.y + r.h + 3 - pt.y], [pt.x - r.x, r.x - 3 - pt.x, 0], [r.x + r.w - pt.x, r.x + r.w + 3 - pt.x, 0]].sort((m, n) => m[0] - n[0])[0];
        return [{ x: pt.x + d[1], y: pt.y + d[2] }, { x: c.x + d[1], y: c.y + d[2] }];
      };
      const ends = (g: typeof geom0, first: boolean, last: boolean): typeof geom0 => {
        let { P, c1, c2, Q } = g;
        if (first && ga !== a) [P, c1] = out(P, c1, ga);
        if (last && gb !== b) [Q, c2] = out(Q, c2, gb);
        return { ...g, P, c1, c2, Q, ...(g.segs ? { segs: g.segs.map((s, i, all) => ends(s, first && i === 0, last && i === all.length - 1)) } : {}) };
      };
      // lane heads (pass 20): a straight line (its control points on its chord) stays straight when its ends move out to the
      // drawn borders: moving each control point with its end bent it into an S, and the head sat tilted on the curve (the
      // sent token's app -> send buffer)
      const onChord = (g: typeof geom0) => { const L = Math.hypot(g.Q.x - g.P.x, g.Q.y - g.P.y) || 1, dist = (c: { x: number; y: number }) => Math.abs((g.Q.x - g.P.x) * (c.y - g.P.y) - (g.Q.y - g.P.y) * (c.x - g.P.x)) / L; return !g.segs && dist(g.c1) < 0.5 && dist(g.c2) < 0.5; };
      const moved = ends(geom0, true, true);
      const geom = onChord(geom0) && !onChord(moved) ? { ...moved, c1: { x: moved.P.x + (moved.Q.x - moved.P.x) / 3, y: moved.P.y + (moved.Q.y - moved.P.y) / 3 }, c2: { x: moved.P.x + (2 * (moved.Q.x - moved.P.x)) / 3, y: moved.P.y + (2 * (moved.Q.y - moved.P.y)) / 3 } } : moved;
      const shift = (g: typeof geom): typeof geom => ({ ...g,
        P: { x: g.P.x + dx, y: g.P.y + dy }, Q: { x: g.Q.x + dx, y: g.Q.y + dy },
        c1: { x: g.c1.x + dx, y: g.c1.y + dy }, c2: { x: g.c2.x + dx, y: g.c2.y + dy },
        ...(g.segs ? { segs: g.segs.map(shift) } : {}),
      });
      if (sibBox && !geom.segs && onChord(geom)) {
        const v = Math.abs(geom.P.x - geom.Q.x) < 0.5, h = Math.abs(geom.P.y - geom.Q.y) < 0.5;
        if (v || h) {
          const mid = v ? ga.x + ga.w / 2 : ga.y + ga.h / 2, away = Math.sign(v ? sibBox.x + sibBox.w / 2 - mid : sibBox.y + sibBox.h / 2 - mid) || 1;
          const lo = Math.max(v ? ga.x : ga.y, v ? gb.x : gb.y) + 8, hi = Math.min(v ? ga.x + ga.w : ga.y + ga.h, v ? gb.x + gb.w : gb.y + gb.h) - 8;
          const at = mid - away * 8;
          if (lo <= at && at <= hi) {
            const P = v ? { x: at, y: geom.P.y } : { x: geom.P.x, y: at }, Q = v ? { x: at, y: geom.Q.y } : { x: geom.Q.x, y: at };
            return bezPath(shift({ ...geom, P, Q, c1: { x: P.x + (Q.x - P.x) / 3, y: P.y + (Q.y - P.y) / 3 }, c2: { x: P.x + (2 * (Q.x - P.x)) / 3, y: P.y + (2 * (Q.y - P.y)) / 3 } }));
          }
        }
      }
      return bezPath(shift(geom));
    },
  };
}

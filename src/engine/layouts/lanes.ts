// Layout family "lanes" (lane L-lanes): regions are columns (and bands under, above or across them), cards stacked,
// cards inside cards, `...` lines, the phone's stacking, the still rule (a place for every card from the start).
// The composed stage's own compile and layout (core/stage*.ts) are called for GEOMETRY only: the lanes' places, a rect per
// card per step, where a card's parts sit, and the lines in the lane gaps (with their words' chips). What a card shows is
// drawn from the Model and the core's states (lanes/cards.ts, through thingPrims): its title, lines, state chip, tone,
// dim, shape, tokens, record values, badges and pills. The stage's own card items are left out of the decor; what stays
// there is the lanes' own drawing (headings, regions, `...` lines, keys, notes, says, line words, head blocks).
import { compileStage, layoutStage, STAGE_WORK, STAGE_MEMORY } from "../../core/stage";
import { withStageBudget, newBudget, BudgetError } from "../../core/stage-budget";
import type { Item, StageBlock } from "../../core/stage-core";
import { CHART } from "../charts";
import type { Id, LayoutCtx, LayoutInput, LayoutPlugin, Model, Placed, Prim, Rect, Relation, ThingState } from "../types";
import { idOfBox, isWire, itemPrims, pathD, shownAt } from "./lanes/items";
import { cardGeos, cardItems, cardPrims, pillRect } from "./lanes/cards";
import { cardSteps } from "./lanes/words";
import { chipsOffLines, chipsOffTitles, chipsToKey, keyAt, moreOffLines, saysOffLines, tagSlider } from "./lanes/chips"; // render2, pass 19, pass 21
import { wiresApart } from "./lanes/wires-apart"; // pass 19
import { straightHeads } from "./lanes/heads"; // pass 20
import { stageRoles, stageSrcOf } from "./lanes/stage-src";
import { PANEL_WORDS } from "./grid/legacy"; // eng-migrate2
import { lanesLlm } from "./lanes/llm"; // llm3
import { lineOf } from "../core/lines";
import { markRoom } from "../render/line-light";
import { headsOffWires, wiresOffTags, tagsOut } from "./lanes/off-tags";
import { inPicture, ownWays, wordsAtWay } from "./lanes/own-ways";
import { heldWords } from "../core/held-words";
import { cardPad } from "../render/prims";
import { rowsNeed } from "../../core/stage-blocks"; // render3
import { atSizes } from "../render/font"; // router pass: the tags' key is found at the sizes the cards are drawn at

/** can the chart system draw this kind yet? (a kind still a stub keeps the stage's own block, so nothing goes backwards) */
const ready = new Map<string, boolean>();
export function chartReady(kind: string): boolean {
  let r = ready.get(kind); if (r !== undefined) return r;
  try {
    CHART[kind as keyof typeof CHART].draw({ kind: kind as never, title: "", unit: null, x: ["a"], series: [{ name: "", role: null, values: [1] }], flags: [], opts: {} }, [[1]], { x: 0, y: 0, w: 200, h: 100 }, { phone: false, look: "stage", measure: () => 10, step: 1, prev: null, max: [[1]], lit: [] });
    r = true;
  } catch (e) { r = !/not built yet/.test(String((e as Error)?.message ?? e)); }
  ready.set(kind, r); return r;
}
/** ADAPTER (named in lanes/NOTES.md): a stage chart block the chart system cannot draw whole yet keeps the stage's own
 * drawing. The chart system draws a stage block's numbers, labels and axis; a block that uses any other of its own
 * words (setup words such as `tabs`, step words such as `peak`, `heading`, `big`, `limit`, `move`) stays the stage's */
export const CHART_DRAWS_OPTS = new Set(["axis", "every", "total", "badges", "text", "max"]); // max: a column block's scale over the story (lower-stage) // `line` (a bar block's guide line and its words): drawn outside the part on a phone (gt 09), so it stays the stage's
export function chartDraws(model: Model, spec: { opts: Record<string, string> }, ops: string[]): boolean {
  // a stage bar block the chart system draws whole (eng-stagebars lowers its words to opts: bar-steps, bar-most, line, tabs ...)
  if (spec.opts.stage === "bars") return true;
  if (Object.keys(spec.opts).some((k) => !CHART_DRAWS_OPTS.has(k))) return false;
  const own = new Set(ops);
  return !model.steps.some((s) => s.facts.some((f) => f.k === "layout" && own.has(f.word)));
}
/** the stage's block for a chart thing, with its drawing taken out: it keeps its place and height and leaves one slot item (id = the chart thing), which the pipeline draws the chart in */
const slotBlock = (b: StageBlock, id: string): StageBlock => ({ ...b, layout: (node, box) => { const out = b.layout(node, box); return { ...out, items: [{ k: "box", x: 0, y: 0, w: box.w, h: out.h, fill: "none", stroke: "none", r: 0, cls: SLOT, id }] }; } });
export const SLOT = "stg-chart-slot";

/** render3: a rows panel keeps its columns over the story: every panel with the same head line (and as many columns) gets
 *  the widest each column needs in any step that shows it (SPEC: one size per thing for the whole story) */
function keepColumns(steps: { panels: { block: { word: string }; node: unknown }[] }[]) {
  const groups = new Map<string, Parameters<typeof rowsNeed>[0][]>();
  for (const s of steps) for (const p of s.panels) {
    if (p.block.word !== "rows") continue;
    const t = p.node as Parameters<typeof rowsNeed>[0], key = JSON.stringify(t.head);
    if (!t.head.length) continue;
    const g = groups.get(key) ?? []; if (!g.includes(t)) g.push(t); groups.set(key, g);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const needs = g.map(rowsNeed), n = needs[0].length;
    if (needs.some((x) => x.length !== n)) continue;
    const keep = Array.from({ length: n }, (_, j) => Math.max(...needs.map((x) => x[j])));
    for (const t of g) t.keep = keep;
  }
}

type Laid = { items: Item[]; w: number; h: number; phone: boolean; columns?: boolean; /** each column became a row */ stacked?: boolean };

/** "phone: columns" does not hold at this width */
const columnsGone = (model: Model, width: number, what: string) => ({ line: model.regions[0]?.src.line ?? 0, warn: true, msg: `phone: columns: at ${width} px ${what} do not fit beside each other, so the columns stand one below another there and right and down change places; use shorter words in the boxes or on the arrows, or fewer columns` });

/** the first words of an arrow that have no place of their own beside it: numbered (chipsToKey), out of the picture, or on a card or other words */
function lostWords(items: Item[], w: number, last: number, h = Infinity): string | null {
  const chips = items.filter((it): it is Extract<Item, { k: "box" }> => it.k === "box" && it.bar?.["edge-label"] !== undefined), cards = items.filter((it): it is Extract<Item, { k: "box" }> => it.k === "box" && !!it.id && !/(^|\s)stg-(chip|pill)(\s|$)/.test(it.cls ?? "") && it.cls !== SLOT);
  const over = (a: Rect, b: Rect) => a.x + 1 < b.x + b.w && b.x + 1 < a.x + a.w && a.y + 1 < b.y + b.h && b.y + 1 < a.y + a.h;
  const lost = chips.find((c, i) => c.bar!.mark !== undefined || c.x < 0 || c.x + c.w > w || c.y + c.h > h - 1 || Array.from({ length: last }, (_, k) => k + 1).some((k) => shownAt(c, k) && (chips.some((o, j) => j !== i && shownAt(o, k) && over(c, o)) || cards.some((o) => shownAt(o, k) && over(c, o)))));
  return lost ? String(lost.bar!["edge-label"]) : null;
}

/** compile and lay out the stage for a Model at one width; problems go to the context */
export function layStage(model: Model, width: number, problem: LayoutCtx["problem"], markRoom?: Map<Id, number>, more: number | null = 0): Laid {
  const src = stageSrcOf(model);
  for (const p of src.problems ?? []) problem(p);
  return withStageBudget(newBudget(STAGE_WORK, STAGE_MEMORY), () => {
    try {
      const info: Record<string, string> = { ...src.info };
      if (model.title && info.title === undefined) info.title = model.title;
      const c = compileStage(src.head, src.steps, src.base, info, stageRoles(model));
      for (const e of c.errors) problem({ line: e.line, msg: e.msg });
      for (const e of c.warnings) problem({ line: e.line, msg: e.msg, warn: true });
      // charts the Model holds as things (bars, columns, units) are drawn by the chart system once it can
      for (const t of Object.values(model.things)) {
        const at = t.chart ? Number(t.keys.headAt) : -1;
        if (t.chart && at >= 0 && c.model.head[at] && chartReady(t.chart.kind) && chartDraws(model, t.chart, c.model.head[at].block.ops ?? [])) c.model.head[at] = { ...c.model.head[at], block: slotBlock(c.model.head[at].block, t.id) };
      }
      if (c.model.wordsStay && src.setupLines) for (const e of c.model.steps[0]?.edges ?? []) if (e.line - src.steps[0].line <= src.setupLines) e.setup = true; // an arrow of the setup outlives "clear", and so do its words
      keepColumns(c.model.steps); // render3
      if (markRoom?.size) c.model.markRoom = markRoom;
      if (more === null) c.model.phoneCols = false; else if (more) c.model.phoneGap = more;
      const plan = layoutStage(c.model, width);
      if (plan.stacked) problem(columnsGone(model, width, "the words"));
      return { items: plan.items, w: plan.w, h: plan.h, phone: !!plan.phone, ...(plan.columns ? { columns: true } : {}), ...(plan.stacked ? { stacked: true } : {}) };
    } catch (e) {
      if (e instanceof BudgetError) { problem({ line: 0, msg: "this scene is too large to lay out" }); return { items: [], w: width, h: 80, phone: false }; }
      throw e;
    }
  });
}

/** the connector items between two things (the engine asks for a line per relation; the stage drew one per step it shows in) */
const wireKey = (from: Id, to: Id) => `${from}>${to}`;

/** the width each box needs for the lines a step lights with a word (`light a.1: changed`), the word beside the line */
function marksRoom(model: Model, states: LayoutInput["states"], phone: boolean): Map<Id, number> {
  const out = new Map<Id, number>(), pad = cardPad(phone).px;
  model.steps.forEach((s, i) => { for (const f of s.facts) if (f.k === "light" && f.note) for (const id of f.ids) {
    const at = lineOf(model, states[i + 1]?.things[id.slice(0, id.lastIndexOf("."))], id); if (!at) continue;
    const words = at.line ? (states[i + 1]?.things[at.id]?.text ?? model.things[at.id].lines)[at.line - 1] : model.things[at.id].title;
    out.set(at.id, Math.max(out.get(at.id) ?? 0, atSizes(phone, () => markRoom(words, f.note!, pad))));
  } });
  return out;
}

/** "words: stay": an arrow's words are drawn in the step that says them and as long as the arrow holds them (core/held-words.ts) */
function wordsWithArrows(items: Item[], model: Model, states: LayoutInput["states"]): Item[] {
  const held = heldWords(model, states), top = (id: Id): Id => { let t = id; for (let i = 0; i < 8 && model.things[t]?.parent; i++) t = model.things[t].parent!; return t; };
  const rels = Object.values(model.relations), keyed = (wire?: string) => rels.filter((r) => wireKey(top(r.from), top(r.to)) === wire || wireKey(top(r.to), top(r.from)) === wire);
  let chip: number[] | null = null; // the steps of the chip whose words come next
  return items.map((it) => {
    if (it.k === "box" && it.bar?.["edge-label"] !== undefined && it.wire) {
      const words = String(it.bar["edge-label"]), mine = new Set(keyed(it.wire).map((r) => r.id)), on: number[] = [];
      for (let k = 1; k < Math.max(2, states.length); k++) {
        if (!shownAt(it, k)) continue;
        if ([...(held[k]?.rest ?? [])].some(([id, v]) => v === words && mine.has(id))) on.push(k);
      }
      chip = on; return { ...it, on };
    }
    if (chip && it.k === "text" && it.f === "chip") return { ...it, on: chip };
    chip = null; return it;
  });
}

export function placeLanes(input: LayoutInput, ctx: LayoutCtx): Placed {
  const { model } = input;
  const wide = Math.round(input.avail ?? ctx.width), last0 = Math.max(1, input.states.length - 1);
  const room = model.fence.phone ? marksRoom(model, input.states, ctx.phone) : undefined;
  let laid = layStage(model, wide, ctx.problem, room); // a lanes scene inside another layout lays out at the width its parent gives it
  const own = (list: Item[]) => (model.fence.words === "stay" ? wordsWithArrows(list, model, input.states) : list);
  const offTags = (list: Item[]) => wiresOffTags(list, model, input.states, ctx.phone, laid.w);
  // "phone: columns" with the columns side by side: arrows go by the boxes they name, and words stand at their own arrow (lanes/own-ways.ts)
  const asked = () => model.fence.phone === "columns" && !laid.stacked, tagsAt = (k: number) => tagsOut(laid.items, model, input.states, ctx.phone).get(k) ?? [];
  const byOwn = (all: boolean) => { const l = offTags(ownWays(own(laid.items), model, last0, laid.w)); return chipsToKey(wordsAtWay(offTags(moreOffLines(chipsOffLines(saysOffLines(chipsOffTitles(inPicture(straightHeads(l, last0), laid.w), model, last0, laid.w, laid.h), model, last0, laid.w, laid.h), model, last0, laid.w, laid.h), model, last0, laid.w, laid.h)), model, last0, laid.w, laid.h, tagsAt), model, last0, laid.w, laid.h, ctx.phone, all); };
  const settle = (all = false) => asked() ? byOwn(all) : chipsToKey(offTags(moreOffLines(chipsOffLines(saysOffLines(chipsOffTitles(straightHeads(wiresApart(offTags(own(laid.items)), model, last0), last0), model, last0, laid.w, laid.h), model, last0, laid.w, laid.h), model, last0, laid.w, laid.h), model, last0, laid.w, laid.h)), model, last0, laid.w, laid.h, ctx.phone, all); // render2: a line's words never cover a card's title; pass 19: nor sit on a line, nor under a say; pass 21: a lane's more words keep off the lines
  let items = settle();
  // "phone: columns" is a promise about the arrows: where one's words have no place beside it, the columns stand further apart, and
  // where that does not help (the boxes need the width), the phone takes its usual form
  if (laid.columns && lostWords(items, laid.w, last0, laid.h) !== null) items = settle(true); // first: another place beside the same line
  if (laid.columns && lostWords(items, laid.w, last0, laid.h) !== null) {
    for (const more of [12, 24, 36, 48]) { laid = layStage(model, wide, () => {}, room, more); if (!laid.columns) break; items = settle(); if (lostWords(items, laid.w, last0, laid.h) === null) break; }
    // no width helps: the picture keeps its columns (one map in every picture of a page), and those words are a number with a key under it
    if (!laid.columns || lostWords(items, laid.w, last0, laid.h) !== null) {
      laid = layStage(model, wide, () => {}, room); items = settle(true);
      for (const words of new Set(items.flatMap((it) => (it.k === "box" && it.bar?.mark !== undefined ? [String(it.bar["edge-label"])] : [])))) ctx.problem({ line: model.regions[0]?.src.line ?? 0, warn: true, msg: `phone: columns: at ${wide} px the words of an arrow ("${words}") have no place beside it, so they are a number there, with a key under the picture; use shorter words on the arrow or in the boxes` });
    }
  }
  if (laid.columns || model.fence.phone || model.fence.frame) items = headsOffWires(items, last0); // (only where the page asks for columns or a frame: older pages draw as they did)
  const known = new Set(Object.keys(model.things));
  // the stage draws a line to or from a card inside a card at the card that holds it, and names it by the holders
  const top = (id: Id): Id => { let t = id; for (let i = 0; i < 8; i++) { const p = model.things[t]?.parent; if (!p) break; t = p; } return t; };
  const keyOf = (r: Relation) => wireKey(top(r.from), top(r.to));
  const relPairs = new Set(Object.values(model.relations).map(keyOf));
  /** a connector the engine draws itself, through `routes` (the relation exists in the Model) */
  const routed = (it: Item) => it.k === "path" && isWire(it) && relPairs.has(it.id!);
  const last = Math.max(1, input.states.length - 1);
  const stepOf = (k: number) => Math.min(Math.max(k, 1), last);

  const geo = cardGeos(items, model);
  const cs = cardSteps(model);
  // the card boxes: one rect per thing per step, in the stage's own coordinates; a pill sits in its slot of the card it is in
  const rectCache = new Map<number, Record<Id, Rect>>();
  const at = (step: number): Record<Id, Rect> => {
    const k = stepOf(step);
    let hit = rectCache.get(step); if (hit) return hit;
    hit = {};
    for (const it of items) {
      if (it.k !== "box" || !it.id || !shownAt(it, k)) continue;
      const id = idOfBox(it.id)!;
      if (known.has(id)) hit[id] = { x: it.x, y: it.y, w: it.w, h: it.h };
    }
    for (const id of model.order) { const r = pillRect(model, geo, id, input.states[step]?.things[id]); if (r) hit[id] = r; }
    rectCache.set(step, hit);
    return hit;
  };

  // the decor at a step: the lanes' own drawing. A chip of the lanes' own words (a line's words, a say, an `inside` chip)
  // and its words are `eng-top`: drawn over the cards and the lines, as the stage drew them (a line's words sit on it)
  const focused = input.states.some((s) => !!s?.focusOn?.length); // the renderer needs to know whose words a chip holds
  const decorCache = new Map<number, Prim[]>();
  const decor = (step: number): Prim[] => {
    const k = stepOf(step), key = step === 0 ? 0 : k;
    const hit = decorCache.get(key); if (hit) return hit;
    const out: Prim[] = [];
    const cards = cardItems(items, model, k); // drawn from the Model by `draw`
    let chip = false; // the words right after a chip box, line after line, are the chip's
    const hush = new Set(Object.values(model.relations).filter((r) => input.states[step]?.relations[r.id]?.quiet).map(keyOf)); // a quiet line's words are not lit
    items.forEach((it, i) => {
      if (!shownAt(it, k) || routed(it) || cards.has(i) || (it.k === "box" && it.cls === SLOT)) { chip = false; return; }
      const onTop = (it.k === "box" && it.cls === "stg-chip") || (chip && it.k === "text" && it.f === "chip");
      const wire = focused && it.wire ? { wire: it.wire } : {};
      chip = onTop; // every line of a chip's words (a say wraps to two or three) goes with its chip
      // the setup (step 0) is the first step without its lights and dims
      if (it.k === "box" && it.bar?.placed === 2) out.push({ k: "rect", key: `i${i}:ground`, rect: { x: it.x, y: it.y, w: it.w, h: it.h }, fill: "faint", r: it.r, cls: "eng-chip-ground eng-top" }); // words on their own arrow: it never shows through them, also when they are quiet
      for (const p of itemPrims(step === 0 ? { ...it, hot: [], dim: [] } as Item : it.wire && hush.has(it.wire) ? { ...it, hot: [] } as Item : it, i, k)) out.push(onTop ? { ...p, ...wire, cls: p.cls ? `${p.cls} eng-top` : "eng-top" } as Prim : { ...p, ...wire } as Prim);
    });
    decorCache.set(key, out);
    return out;
  };

  const routes = (step: number, rel: Relation, _a: Rect, _b: Rect): string | null => {
    const k = stepOf(step), id = keyOf(rel);
    const cands = items.filter((x) => x.k === "path" && x.id === id && isWire(x) && shownAt(x, k)) as Extract<Item, { k: "path" }>[];
    if (!cands.length) return null;
    const mine = cands.find((x) => x.ends?.[0] === rel.from && x.ends[1] === rel.to) ?? cands.find((x) => x.ends?.[0] === rel.to && x.ends[1] === rel.from); // ("phone: columns": a line knows its own boxes)
    if (mine) return pathD(mine.ends![0] === rel.from ? mine.pts : [...mine.pts].reverse(), mine.curve);
    // two relations that share holders share a name: the n-th relation drawn in this step takes the n-th line
    const mates = Object.values(model.relations).filter((r) => keyOf(r) === id && input.states[step]?.relations[r.id]?.visible !== false);
    const n = Math.max(0, mates.findIndex((r) => r.id === rel.id));
    const j = Math.min(n, cands.length - 1), it = cands[j];
    // more relations than the stage drew lines (the stage draws one line for a pair and its reverse, `bc -> oc` then
    // `oc -> bc`): a later one shares the line of the relation that took it, run backwards when it goes the other way,
    // so what it carries travels from its own source
    const owner = n > j ? mates[j] : null;
    const back = !!owner && owner.from === rel.to && owner.to === rel.from && owner.from !== owner.to;
    return pathD(back ? [...it.pts].reverse() : it.pts, it.curve);
  };

  // a card at a step: from the Model and the core's state, in the rect the stage gave it
  const width = laid.w;
  const tagSpot = tagSlider(items, model, last); // router pass: a tag never on a line
  // router pass: a tag with no free spot on its card's edge takes a number after the line words' numbers (found once,
  // step by step in card order, so the numbers are the same however the frames are asked for)
  const tagN = new Map<Id, number>(), tagKey = new Map<number, { n: number; s: string }[]>();
  atSizes(ctx.phone, () => {
    let n = Math.max(0, ...items.map((it) => (it.k === "box" && typeof it.bar?.mark === "number" ? it.bar.mark : 0)));
    for (let k = 1; k <= last; k++) { const rs = at(k);
      for (const id of model.order) { const t = model.things[id], st = input.states[k]?.things[id]; if (!t || !st?.is || !rs[id]) continue;
        let hit = false;
        cardPrims(t, st, rs[id], { model, step: k, cs: cs[k] ?? cs[cs.length - 1], phone: ctx.phone, look: model.look, width, geo, tagSpot, tagMark: () => 1, tagMiss: () => { hit = true; } });
        if (!hit) continue;
        if (!tagN.has(id)) tagN.set(id, ++n);
        (tagKey.get(k) ?? tagKey.set(k, []).get(k)!).push({ n: tagN.get(id)!, s: `${t.title}: ${st.is}` });
      } }
  });
  const tagMark = (id: Id, step: number) => (tagKey.get(stepOf(step))?.some((e) => e.n === tagN.get(id)) ? tagN.get(id) : undefined);
  const draw = (step: number, id: Id, rect: Rect, st: ThingState): Prim[] | null => {
    const t = model.things[id]; if (!t) return null;
    return cardPrims(t, st, rect, { model, step, cs: cs[step] ?? cs[cs.length - 1], phone: ctx.phone, look: model.look, width, geo, tagSpot, tagMark });
  };
  // `words: "own"`: the stage's chips for a line's words are in the decor (placed in the lane gaps, never on a card), so the renderer adds none
  // router pass: the numbered key of the chips that had no free spot by their line (lanes/chips.ts chipsToKey)
  const keys = new Map<number, ReturnType<typeof keyAt>>();
  const key = (step: number) => { const k = stepOf(step); let hit = keys.get(k); if (!hit) { hit = [...keyAt(items, k), ...(tagKey.get(k) ?? [])].sort((a, b) => a.n - b.n); keys.set(k, hit); } return hit; };
  return { w: laid.w, h: laid.h, at, decor, routes, draw, words: "own", key };
}

export const Lanes: LayoutPlugin = {
  name: "lanes",
  // words only the lanes layout reads (the composed stage's pills, badges, keys, marks and light notes)
  // eng-migrate2: and the card words lanes/words.ts reads (a format 12 lanes scene writes them: `dashed id [off]`, `fill id key: v` ...),
  // and the step panels (`card`, `calc`, `rows` ...): a lanes scene draws them through the stage it hosts, as the composed stage did
  words: { setup: [], step: ["key", "mark", "beside", "cut", "inside", "title", "dashed", "cross", "fill", "state-tone", ...PANEL_WORDS] },
  place: placeLanes,
  llm: lanesLlm, // llm3: the hosted stage's blocks, key and lanes-only card words (lanes/llm.ts)
};

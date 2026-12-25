import { layoutSankey, type LNode, type SankeyLayout } from "./layout";
import type { SankeySpec } from "./part";

export type Measure = (text: string) => number;
/** `lead`: a thin line from the label down to its node (top-to-bottom layout), drawn when the label does not sit right over it */
export type Label = { x: number; y: number; w: number; h: number; lines: string[]; lead?: { x: number; y0: number; y1: number } };
const gap = 4, lineHeight = 16;
/** how near a line may pass another name (real text is a little wider or narrower than the measure) */
const NEAR = 4;
/** the last-resort plan packs closer: a line passes 3 px from a name, and a name has 3 px of air each side */
const TREE_LEVELS = [{ near: 4, pad: 6 }, { near: 2.5, pad: 4 }, { near: 2, pad: 2 }, { near: 2, pad: 0 }] as const;
/** the clearance a line must keep from every name, whatever the plan: the hard rule the last check holds every plan to */
const MARGIN = 2;
/** how many stretches a last-resort plan may weigh before it is given up for the next plan (about 20 ms) */
const WORK_LIMIT = 2500;
/** Wrap at spaces, keeping every word intact, including a word wider than the requested room. */
export function labelLines(text: string, room: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.length - 1;
    if (last >= 0 && measure(lines[last] + " " + word) <= room) lines[last] += " " + word;
    else lines.push(word);
  }
  return lines.length ? lines : [""];
}
/** Like labelLines, but a word wider than the room is broken by letters, so every line fits (the last-resort plan, where room is what is left between two lines) */
function labelLinesFit(text: string, room: number, measure: Measure): string[] {
  const lines: string[] = [];
  const put = (word: string): void => {
    const last = lines.length - 1;
    if (last >= 0 && measure(lines[last] + " " + word) <= room) { lines[last] += " " + word; return; }
    if (measure(word) <= room) { lines.push(word); return; }
    let rest = word;
    while (rest) { let n = rest.length; while (n > 1 && measure(rest.slice(0, n)) > room) n--; lines.push(rest.slice(0, n)); rest = rest.slice(n); }
  };
  for (const word of text.split(/\s+/).filter(Boolean)) put(word);
  return lines.length ? lines : [""];
}
/** the names that had a word broken by letters (a plan weighs such a name heavily: a word is cut only when nothing else fits) */
const broken = new WeakSet<Label>();
function sizeFit(text: string, room: number, measure: Measure, pad: number): Label {
  const lines = labelLinesFit(text, room - pad, measure);
  const label = { x: 0, y: 0, w: Math.ceil(lines.reduce((w, line) => Math.max(w, measure(line)), 0)) + pad, h: lines.length * lineHeight + 4, lines };
  if (lines.join(" ") !== text.split(/\s+/).filter(Boolean).join(" ")) broken.add(label);
  return label;
}
function size(text: string, room: number, measure: Measure): Label {
  const lines = labelLines(text, room - 8, measure);
  return { x: 0, y: 0, w: Math.ceil(lines.reduce((w, line) => Math.max(w, measure(line)), 0)) + 8, h: lines.length * lineHeight + 4, lines };
}
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi));
function columns(nodes: LNode[], vertical: boolean): LNode[][] {
  const groups = new Map<number, LNode[]>();
  for (const n of nodes) {
    const key = Math.round(vertical ? n.y : n.x);
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  return [...groups.values()];
}
/** Tests set `strict`: a plan with a fault then throws, so no test passes on a plan that has one. */
export const planChecks = { strict: false };
type Planned = { layout: SankeyLayout; labels: Map<string, Label> };
const planned = new WeakMap<SankeySpec, WeakMap<Measure, Map<string, Planned>>>();
/** Labels are planned for every state together: revealing a flow never moves a persistent label. A plan is kept for its width (per drawing and
 *  measure), so a window that goes back to a width it has had, or a re-render at the same width, asks for no new plan. */
export function labelledLayout(spec: SankeySpec, availableWidth: number, measure: Measure, force: 0 | 1 | 2 | 3 | 4 = 0): Planned {
  let byMeasure = planned.get(spec);
  if (!byMeasure) planned.set(spec, (byMeasure = new WeakMap()));
  let byWidth = byMeasure.get(measure);
  if (!byWidth) byMeasure.set(measure, (byWidth = new Map()));
  const key = availableWidth + "|" + force;
  let made = byWidth.get(key);
  if (!made) { made = planLabels(spec, availableWidth, measure, force); if (byWidth.size > 64) byWidth.clear(); byWidth.set(key, made); }
  return made;
}
function planLabels(spec: SankeySpec, availableWidth: number, measure: Measure, force: 0 | 1 | 2 | 3 | 4 = 0): { layout: SankeyLayout; labels: Map<string, Label> } {
  let longestWord = 0;
  for (const n of spec.nodes) for (const word of n.label.split(/\s+/)) longestWord = Math.max(longestWord, measure(word));
  const width = Math.max(availableWidth, Math.ceil(longestWord) + 24);
  const probe = layoutSankey(spec, width, 320, false);
  const vertical = availableWidth < 520 && (probe.columns > 3 || (probe.columns > 2 && spec.nodes.some(n => measure(n.label) > width * .22)));
  const groups = columns(probe.nodes, false);
  const maxCol = Math.max(1, ...groups.map(g => g.length));
  const labels = new Map<string, Label>();
  if (!vertical) {
    const room = Math.max(longestWord + 8, Math.min(width * .3 - 12, width / (probe.columns + 1) - 20));
    for (const n of probe.nodes) labels.set(n.id, size(n.label, room, measure));
    const firstX = Math.min(...probe.nodes.map(n => n.x)), lastX = Math.max(...probe.nodes.map(n => n.x));
    const margin = (x: number) => Math.max(0, ...probe.nodes.filter(n => Math.abs(n.x - x) < 1).map(n => labels.get(n.id)!.w)) + 10;
    const l = margin(firstX), r = margin(lastX);
    const middle = probe.nodes.filter(n => n.x > firstX + 1 && n.x < lastX - 1);
    const pitch = Math.max(40, ...middle.map(n => labels.get(n.id)!.w + 24));
    const drawWidth = Math.max(width, l + r + 80, l + r + 14 + (probe.columns - 1) * pitch);
    const height = Math.max(320, Math.min(560, maxCol * 40 + 60), ...groups.map(g => g.reduce((h, n) => h + labels.get(n.id)!.h + gap, 8)));
    const layout = layoutSankey(spec, drawWidth, height, false, 14, 14, { l, r });
    for (const group of columns(layout.nodes, false)) {
      group.sort((a, b) => a.y - b.y);
      let bottom = gap;
      for (const n of group) {
        const p = labels.get(n.id)!;
        p.x = clamp(n.x === l ? n.x - p.w - 6 : n.x + n.w + 6, gap, drawWidth - p.w - gap);
        p.y = Math.max(bottom, clamp(n.y + n.h / 2 - p.h / 2, gap, height - p.h - gap));
        bottom = p.y + p.h + gap;
      }
      let top = height - gap;
      for (const n of [...group].reverse()) {
        const p = labels.get(n.id)!;
        p.y = Math.min(p.y, top - p.h);
        top = p.y - gap;
      }
    }
    return { layout, labels };
  }
  // Above each node row, pack full labels into shelves. Actual coordinates group justified sinks correctly. The labels are planned at a widest
  // width (`cap`); when a line from a name to its node still crosses another name after every move, the same plan is made again with narrower
  // names (they wrap to more lines), down to the width of the longest word, and the plan with no crossing is kept.
  // `tree`: the plan that cannot cross. A row's names are planned over stretches of the row: a stretch is the room between two lines already
  // fixed (or the picture's edge). A stretch is either flat (all its names side by side on the first shelf, each over its own node, moved only
  // as far as the others need) or has one name on top: that name's line runs straight down, so the names under it lie left of the line or
  // right of it, each side a stretch of its own. The plan with the least height is taken (the top name is any of the stretch, or, for the
  // sure plan, one of its two ends, which always leaves every name room). A name sits one shelf above the highest of the names under it, and
  // names of different stretches share a shelf. A word wider than its room breaks by letters.
  const treePlan = (row: LNode[], cap: number, ends: boolean, multi: boolean, lvl: 0 | 1 | 2 | 3): Map<string, { p: Label; shelf: number; lx: number }> => {
    const { near, pad } = TREE_LEVELS[lvl];
    const nodes = [...row].sort((p, q) => p.x - q.x), m = nodes.length, cx = nodes.map(n => n.x + n.w / 2);
    // a name's size at a room is asked for again and again: kept (shared, never changed: a name's place is kept beside it)
    const sizes = new Map<number, Label>();
    const fit = (k: number, room0: number): Label => {
      const room = room0 >= 24 ? Math.floor(room0 / 4) * 4 : Math.floor(room0), key = k * 4096 + room;
      let p = sizes.get(key);
      if (!p) { p = sizeFit(nodes[k].label, room, measure, pad); sizes.set(key, p); }
      return p;
    };
    // a line may meet its node anywhere over the node's width (a tiny node has just its middle)
    const spanA = nodes.map((n, k) => (n.w >= 4 ? n.x + 1.5 : cx[k])), spanB = nodes.map((n, k) => (n.w >= 4 ? n.x + n.w - 1.5 : cx[k]));
    type Item = { k: number; p: Label; x: number; lx: number };
    // all the names of a stretch side by side on the first shelf: each overlaps its own node, and is moved only as far as the others need. The
    // names may wrap narrower than the stretch, so that more of them fit: the widest room that fits wins.
    const flatAt = (i: number, j: number, lo: number, hi: number, room: number): { items: Item[]; cost: number } | null => {
      const items: Item[] = [];
      let need = gap * (j - i), cut = 0;
      for (let k = i; k <= j; k++) { const p = fit(k, room); need += p.w; if (broken.has(p)) cut += 300; items.push({ k, p, x: 0, lx: cx[k] }); }
      if (need > hi - lo + 0.01) return null;
      let right = lo - gap;
      for (const it of items) { it.x = Math.max(right + gap, cx[it.k] - it.p.w / 2); right = it.x + it.p.w; }
      let left = hi + gap, cost = 0;
      for (let q = items.length - 1; q >= 0; q--) { const it = items[q]; it.x = Math.min(it.x, left - gap - it.p.w); left = it.x; if (it.p.h > cost) cost = it.p.h; }
      for (let q = 0; q < items.length; q++) {
        const it = items[q], x0 = Math.max(spanA[it.k], it.x), x1 = Math.min(spanB[it.k], it.x + it.p.w);
        if (x0 > x1 || it.x < lo - 0.01 || it.x + it.p.w > hi + 0.01 || (q > 0 && it.x < items[q - 1].x + items[q - 1].p.w + gap - 0.01)) return null;
        it.lx = clamp(cx[it.k], x0, x1);
      }
      return { items, cost: cost + gap + cut };
    };
    const ROOMS = multi ? [120, 96, 78, 64, 52, 42] : [];
    const flat = (i: number, j: number, lo: number, hi: number) => {
      let best: { items: Item[]; cost: number } | null = null;
      const widest = Math.min(cap, hi - lo - 1);
      const one0 = flatAt(i, j, lo, hi, widest);
      if (one0) best = one0;
      for (const room of ROOMS) {
        if (room >= widest) continue;
        const one = flatAt(i, j, lo, hi, room);
        if (one && (!best || one.cost < best.cost - 0.01)) best = one;
      }
      return best;
    };
    type Plan = { cost: number; flat?: Item[]; top?: { k: number; p: Label; x: number; lx: number; left: Plan; right: Plan } };
    const memo = new Map<number, Plan>();
    let work = 0; // the plan's steps: past WORK_LIMIT the plan is given up (the same limit for the same input, whatever the machine)
    const plan = (i: number, j: number, lo: number, hi: number): Plan => {
      if (i > j) return { cost: 0 };
      if (++work > WORK_LIMIT) return { cost: Infinity };
      const key = ((i * 64 + j) * 8192 + Math.round(lo * 8)) * 8192 + Math.round(hi * 8), seen = memo.get(key);
      if (seen) return seen;
      let best: Plan = { cost: Infinity };
      const fl = flat(i, j, lo, hi);
      if (fl) best = { cost: fl.cost, flat: fl.items };
      else for (let q = ends ? 0 : i; q <= (ends ? 1 : j); q++) {
        const k = ends ? (q === 0 ? i : j) : q;
        if (ends && q === 1 && j === i) break;
        const p = fit(k, Math.min(cap, hi - lo - 1));
        for (let c = 0; c < 3; c++) {
          // the line meets the node at its middle (c 0) or at either end of its width (c 1, 2; a node of the whole row's middle needs no more)
          const lx = clamp(c === 0 ? cx[k] : c === 1 ? spanA[k] : spanB[k], lo, hi);
          if (c > 0 && lx === clamp(cx[k], lo, hi)) continue;
          // the name holds its line (inside its width), and lies inside the stretch
          const x0 = Math.max(lo, lx - p.w), x1 = Math.min(hi - p.w, lx);
          if (x0 > x1 + 0.01 || p.w > hi - lo + 0.01) continue;
          const px = clamp(cx[k] - p.w / 2, x0, x1), left = plan(i, k - 1, lo, Math.min(hi, lx - near - 1)), right = plan(k + 1, j, Math.max(lo, lx + near + 1), hi), cost = p.h + gap + (broken.has(p) ? 300 : 0) + Math.max(left.cost, right.cost);
          if (cost < best.cost - 0.01 || (cost <= best.cost + 0.01 && best.top && measure(nodes[k].label) > measure(nodes[best.top.k].label))) best = { cost, top: { k, p, x: px, lx, left, right } };
        }
      }
      memo.set(key, best);
      return best;
    };
    const out = new Map<string, { p: Label; shelf: number; lx: number }>();
    const emit = (pl: Plan): number => {
      if (pl.flat) { for (const it of pl.flat) out.set(nodes[it.k].id, { p: { ...it.p, x: it.x }, shelf: 0, lx: it.lx }); return 0; }
      if (!pl.top) return -1;
      const below = Math.max(emit(pl.top.left), emit(pl.top.right));
      out.set(nodes[pl.top.k].id, { p: { ...pl.top.p, x: pl.top.x }, shelf: below + 1, lx: pl.top.lx });
      return below + 1;
    };
    emit(plan(0, m - 1, 0, width));
    if (out.size < m) out.clear(); // no plan fits this row: the caller drops the attempt
    return out;
  };
  // The last check, on any plan: lines that meet a name (MARGIN px or less), lines on one spot, names on names. It does not trust the plan.
  const crossesName = (a: Label, b: Label): boolean => !!a.lead && !(b.y + b.h <= a.lead.y0 || b.y >= a.lead.y1 || a.lead.x < b.x - MARGIN || a.lead.x > b.x + b.w + MARGIN);
  const validate = (all: Map<string, Label>): number => {
    let bad = 0;
    const list = [...all.entries()];
    for (const [id, a] of list) for (const [o, b] of list) {
      if (o <= id) { if (o !== id && crossesName(a, b)) bad++; continue; }
      if (crossesName(a, b)) bad++;
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) bad++;
      if (a.lead && b.lead && Math.abs(a.lead.x - b.lead.x) < 2 && a.lead.y0 < b.lead.y1 && b.lead.y0 < a.lead.y1) bad++;
    }
    return bad;
  };
  // The terminal plan, with no fault by construction and in O(n) steps: every name on a shelf of its own, above its row (the leftmost nearest),
  // centred on its node; a name keeps a straight line to its node when that line meets no name and sits on no other line (taken nearest shelf
  // first), and has none otherwise. No two names meet (their shelves differ), and no line is kept that meets one. For a flow so crowded that
  // nothing else fits (dozens of outcomes in a phone's width), where every other plan has run out.
  const terminal = (): { layout: SankeyLayout; labels: Map<string, Label>; bad: number } => {
    const labels = new Map<string, Label>();
    const provisional = layoutSankey(spec, width, Math.max(360, probe.columns * 96), true, 14, 14);
    const rows = columns(provisional.nodes, true).map(row => {
      const sorted = [...row].sort((p, q) => p.x - q.x);
      let total = 0;
      const plans = sorted.map((n, shelf) => { const p = size(n.label, Math.max(longestWord + 8, Math.min(200, width - 2 * gap)), measure); labels.set(n.id, p); total += p.h + gap; return { id: n.id, shelf }; });
      return { plans, height: total };
    });
    const band = Math.max(...rows.map(r => r.height));
    const layout = layoutSankey(spec, width, Math.max(360, probe.columns * (band + 38)), true, 14, 14, { l: 0, r: 0, t: band + gap, b: 8 });
    const byId = new Map(layout.nodes.map(n => [n.id, n]));
    for (const row of rows) {
      let used = 0; // (the shelves' heights, summed from the nearest to the node row)
      for (const { id } of row.plans) {
        const n = byId.get(id)!, p = labels.get(id)!;
        used += p.h + gap;
        p.x = clamp(n.x + n.w / 2 - p.w / 2, gap, width - p.w - gap);
        p.y = n.y - used;
      }
      for (const { id } of row.plans) {
        const n = byId.get(id)!, p = labels.get(id)!, cx = n.x + n.w / 2;
        if (!(p.y + p.h + gap + 2 < n.y || cx < p.x + 6 || cx > p.x + p.w - 6 || n.w < 16)) continue;
        const lead = { x: clamp(cx, p.x, p.x + p.w), y0: p.y + p.h, y1: n.y };
        const clear = [...labels].every(([o, b]) => o === id || !crossesName({ ...p, lead }, b)) && [...labels.values()].every(b => b === p || !b.lead || Math.abs(b.lead.x - lead.x) >= 2 || b.lead.y0 >= lead.y1 || lead.y0 >= b.lead.y1);
        if (clear) p.lead = lead;
      }
    }
    return { layout, labels, bad: validate(labels) };
  };
  const attempt = (cap: number, tree: 0 | 1 | 2 | 3 | 4 = 0, lvl: 0 | 1 | 2 | 3 = 0, repair = true): { layout: SankeyLayout; labels: Map<string, Label>; bad: number } => {
  const labels = new Map<string, Label>();
  let bad = 0;
  const provisional = layoutSankey(spec, width, Math.max(360, probe.columns * 96), true, 14, 14);
  let broken = false;
  const rowPlans = columns(provisional.nodes, true).map(row => {
    const shelves: { right: number; height: number }[] = [];
    if (tree) {
      const tp = treePlan(row, cap, tree >= 3, tree % 2 === 1, lvl);
      if (!tp.size) broken = true;
      const plans = [...tp].map(([id, e]) => { labels.set(id, e.p); while (shelves.length <= e.shelf) shelves.push({ right: 0, height: 0 }); shelves[e.shelf].height = Math.max(shelves[e.shelf].height, e.p.h); return { id, shelf: e.shelf }; });
      return { plans, shelves, height: shelves.reduce((h, s) => h + s.height + gap, 0) };
    }
    const plans = row.sort((a, b) => a.x - b.x).map(n => {
      const p = size(n.label, Math.max(longestWord + 8, Math.min(cap, width / Math.min(row.length, 2) - 12)), measure);
      p.x = clamp(n.x + n.w / 2 - p.w / 2, gap, width - p.w - gap);
      let shelf = shelves.findIndex(s => s.right + gap <= p.x);
      if (shelf < 0) { shelf = shelves.length; shelves.push({ right: 0, height: 0 }); }
      shelves[shelf].right = p.x + p.w;
      shelves[shelf].height = Math.max(shelves[shelf].height, p.h);
      labels.set(n.id, p);
      return { id: n.id, shelf };
    });
    return { plans, shelves, height: shelves.reduce((h, s) => h + s.height + gap, 0) };
  });
  if (broken) return { layout: provisional, labels, bad: 1e9 };
  const band = Math.max(...rowPlans.map(r => r.height));
  const height = Math.max(360, probe.columns * (band + 38));
  const layout = layoutSankey(spec, width, height, true, 14, 14, { l: 0, r: 0, t: band + gap, b: 8 });
  const byId = new Map(layout.nodes.map(n => [n.id, n]));
  for (const row of rowPlans) {
    for (const plan of row.plans) {
      const n = byId.get(plan.id)!, p = labels.get(plan.id)!;
      p.x = clamp(n.x + n.w / 2 - p.w / 2, gap, width - p.w - gap);
      p.y = n.y - gap - row.shelves.slice(0, plan.shelf + 1).reduce((h, s) => h + s.height + gap, 0) + gap;
    }
    // A label that sits on a higher shelf, or off to one side of its node, is tied to it by a thin line, so no label can be read
    // as the name of the node beside it. The line must not cross another label of the row: that label moves aside (left of
    // the line, else right of it) when it has room.
    const ids = row.plans.map(plan => plan.id);
    const needsLead = (id: string) => { const n = byId.get(id)!, p = labels.get(id)!, cx = n.x + n.w / 2; return p.y + p.h + gap + 2 < n.y || cx < p.x + 6 || cx > p.x + p.w - 6; };
    if (tree) {
      // the last resort: the names sit where the tree put them (on the final nodes), every line runs straight down from its name's own
      // stretch; what is counted is every line that still meets a name, or sits on another line
      const t = treePlan(ids.map(id => byId.get(id)!), cap, tree >= 3, tree % 2 === 1, lvl);
      for (const id of ids) { const p = labels.get(id)!, q = t.get(id)!.p; p.x = q.x; p.w = q.w; }
      const lxOf = (id: string) => t.get(id)!.lx;
      for (const id of ids) { const n = byId.get(id)!, p = labels.get(id)!; if (needsLead(id) || n.w < 16) p.lead = { x: lxOf(id), y0: p.y + p.h, y1: n.y }; }
      for (const id of ids) {
        const a = labels.get(id)!;
        if (!a.lead) continue;
        for (const o of ids) { const b = labels.get(o)!; if (o !== id && !(b.y + b.h <= a.lead.y0 || b.y >= a.lead.y1 || a.lead.x < b.x - TREE_LEVELS[lvl].near || a.lead.x > b.x + b.w + TREE_LEVELS[lvl].near)) bad++; if (o > id && b.lead && Math.abs(a.lead.x - b.lead.x) < 2 && a.lead.y0 < b.lead.y1 && b.lead.y0 < a.lead.y1) bad++; }
      }
      continue;
    }
    // Where the line meets the label: over the node's own width, as near its middle as it can be, and clear of every label that sits
    // between this one and the node (a lower shelf), so the line never crosses another name.
    const leadX = (id: string): number => {
      const n = byId.get(id)!, p = labels.get(id)!, cx = n.x + n.w / 2;
      const between = ids.filter(o => o !== id).map(o => labels.get(o)!).filter(b => b.y + b.h > p.y + p.h && b.y < n.y);
      const lo = Math.max(n.x + 1, p.x + 3), hi = Math.min(n.x + n.w - 1, p.x + p.w - 3);
      if (lo > hi) return clamp(cx, p.x + 3, p.x + p.w - 3);
      const free = (x: number) => between.every(b => x < b.x - NEAR || x > b.x + b.w + NEAR);
      const cands = [cx, ...between.flatMap(b => [b.x - NEAR - 1, b.x + b.w + NEAR + 1])].map(x => clamp(x, lo, hi)).sort((a, b) => Math.abs(a - cx) - Math.abs(b - cx));
      return cands.find(free) ?? clamp(cx, p.x + 3, p.x + p.w - 3);
    };
    for (const id of ids) {
      const n = byId.get(id)!, p = labels.get(id)!;
      if (needsLead(id)) p.lead = { x: leadX(id), y0: p.y + p.h, y1: n.y };
    }
    const mid = (a: Label, b: Label) => a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    // every label's line again, now that the labels have settled (a label moved aside may need one, or another place for its line); the
    // number of lines that still cross a label of the row is returned
    const settle = (): number => {
      let bad = 0;
      for (const id of ids) {
        const n = byId.get(id)!, p = labels.get(id)!;
        p.lead = needsLead(id) ? { x: leadX(id), y0: p.y + p.h, y1: n.y } : undefined;
        if (!p.lead) delete p.lead;
      }
      for (const id of ids) {
        const a = labels.get(id)!;
        if (a.lead) for (const o of ids) { const b = labels.get(o)!; if (o !== id && !(b.y + b.h <= a.lead.y0 || b.y >= a.lead.y1 || a.lead.x < b.x - NEAR || a.lead.x > b.x + b.w + NEAR)) bad++; }
      }
      return bad;
    };
    // A line with no clear place over its node: the labels in its way slide sideways (and push the labels beside them) until it is free.
    // no label of the drawing may touch another label or a node bar (checked after every move)
    const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const sound = (): boolean => ids.every(o => { const l = labels.get(o)!; return layout.nodes.every(m => !hit(l, { x: m.x, y: m.y, w: Math.max(m.w, 2), h: Math.max(m.h, 2) })) && [...labels].every(([q, c]) => q === o || !hit(l, c)); });
    const snap = () => ids.map(o => ({ x: labels.get(o)!.x, y: labels.get(o)!.y }));
    const restore = (ps: { x: number; y: number }[]) => ids.forEach((o, i) => { labels.get(o)!.x = ps[i].x; labels.get(o)!.y = ps[i].y; });
    const pushTo = (id: string, x: number, dir: number, seen = new Set<string>()): boolean => {
      const b = labels.get(id)!;
      const nb = byId.get(id)!;
      // a label always keeps some of its width over its own node, so its line can reach the node
      if (seen.has(id) || x < gap || x + b.w > width - gap || x + 3 > nb.x + nb.w - 1 || x + b.w - 3 < nb.x + 1) return false;
      seen.add(id); b.x = x;
      for (const o of ids) {
        const c = labels.get(o)!;
        if (o === id || mid(c, b)) continue;
        if (!pushTo(o, dir < 0 ? x - gap - c.w : x + b.w + gap, dir, seen)) return false;
      }
      return true;
    };
    for (let pass = 0; repair && pass < 6 && settle() > 0; pass++) {
      let moved = false;
      for (const id of ids) {
        const n = byId.get(id)!, a = labels.get(id)!;
        if (!a.lead || moved) continue;
        const lo = Math.max(n.x + 1, a.x + 3), hi = Math.min(n.x + n.w - 1, a.x + a.w - 3);
        for (const other of ids) {
          const b = labels.get(other)!;
          // (a label between this one and its node, whether or not the line now chosen touches it: the line took the nearest spot there was)
          if (!a.lead) break;
          if (other === id || b.y + b.h <= a.lead.y0 || b.y >= a.lead.y1 || moved) continue;
          const before = settle(), keep = snap();
          // as it is, then with the two labels' shelves swapped (the line then runs over the free shelf), the other label sliding aside
          for (const swap of [false, true]) {
            if (swap) {
              if (Math.abs(a.h - b.h) > 0.5) break;
              const ya = a.y; a.y = b.y; b.y = ya;
              // the labels now sharing a shelf with a swapped one slide away from it
              const clear = (id: string): boolean => {
                const L = labels.get(id)!;
                for (const o of ids) {
                  const c = labels.get(o)!;
                  if (o === id || mid(c, L)) continue;
                  const dir = c.x + c.w / 2 < L.x + L.w / 2 ? -1 : 1;
                  if (!pushTo(o, dir < 0 ? L.x - gap - c.w : L.x + L.w + gap, dir, new Set([id]))) return false;
                }
                return true;
              };
              if (!(clear(id) && clear(other)) || !ids.every(o => ids.every(q => o === q || mid(labels.get(o)!, labels.get(q)!)))) { restore(keep); break; }
            }
            // the label whose line is in question is the first one, or (swapped) the other; the one in its way slides
            const own = swap ? other : id, mov = swap ? id : other, nOwn = byId.get(own)!, lOwn = labels.get(own)!, M = labels.get(mov)!;
            const lo2 = Math.max(nOwn.x + 1, lOwn.x + 3), hi2 = Math.min(nOwn.x + nOwn.w - 1, lOwn.x + lOwn.w - 3);
            for (const x of [lo2 - NEAR - 1 - M.w, hi2 + NEAR + 1, nOwn.x - NEAR - 1 - M.w, nOwn.x + nOwn.w + NEAR + 1]) {
              if (pushTo(mov, x, x < M.x ? -1 : 1) && sound() && settle() < before) { moved = true; break; }
              const at = snap(); restore(at.map((p, i) => (swap ? { x: keep[i].x, y: p.y } : keep[i])));
            }
            if (moved) break;
            restore(keep);
          }
          settle();
        }
      }
      if (!moved) break;
    }
    bad += settle();
    // two lines on one spot, one over the other, read as one
    const led = ids.map(o => ({ id: o, l: labels.get(o)!.lead })).filter((q): q is { id: string; l: { x: number; y0: number; y1: number } } => !!q.l);
    for (let i = 0; i < led.length; i++) for (let j = i + 1; j < led.length; j++) if (Math.abs(led[i].l.x - led[j].l.x) < 2 && led[i].l.y0 < led[j].l.y1 && led[j].l.y0 < led[i].l.y1) bad++;
  }
  return { layout, labels, bad: (tree ? 0 : bad) + validate(labels) };
  };
  // The plans, in a fixed order, so the work is the same for the same input. First the 0.10.0 packing (names on shelves above the nodes, a line
  // for a name away from its node, no repair): the look Kirin asked for, at the speed it had. If the last check finds no fault in it, that is the
  // plan. Otherwise the plans that cannot cross are made, the two likeliest first (the packing's repair is the dearest and comes last), and the
  // zero-fault one with the least height wins; when neither has no fault, the sure plans follow (a name at each end in turn, with less and
  // less air round the names). A plan is never returned with a line dropped: the plan with the fewest faults is the last word.
  let best = force ? attempt(200, force) : attempt(200, 0, 0, false);
  const consider = (next: { layout: SankeyLayout; labels: Map<string, Label>; bad: number }) => { if (next.bad < best.bad || (next.bad === best.bad && next.layout.height < best.layout.height)) best = next; };
  // The next plan is made while the one in hand has a fault, or (a drawing of up to 12 nodes, where plans are cheap) is taller than the 0.10.0
  // packing was: the likeliest plans first, the packing's repair (the dearest) after them.
  const was = best.layout.height, small = spec.nodes.length <= 12;
  const more = () => best.bad > 0 || (small && best.layout.height > was);
  const big = spec.nodes.length > 24; // (dozens of outcomes: the likeliest stretch plan, then the terminal plan)
  if (more()) for (const mode of (big ? [3] : [3, 1]) as readonly (1 | 3)[]) if (mode > force && more()) consider(attempt(200, mode));
  if (!big && !force && more()) consider(attempt(200));
  if (!big && more()) for (const mode of [4, 2] as const) if (mode > force && more()) consider(attempt(200, mode));
  for (const lvl of (big ? [] : [1, 2, 3]) as readonly (1 | 2 | 3)[]) if (more()) for (const mode of [4, 3, 2, 1] as const) if (more()) consider(attempt(200, mode, lvl));
  if (best.bad) consider(terminal());
  if (!big && !force && more()) for (const cap of [160, 130, 105, 85, 70, 58]) if (more()) consider(attempt(cap));
  if (best.bad && planChecks.strict) throw new Error(`sankey labels: ${best.bad} faults left at width ${availableWidth}`);
  return { layout: best.layout, labels: best.labels };
}

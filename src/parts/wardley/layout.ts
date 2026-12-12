// The wardley map's layout (format version 11): the word placer. Pure; every label looks at a bounded number of things,
// so the cost grows with the number of components and needs, never with their square; charged to the budget it is given.
import type { Budget } from "../../core/budget";
import { textW, wrap } from "../kit/text";
import type { WardleySpec } from "./part";

export const WM = { w: 640, h: 440, l: 44, r: 12, t: 14, b: 44, font: 13, small: 12 };
export interface Box { l: number; t: number; r: number; b: number }
export interface Placed { id: string; x: number; y: number; ex?: { x: number; y: number }; box: Box; text: string; anchorEnd: "start" | "end" | "middle"; tx: number; ty: number; evBox?: Box; evText?: string; evAnchor?: "start" | "end" | "middle"; evTx?: number }
export interface WardleyLayout { l: number; w: number; h: number; px: (e: number) => number; py: (v: number) => number; labels: Placed[]; notes: { text: string; x: number; y: number; w: number; lines: string[] }[]; minW: number }
const hitA = (a: Box, b: Box) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
const segHit = (b: Box, x1: number, y1: number, x2: number, y2: number) => {
  let lo = 0, hi = 1;
  for (const [start, delta, min, max] of [[x1, x2 - x1, b.l, b.r], [y1, y2 - y1, b.t, b.b]]) {
    if (!delta) { if (start < min || start > max) return false; continue; }
    const a = (min - start) / delta, z = (max - start) / delta;
    lo = Math.max(lo, Math.min(a, z)); hi = Math.min(hi, Math.max(a, z));
    if (lo > hi) return false;
  }
  return true;
};
// What a label must keep off (dots, rings, labels placed and lines) sits in a grid of cells over the map; a
// candidate box looks only at the cells it covers, and at most NEAR things there (a spot that crowded cannot be read anyway)
const CELL = 32, NEAR = 12;
class AvoidGrid {
  readonly cols: number; readonly rows: number;
  private cells: { box: number[]; line: number[] }[];
  boxes: Box[] = []; lines: [number, number, number, number][] = [];
  private seenB: number[] = []; private seenL: number[] = []; private stamp = 0;
  constructor(w: number, h: number) { this.cols = Math.ceil(w / CELL); this.rows = Math.ceil(h / CELL); this.cells = Array.from({ length: this.cols * this.rows }, () => ({ box: [], line: [] })); }
  private cx(x: number) { return Math.min(this.cols - 1, Math.max(0, Math.floor(x / CELL))); }
  private cy(y: number) { return Math.min(this.rows - 1, Math.max(0, Math.floor(y / CELL))); }
  addBox(bx: Box) { const k = this.boxes.push(bx) - 1; this.seenB.push(0); for (let y = this.cy(bx.t); y <= this.cy(bx.b); y++) for (let x = this.cx(bx.l); x <= this.cx(bx.r); x++) this.cells[y * this.cols + x].box.push(k); }
  addLine(ln: [number, number, number, number]) {
    const k = this.lines.push(ln) - 1; this.seenL.push(0);
    for (let y = this.cy(Math.min(ln[1], ln[3])); y <= this.cy(Math.max(ln[1], ln[3])); y++) for (let x = this.cx(Math.min(ln[0], ln[2])); x <= this.cx(Math.max(ln[0], ln[2])); x++) {
      if (segHit({ l: x * CELL, t: y * CELL, r: (x + 1) * CELL, b: (y + 1) * CELL }, ...ln)) this.cells[y * this.cols + x].line.push(k);
    }
  }
  /** the cost of a box against what is near it, and the work it took (cells visited, things looked at) */
  cost(bx: Box): { cost: number; work: number } {
    const st = ++this.stamp; let cost = 0, seen = 0, work = 0;
    for (let y = this.cy(bx.t); y <= this.cy(bx.b) && seen < NEAR; y++) for (let x = this.cx(bx.l); x <= this.cx(bx.r) && seen < NEAR; x++) {
      const cell = this.cells[y * this.cols + x]; work++;
      for (const k of cell.box) { if (this.seenB[k] === st) continue; this.seenB[k] = st; if (++seen > NEAR) break; cost += hitA(bx, this.boxes[k]) * 4; }
      for (const k of cell.line) { if (this.seenL[k] === st) continue; this.seenL[k] = st; if (++seen > NEAR) break; const ln = this.lines[k]; if (segHit(bx, ln[0], ln[1], ln[2], ln[3])) cost += 40; }
    }
    return { cost, work: work + seen };
  }
}
/** width: the map's own width; a phone lays it out at the width it has (from MIN_W to WM.w), so its words keep their
 *  size and nothing runs past the right edge (before, it kept 640 and needed a sideways swipe) */
export const WARDLEY_MIN_W = 300;
export function layoutWardley(s: WardleySpec, budget?: Budget, width: number = WM.w): WardleyLayout {
  const w = Math.max(WARDLEY_MIN_W, Math.min(WM.w, Math.floor(width))), { h, r, t, b, font } = WM, l = w < 400 ? 32 : WM.l; // a phone map gives the side words less room
  const px = (e: number) => l + e * (w - l - r), py = (v: number) => t + (1 - v) * (h - t - b);
  const grid = new AvoidGrid(w, h);
  budget?.charge(10 + s.comps.length + s.needs.length, s.comps.length + s.needs.length);
  const dots = s.comps.map((c) => ({ x: px(c.e), y: py(c.v) }));
  const at = new Map(s.comps.map((c, k) => [c.id, k]));
  const lit = new Set(s.highlights.map(q => q.id));
  const evolved = new Map(s.evolves.filter(e => at.has(e.id)).map(e => [e.id, { x: px(e.to), y: py(s.comps[at.get(e.id)!].v) }]));
  for (const [id, end] of evolved) {
    const start = dots[at.get(id)!];
    if (end.x - 8 > start.x + 6) grid.addLine([start.x + 6, start.y, end.x - 8, end.y]);
  }
  for (const n of s.needs) {
    const a = at.get(n.a), q = at.get(n.b);
    if (a !== undefined && q !== undefined) {
      grid.addLine([dots[a].x, dots[a].y, dots[q].x, dots[q].y]);
      const ea = evolved.get(n.a) ?? dots[a], eq = evolved.get(n.b) ?? dots[q];
      if (ea !== dots[a] || eq !== dots[q]) grid.addLine([ea.x, ea.y, eq.x, eq.y]);
    }
  }
  // Reserve the full painted ring (12 + half its stroke), plus air around the label's own halo, across every step.
  const radius = (id: string) => lit.has(id) ? 18 : 11;
  const avoidDot = (d: { x: number; y: number }, id: string) => { const r = radius(id); grid.addBox({ l: d.x - r, t: d.y - r, r: d.x + r, b: d.y + r }); };
  dots.forEach((d, k) => avoidDot(d, s.comps[k].id));
  for (const [id, d] of evolved) avoidDot(d, id);
  const labels: Placed[] = [];
  const place = (text: string, d: { x: number; y: number }, id: string, anchor: boolean) => {
    const wd = textW(text, font) + 4, side = radius(id) + 3, above = -radius(id) - 5, below = radius(id) + font + 3;
    budget?.charge(1 + (text.length >> 4), 0, text.length);
    const cand: [number, number, "start" | "end" | "middle"][] = anchor
      ? [[0, above, "middle"], [0, below, "middle"], [-side, 4, "end"]]
      : [[side, 4, "start"], [-side, 4, "end"], [0, above, "middle"], [0, below, "middle"], [side, above, "start"], [-side, above, "end"], [side, below, "start"], [-side, below, "end"], [side + 12, 4, "start"], [-side - 12, 4, "end"], [0, above - 16, "middle"], [0, below + 16, "middle"]];
    let bestC: { box: Box; tx: number; ty: number; a: "start" | "end" | "middle"; cost: number } | null = null;
    for (const [dx, dy, a] of cand) {
      const tx = d.x + dx, ty = d.y + dy;
      const box: Box = a === "start" ? { l: tx - 2, t: ty - font - 2, r: tx + wd, b: ty + 5 } : a === "end" ? { l: tx - wd, t: ty - font - 2, r: tx + 2, b: ty + 5 } : { l: tx - wd / 2, t: ty - font - 2, r: tx + wd / 2, b: ty + 5 };
      const near = grid.cost(box);
      budget?.charge(2 + near.work, 4);
      let cost = near.cost;
      if (box.l < 2) cost += (2 - box.l) * 30;
      if (box.r > w - 2) cost += (box.r - w + 2) * 30;
      if (box.t < 2) cost += (2 - box.t) * 30;
      if (box.b > h - b + 12) cost += 20;
      if (!bestC || cost < bestC.cost) bestC = { box, tx, ty, a, cost };
      // every candidate is scored, crowded map or not: the work per label stays the same (the first free spot still wins)
    }
    grid.addBox(bestC!.box);
    return bestC!;
  };
  // The written order keeps the output stable.
  s.comps.forEach((c, k) => {
    const d = dots[k], p = place(c.label, d, c.id, c.anchor);
    labels.push({ id: c.id, x: d.x, y: d.y, box: p.box, text: c.label, anchorEnd: p.a, tx: p.tx, ty: p.ty });
  });
  // the evolved labels sit by their new place
  for (const ev of s.evolves) {
    const k = at.get(ev.id); if (k === undefined) continue;
    const text = ev.label || s.comps[k].label, x = px(ev.to), y = py(s.comps[k].v);
    budget?.charge(2 + (text.length >> 4), 0, text.length);
    const e = place(text, { x, y }, ev.id, s.comps[k].anchor);
    const p = labels[k]; p.ex = { x, y }; p.evBox = e.box; p.evText = text; p.evAnchor = e.a; p.evTx = e.tx;
  }
  const notes = s.notes.map((n) => {
    budget?.charge(4, 4);
    const maxW = Math.min(150, Math.floor((w - l - r) * 0.45)), lns = wrap(n.text, maxW - 16, WM.small, 99, budget); // 6 px in at the start (the view) and as much clear at the end, and 4 more for the measure: the plate's edge was across the last letter (pass 20)
    const height = lns.length * 15 + 8, x = px(n.e), y = py(n.v), dx = maxW + 12, dy = height + 12;
    let best: { x: number; y: number; box: Box; cost: number } | undefined;
    // A note's whole plate, with a small gap, uses the same obstacles as component names. Prefer its written place.
    for (const [ox, oy] of [[0, 0], [-dx, 0], [dx, 0], [0, -dy], [0, dy], [-dx, -dy], [dx, -dy], [-dx, dy], [dx, dy]]) {
      const nx = Math.max(l + 2, Math.min(x + ox, w - maxW - 6)), ny = Math.max(18, Math.min(y + oy, h - b - height + 10));
      const box = { l: nx - 4, t: ny - 18, r: nx + maxW + 4, b: ny - 14 + height + 4 };
      const near = grid.cost(box);
      budget?.charge(2 + near.work, 4);
      if (!best || near.cost < best.cost) best = { x: nx, y: ny, box, cost: near.cost };
    }
    grid.addBox(best!.box);
    return { text: n.text, x: best!.x, y: best!.y, w: maxW, lines: lns };
  });
  // laid out narrower than WM.w, the map is drawn at its own width (words at their size); at WM.w it may shrink to 11 px words
  return { l, w, h, px, py, labels, notes, minW: w < WM.w ? w : Math.ceil((w * 11) / WM.small) };
}

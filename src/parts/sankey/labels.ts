import { layoutSankey, type LNode, type SankeyLayout } from "./layout";
import type { SankeySpec } from "./part";

export type Measure = (text: string) => number;
/** `key`: words that do not fit beside a node go in a numbered real-text list below the picture. */
export type Label = { x: number; y: number; w: number; h: number; lines: string[]; key?: number };
const gap = 4, lineHeight = 16;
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
/** Labels are planned for every state together: revealing a flow never moves a persistent label. */
export function labelledLayout(spec: SankeySpec, availableWidth: number, measure: Measure): { layout: SankeyLayout; labels: Map<string, Label> } {
  let longestWord = 0;
  for (const n of spec.nodes) for (const word of n.label.split(/\s+/)) longestWord = Math.max(longestWord, measure(word));
  const probe = layoutSankey(spec, availableWidth, 320, false);
  const vertical = availableWidth < 520 && probe.columns > 2;
  const width = vertical ? availableWidth : Math.max(availableWidth, Math.ceil(longestWord) + 24);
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
  // A word beside a node must clear the whole band, not only its centre line. Keep a small slot before each
  // node for a number when the words cannot fit. The matching real-text key is outside the picture.
  const height = Math.max(360, probe.columns * 96);
  // At high node counts keep the number slots wide enough, instead of letting d3 squeeze their gaps closed.
  const drawWidth = Math.max(width, 24 + maxCol * 32);
  const layout = layoutSankey(spec, drawWidth, height, true, 14, 30, { l: 24, r: 0, t: 22, b: 8 });
  const slots = layout.nodes.map(n => ({ x: n.x - 20, y: n.y, w: 16, h: n.h }));
  const obstacles: { x: number; y: number; w: number; h: number }[] = [];
  for (const link of layout.links) {
    const [x0, y0, , cy0, x1, cy1, , y1] = link.d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)!.map(Number);
    const rad = link.width / 2 + gap;
    // Both coordinates are monotone on these cubics. Endpoints bound each short piece, including its stroke.
    const point = (t: number) => {
      const u = 1 - t;
      return { x: x0 * (u * u * u + 3 * u * u * t) + x1 * (3 * u * t * t + t * t * t),
        y: y0 * u * u * u + 3 * cy0 * u * u * t + 3 * cy1 * u * t * t + y1 * t * t * t };
    };
    let a = point(0);
    for (let k = 1; k <= 32; k++) {
      const b = point(k / 32);
      // Clip the cap to the ends: bands have butt caps and never extend into a node's row.
      const top = Math.max(y0, Math.min(a.y, b.y) - rad), bottom = Math.min(y1, Math.max(a.y, b.y) + rad);
      obstacles.push({ x: Math.min(a.x, b.x) - rad, y: top, w: Math.abs(b.x - a.x) + 2 * rad, h: bottom - top });
      a = b;
    }
  }
  const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  let key = 0;
  for (const n of layout.nodes) {
    const p = size(n.label, Math.max(longestWord + 8, Math.min(200, width / 2 - 12)), measure);
    p.y = clamp(n.y + n.h / 2 - p.h / 2, gap, height - p.h - gap);
    const sides = [n.x - p.w - gap, n.x + n.w + gap];
    if (drawWidth - n.x - n.w > n.x) sides.reverse();
    const x = sides.find(x => {
      const box = { ...p, x };
      return x >= gap && x + p.w <= drawWidth - gap && !obstacles.some(b => overlaps(box, b)) &&
        !layout.nodes.some(b => overlaps(box, b)) && ![...labels.values()].some(b => overlaps(box, b)) &&
        !slots.some((b, i) => layout.nodes[i].id !== n.id && overlaps(box, b));
    });
    if (x !== undefined) p.x = x;
    else { p.key = ++key; p.x = n.x - 20; p.y = n.y; p.w = 16; p.h = n.h; }
    labels.set(n.id, p);
  }
  return { layout, labels };
}

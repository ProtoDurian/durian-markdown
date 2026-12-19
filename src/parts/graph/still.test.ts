// The graph's still picture (pass 20, lane route): every line ends straight for 20 px before its head, no count sits on a line, a
// pill, a head or another count, and a picture that cannot be drawn that clear is a grid. The 0.11.0 picture drew S-curves through the
// pills, with each count centred on its own curve (204 counts on lines in the 120-service graph, 39 bent heads).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parse } from "../../index";
import { ARROW } from "../kit/arrow";
import { UI } from "../../ui/ui";
import type { Still, StillItem } from "./shape";
import { chipClear, drawStill, segsOf, segMeetsRect, STILL_H, type StillLinks } from "./still";
import { StillGraph } from "./view";
import type { GraphSpec } from "./part";

const doc = parse(readFileSync(join(import.meta.dir, "sample.md"), "utf8"), { path: "sample.dh.md" });
const sample = (title: string): GraphSpec => (doc.blocks.find((b: any) => b.type === "graph" && b.data.title.startsWith(title)) as any).data;
const rectOf = (it: StillItem) => ({ x: it.x - it.w / 2, y: it.y - STILL_H / 2, w: it.w, h: STILL_H });

/** everything a links drawing promises, as failures (empty: it keeps them all) */
function broken(still: Still, d: StillLinks): string[] {
  const out: string[] = [];
  const chips = d.edges.flatMap((e) => (e.chip ? [e.chip] : []));
  d.edges.forEach((e, i) => {
    if (e.run < ARROW.straight - 0.01) out.push(`${e.a}>${e.b}: the last stretch is ${e.run.toFixed(1)} px, under ${ARROW.straight}`);
    const to = d.items.find((it) => it.id === e.b)!, r = rectOf(to);
    if (d.layout === "layers" && (Math.abs(e.tip.y - (to.y - STILL_H / 2)) > 2 || e.tip.x < to.x - to.w / 2 || e.tip.x > to.x + to.w / 2)) out.push(`${e.a}>${e.b}: the head's tip is off its pill`);
    if (d.layout === "web" && (e.tip.x < r.x - 2 || e.tip.x > r.x + r.w + 2 || e.tip.y < r.y - 2 || e.tip.y > r.y + r.h + 2)) out.push(`${e.a}>${e.b}: the head's tip is off its pill`);
    const last = e.pts[e.pts.length - 1], before = e.pts[e.pts.length - 2];
    if (d.layout === "layers" && last.x !== before.x) out.push(`${e.a}>${e.b}: the last stretch is not straight down`);
    for (const it of d.items) if (it.id !== e.a && it.id !== e.b) for (const [p, q] of segsOf(e.pts)) if (segMeetsRect(p, q, rectOf(it), 2)) out.push(`${e.a}>${e.b}: runs through ${it.id}`);
    if (e.count > 1 && !e.chip && d.layout === "layers") out.push(`${e.a}>${e.b}: its count has no place`);
    if (e.chip && !chipClear(e.chip, d.edges, d.items, chips.filter((c) => c !== e.chip), d.w, d.h)) out.push(`${e.a}>${e.b}: its count ${e.count} is on a line, a pill, a head or another count (edge ${i})`);
  });
  return out;
}

describe("the still: lines with counts beside them", () => {
  for (const title of ["A shop's packages", "What touches the sign-in", "The same sign-in graph"]) {
    test(`"${title}": drawn as lines, each ending straight, every count clear`, () => {
      const still = sample(title).still!, d = drawStill(still);
      expect(d.mode).toBe("links");
      if (d.mode !== "links") return;
      expect(d.edges.length).toBe(still.edges.length);
      expect(broken(still, d)).toEqual([]);
      expect(d.edges.filter((e) => e.count > 1).every((e) => e.chip)).toBe(true);
    });
  }
  test("the drawing: heads are drawn triangles (10 long), no marker, and the words are text beside their line", () => {
    const s = sample("A shop's packages"), h = renderToStaticMarkup(React.createElement(StillGraph, { still: s.still!, title: s.title, ui: UI.en as any, uid: "u" } as any));
    expect(h).not.toContain("<marker");
    expect(h).not.toContain("marker-end");
    expect((h.match(/class="gr-still-head"/g) ?? []).length).toBe(s.still!.edges.length);
    expect((h.match(/class="gr-still-count"/g) ?? []).length).toBe(s.still!.edges.filter((e) => e.count > 1).length);
  });
  test("a line's stroke is 1.6 px for one edge and grows with the count (to 4)", () => {
    const s = sample("A shop's packages"), h = renderToStaticMarkup(React.createElement(StillGraph, { still: s.still!, title: s.title, ui: UI.en as any, uid: "u" } as any));
    const widths = [...h.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(Math.min(...widths)).toBeCloseTo(1.6, 5);
    expect(Math.max(...widths)).toBeLessThanOrEqual(4);
  });
});

describe("the still: a tangled picture stays a graph", () => {
  test("the 120-service shop (34 lines among 8 groups, some turning back up) stays lines: the pills on a ring, straight lines, every count beside its line", () => {
    const still = sample("Calls between").still!, d = drawStill(still);
    expect(d.mode).toBe("links");
    if (d.mode !== "links") return;
    expect(d.layout).toBe("web");
    expect(d.edges.length).toBe(still.edges.length);
    expect(d.unplaced).toBe(0);
    expect(broken(still, d)).toEqual([]);
    expect(d.edges.filter((e) => e.count > 1).every((e) => e.chip)).toBe(true);
    for (const e of d.edges) expect(e.run).toBeGreaterThanOrEqual(ARROW.straight);
  });
  test("the drawing: heads are triangles, one count text for each line over 1, and it is not the grid", () => {
    const s = sample("Calls between"), h = renderToStaticMarkup(React.createElement(StillGraph, { still: s.still!, title: s.title, ui: UI.en as any, uid: "u" } as any));
    expect(h).not.toContain('data-still="grid"');
    expect((h.match(/class="gr-still-head"/g) ?? []).length).toBe(s.still!.edges.length);
    expect((h.match(/class="gr-still-count"/g) ?? []).length).toBe(s.still!.edges.filter((e) => e.count > 1).length);
    for (const g of s.groups) expect(h).toContain(`>${g.label}</text>`);
  });
  test("only a picture of more than 12 groups (a ring cannot hold it) is the grid, and the grid has a cell for every edge", () => {
    const items: StillItem[] = Array.from({ length: 14 }, (_, k) => ({ id: `g${k}`, label: `g${k}`, tone: null, count: 3, group: true, x: 80 + (k % 2) * 100, y: 34 + 100 * k, w: 90 }));
    const edges = items.flatMap((a, k) => [{ a: a.id, b: items[(k + 3) % 14].id, count: 2 }, { a: a.id, b: items[(k + 5) % 14].id, count: 1 }]);
    const d = drawStill({ w: 300, h: 1500, items, edges });
    expect(d.mode).toBe("matrix");
    if (d.mode === "matrix") expect(d.cells.length).toBe(edges.length);
  });
});

describe("the still: whatever the picture, links are only kept when they keep every promise", () => {
  // a small deterministic generator (no Math.random): rows of pills, edges between neighbouring rows, and some that skip or turn back
  let seed = 7;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
  const make = (rows: number[], extra: number): Still => {
    const items: StillItem[] = [];
    rows.forEach((n, r) => { for (let k = 0; k < n; k++) { const w = 60 + rnd(100); items.push({ id: `n${r}_${k}`, label: `g${r}${k}`, tone: null, count: 1 + rnd(20), group: true, x: 0, y: 34 + 100 * r, w }); } });
    const width = 120 + Math.max(...rows) * 150;
    rows.forEach((n, r) => items.filter((it) => it.y === 34 + 100 * r).forEach((it, k) => { it.x = (width * (k + 0.5)) / n; }));
    const edges: Still["edges"] = [];
    const seen = new Set<string>();
    const add = (a: StillItem, b: StillItem) => { const key = `${a.id}>${b.id}`; if (a === b || seen.has(key)) return; seen.add(key); edges.push({ a: a.id, b: b.id, count: 1 + rnd(30) }); };
    for (let r = 0; r + 1 < rows.length; r++) {
      const here = items.filter((it) => it.y === 34 + 100 * r), next = items.filter((it) => it.y === 34 + 100 * (r + 1));
      for (const a of here) for (const b of next) if (rnd(3) === 0) add(a, b);
    }
    for (let k = 0; k < extra; k++) add(items[rnd(items.length)], items[rnd(items.length)]);
    return { w: Math.round(width), h: 34 + 100 * (rows.length - 1) + 34, items, edges };
  };
  test("300 random pictures: every drawing that is lines passes every check, and the rest are grids", () => {
    let links = 0, grids = 0;
    for (let n = 0; n < 300; n++) {
      const rows = Array.from({ length: 2 + rnd(4) }, () => 1 + rnd(4));
      const still = make(rows, rnd(3) === 0 ? rnd(4) : 0);
      if (!still.edges.length) continue;
      const d = drawStill(still);
      if (d.mode === "links") { links++; expect(broken(still, d), JSON.stringify(still)).toEqual([]); } else { grids++; expect(d.cells.length).toBe(still.edges.length); }
    }
    expect(links).toBeGreaterThan(20);
    expect(grids).toBeGreaterThan(5);
  });
});

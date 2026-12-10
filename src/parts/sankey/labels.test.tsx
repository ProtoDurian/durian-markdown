import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { decodeHTML } from "entities";
import { expect, test } from "bun:test";
import { parse } from "../../index";
import { UI } from "../../ui/ui";
import type { PartBlock, PartViewProps } from "../types";
import type { SankeySpec } from "./part";
import View from "./view";
import { labelledLayout, labelLines } from "./labels";
const source = '# Flows\n\n```sankey static title="A request"\na -> b: 12\nb -> c: 12\nnode a "Request preparation and application processing service" [c1]\nnode b "Business processing" [c2]\nnode c "Response assembly and delivery to the waiting client" [c3]\n```';
const block = parse(source, { path: "flows.dh.md" }).blocks.find(b => b.type === "sankey") as PartBlock<SankeySpec>;
const draw = (width: number, theme: "light" | "dark") => renderToStaticMarkup(<View {...({ block, data: block.data, static: "", ui: UI.en, stage: { width, theme, motion: "off", report() {} } } satisfies PartViewProps<SankeySpec>)} />);
test("visible Sankey labels keep every word at wide and narrow widths", () => {
  for (const width of [1180, 390]) for (const theme of ["light", "dark"] as const) {
    const html = draw(width, theme), labels = [...html.matchAll(/<text[^>]*data-dh-slot="node-label"[^>]*>([\s\S]*?)<\/text>|<li[^>]*value="\d+"[^>]*>([\s\S]*?)<\/li>/g)].map(m => decodeHTML((m[1] ?? m[2]).replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim());
    expect(labels.sort()).toEqual(block.data.nodes.map(n => n.label).sort());
    expect(labels.some(s => s.includes("…"))).toBe(false);
  }
});
test("each Sankey label has a backing plate and static has no player or live hint", () => {
  const html = draw(1180, "dark");
  expect([...html.matchAll(/class="sk-plate"/g)]).toHaveLength(block.data.nodes.length);
  expect(html).not.toContain('class="ctl"');
  expect(html).not.toContain('class="sankey-hint"');
});
test("labels stay inside the drawing and keep whole words in both layout directions", () => {
  const measure = (s: string) => s.length * 7.2;
  const vertical = parse('# Flows\n\n```sankey\na -> b: 12\nb -> c: 12\nc -> d: 8\nc -> e: 4\nnode a "Incoming application request"\nnode b "Authentication and authorization"\nnode c "Database processing"\nnode d "Response assembly for the client"\nnode e "Response cache update"\n```').blocks.find(b => b.type === "sankey") as PartBlock<SankeySpec>;
  for (const spec of [block.data, vertical.data]) for (const width of [1180, 390, 360, 300]) {
    const { layout, labels } = labelledLayout(spec, width, measure);
    const all = [...labels.values()];
    for (const [id, p] of labels) {
      expect(p.lines.join(" ")).toBe(spec.nodes.find(n => n.id === id)!.label);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(layout.width);
      expect(p.y + p.h).toBeLessThanOrEqual(layout.height);
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }
  }
  expect(labelLines("one unbreakableword three", 20, measure)).toEqual(["one", "unbreakableword", "three"]);
});
test("many words in a label do not overflow the JavaScript argument stack", () => {
  const label = "word ".repeat(140_000).trim();
  const spec = { ...block.data, nodes: block.data.nodes.map((n, i) => i ? n : { ...n, label }) };
  const { labels } = labelledLayout(spec, 1180, s => s.length * 7.2);
  expect(labels.get(spec.nodes[0].id)!.lines.join(" ")).toBe(label);
});
test("phone labels and their number markers clear every flow band, not just its centre line", () => {
  const text = readFileSync(join(import.meta.dir, "../../../fixtures/format/00-sankey.dh.md"), "utf8");
  const spec = (parse(text, { path: "00-sankey.dh.md" }).blocks.find(b => b.type === "sankey") as PartBlock<SankeySpec>).data;
  for (const width of [420, 390, 360, 320, 303]) {
    const { layout, labels } = labelledLayout(spec, width, s => s.length * 7.2);
    expect(layout.vertical).toBe(true);
    expect([...labels.values()].some(p => p.key)).toBe(true);
    for (const n of layout.nodes) {
      const p = labels.get(n.id)!;
      if (p.key) {
        expect(p.x + p.w).toBeLessThanOrEqual(n.x - 3);
        expect(p.y).toBe(n.y);
      }
      for (const link of layout.links) {
        const [x0, y0, cx0, cy0, cx1, cy1, x1, y1] = link.d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)!.map(Number);
        // Independent dense sampling of the painted cubic. The band has a butt cap at each node.
        for (let k = 0; k <= 200; k++) {
          const t = k / 200, u = 1 - t;
          const x = x0 * u ** 3 + 3 * cx0 * u * u * t + 3 * cx1 * u * t * t + x1 * t ** 3;
          const y = y0 * u ** 3 + 3 * cy0 * u * u * t + 3 * cy1 * u * t * t + y1 * t ** 3;
          if (p.y >= y1 || p.y + p.h <= y0) continue;
          const distance = Math.hypot(Math.max(p.x - x, 0, x - p.x - p.w), Math.max(p.y - y, 0, y - p.y - p.h));
          expect(distance).toBeGreaterThanOrEqual(link.width / 2);
        }
      }
    }
    expect(labelledLayout(spec, width, s => s.length * 7.2)).toEqual({ layout, labels });
  }
});
test("a phone key keeps full words in source order, with hidden number markers and no player when static", () => {
  const html = draw(390, "light");
  const items = [...html.matchAll(/<li[^>]*value="(\d+)"[^>]*>([^<]*)<\/li>/g)];
  expect(items.length).toBeGreaterThan(0);
  const listed = items.map(m => decodeHTML(m[2]));
  expect(listed).toEqual(block.data.nodes.map(n => n.label).filter(s => listed.includes(s)));
  for (const [i, item] of items.entries()) expect(+item[1]).toBe(i + 1);
  const markers = [...html.matchAll(/<text[^>]*class="sk-key-marker"[^>]*>/g)];
  expect(markers).toHaveLength(items.length);
  for (const [tag] of markers) expect(tag).toContain('aria-hidden="true"');
  expect(html).toContain('<ol class="sankey-key">');
  expect(html).not.toContain('class="ctl"');
});
test("short words use free space beside a node; a dense row keeps room for every number", () => {
  const sparse = 'a -> b: 5\na -> c: 5\nb -> d: 5\nc -> e: 5';
  const dense = Array.from({ length: 12 }, (_, i) => `a -> b${i}: 1\nb${i} -> c: 1`).join("\n");
  for (const source of [sparse, dense]) {
    const spec = (parse("# Flow\n\n```sankey\n" + source + "\n```").blocks.find(b => b.type === "sankey") as PartBlock<SankeySpec>).data;
    const { layout, labels } = labelledLayout(spec, 303, s => s.length * 7.2);
    if (source === sparse) expect([...labels.values()].some(p => !p.key)).toBe(true);
    const all = [...labels.values()];
    for (const p of all) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(layout.width);
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }
  }
});
test("revealing a flow keeps every key row in place and hides future rows from a screen reader", () => {
  const block = parse('# Flow\n\n```sankey\na -> b: 12\nnode a "Incoming application request"\nnode b "Application processing service"\nnode c "Response assembly and delivery"\n@step First\n@step Next\nb -> c: 12\n```').blocks.find(b => b.type === "sankey") as PartBlock<SankeySpec>;
  const rows = ["1", "2"].map(step => {
    const html = renderToStaticMarkup(<View block={block} data={block.data} static={step} ui={UI.en} stage={{ width: 390, theme: "light", motion: "off", report() {} }} />);
    return html.match(/<ol class="sankey-key">([\s\S]*?)<\/ol>/)![1];
  });
  for (const html of rows) expect([...html.matchAll(/<li /g)]).toHaveLength(3);
  expect(rows[0]).toContain('value="3" aria-hidden="true"');
  expect(rows[1]).not.toContain('aria-hidden');
  const css = readFileSync(join(import.meta.dir, "style.css"), "utf8");
  expect(css).toMatch(/\.sankey-key li\[aria-hidden="true"\]\s*\{\s*visibility:\s*hidden/);
});

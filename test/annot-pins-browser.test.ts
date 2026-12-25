// p21j (Kirin's test of 0.12.0): a chart's annotations on a phone. Under 560 px each annotation is its mark and one small numbered pin AT the mark;
// every word is in the "Notes:" key under the chart (same numbers, same order); a tap on a pin or a key entry opens the same note. Chrome only
// (real layout through scripts/cdp): 360 px (a phone), 656 px (the fold, wide: unchanged, tags and no pins) and the Annotations switch.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index"; // parsed here (the browser bundle has no Bun YAML); the document travels as data
import { FENCES } from "./engine/core-charts/annot-pins-draw";
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "..");
const MD = `# Annotations\n\n\`\`\`chart\n${FENCES[0]}\`\`\`\n`;
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-annot-pins-"));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${JSON.stringify(join(root, "node_modules/react"))}; import {createRoot} from ${JSON.stringify(join(root, "node_modules/react-dom/client"))}; import {DhDocument} from ${JSON.stringify(join(root, "src/react/index"))}; createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:${JSON.stringify(parse(MD))}}));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", naming: "[name].[ext]" });
  if (!result.success) throw new Error(result.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}");
  writeFileSync(join(dir, "index.html"), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script src="fixture.js" type="module"></script>');
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) { const path = new URL(req.url).pathname; const name = path === "/" ? "index.html" : path.slice(1); if (!["index.html", "fixture.js", "styles.css"].includes(name)) return new Response("no", { status: 404 }); return new Response(Bun.file(join(dir, name))); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
const q = <T,>(expr: string) => page!.eval<T>(expr);
async function load(w: number) {
  await page!.viewport(w, 900, w < 480);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 80; i++) { if (await q<boolean>(`document.querySelectorAll('.chart svg [data-key^="bar"], .chart svg [data-key^="s0"]').length >= 1 || document.querySelectorAll('.chart svg g[data-key]').length > 8`)) break; await page!.sleep(50); }
  await page!.sleep(700);
}
// every pin's box, its mark's box and every other pin's, on the screen
const GEO = `(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const pins = [...document.querySelectorAll('.chart svg [data-key$=":pin"]')].map((g) => { const i = Number(g.dataset.key.split(':')[1]); return { i, ...box(g), n: document.querySelector('.chart svg [data-key="ann:' + i + ':pin-n"]')?.textContent };});
  const mark = (i) => { const e = ['l', 'r', 'm'].map((s) => document.querySelector('.chart svg [data-key="ann:' + i + ':' + s + '"]')).filter(Boolean); return e.map(box); };
  return { pins, marks: pins.map((p) => ({ i: p.i, boxes: mark(p.i) })), svg: box(document.querySelector('.chart svg')),
    tags: document.querySelectorAll('.chart svg [data-key$=":c"], .chart svg [data-key$=":t"], .chart svg .ca-leader, .chart svg .ca-pointer').length,
    key: [...document.querySelectorAll('.chart-note-key li')].map((li) => li.textContent), bars: [...document.querySelectorAll('.chart svg [data-key^="bar"]')].map(box) };
})()`;
type G = { pins: { i: number; x: number; y: number; w: number; h: number; n: string }[]; marks: { i: number; boxes: { x: number; y: number; w: number; h: number }[] }[]; svg: { x: number; y: number; w: number }; tags: number; key: string[]; bars: unknown[] };
const gap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => Math.max(0, Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)), Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h)));

describe("a phone (360 px)", () => {
  test.skipIf(!enabled)("each annotation is its mark and a pin on it; the key has all the words in the pins' order", async () => {
    await load(360);
    const g = await q<G>(GEO);
    expect(g.tags).toBe(0); // no floating tag, no leader line
    expect(g.pins.map((p) => p.n)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(g.key.length).toBe(6);
    g.key.forEach((k, i) => expect(k.trim().startsWith(String(i + 1))).toBe(true));
    for (const w of ["Freeze ends", "Release week", "Team target", "Busy", "Quiet", "Record"]) expect(g.key.join("|")).toContain(w);
    // pins do not touch each other
    for (const [a, pa] of g.pins.entries()) for (const pb of g.pins.slice(a + 1)) expect(Math.hypot(pa.x + pa.w / 2 - pb.x - pb.w / 2, pa.y + pa.h / 2 - pb.y - pb.h / 2), `pins ${pa.n} and ${pb.n}`).toBeGreaterThanOrEqual(22); // (a 4 px gap or more)
    // the key says the laptop tags' own words, whole, never "y = 20"
    for (const w of ["Freeze ends · Mon", "Release week · Wed–Thu", "Team target · 20", "Busy · Tue: 22", "Quiet · Fri: 11", "Record · Thu"]) expect(g.key.join("|"), w).toContain(w);
    expect(g.key.join("|")).not.toContain("y = ");
    // no pin covers a bar (the note's pin touches the top of the Thu bar)
    for (const p of g.pins) for (const b of g.bars as { x: number; y: number; w: number; h: number }[]) { const dx = Math.max(b.x - (p.x + p.w / 2), 0, p.x + p.w / 2 - b.x - b.w), dy = Math.max(b.y - (p.y + p.h / 2), 0, p.y + p.h / 2 - b.y - b.h); expect(Math.hypot(dx, dy), `pin ${p.n} on a bar`).toBeGreaterThanOrEqual(8); }
    // every pin is whole inside the chart's drawing
    for (const p of g.pins) { expect(p.x).toBeGreaterThanOrEqual(g.svg.x - 0.5); expect(p.x + p.w).toBeLessThanOrEqual(g.svg.x + g.svg.w + 0.5); expect(p.y).toBeGreaterThanOrEqual(g.svg.y - 0.5); }
    // each pin sits within 6 px of its mark
    // (a note has no line or ring: its pin is its mark)
    for (const p of g.pins) { const m = g.marks.find((x) => x.i === p.i)!; if (p.i === 5) { expect(m.boxes.length).toBe(0); continue; } expect(m.boxes.length, `ann ${p.i}`).toBeGreaterThan(0); expect(Math.min(...m.boxes.map((b) => gap(p, b))), `pin ${p.n} from its mark`).toBeLessThanOrEqual(6); }
  }, 60000);
  test.skipIf(!enabled)("a tap on a pin opens its note, as the key's entry does", async () => {
    await load(360);
    const pt = await q<{ x: number; y: number }>(`(() => { const b = document.querySelector('.chart [data-note-mark][data-note-id="ann:5"]').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
    await q(`document.querySelector('.chart [data-note-mark][data-note-id="ann:5"]').scrollIntoView({ block: 'center' })`); await page!.sleep(200);
    const pt2 = await q<{ x: number; y: number }>(`(() => { const b = document.querySelector('.chart [data-note-mark][data-note-id="ann:5"]').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
    void pt;
    await page!.touch("touchStart", [pt2]); await page!.touch("touchEnd", []); await page!.sleep(400);
    expect(await q<string>(`document.querySelector('[role="tooltip"]')?.textContent ?? ''`)).toContain("The most deploys this quarter");
    await q(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await page!.sleep(200);
    await q(`document.querySelector('.chart-note-key [data-note-id="ann:1"]').click()`); await page!.sleep(300);
    expect(await q<string>(`document.querySelector('[role="tooltip"]')?.textContent ?? ''`)).toContain("Release week");
  }, 60000);
  test.skipIf(!enabled)("the Annotations switch hides every pin and mark", async () => {
    await load(360);
    await q(`document.querySelector('.chart-ann-ctl input').click()`); await page!.sleep(1800); // (the drawing glides out)
    expect(await q<number>(`document.querySelectorAll('.chart svg [data-key^="ann:"]').length`)).toBe(0);
  }, 60000);
});
describe("the fold open (656 px) and a laptop: unchanged", () => {
  test.skipIf(!enabled)("tags and leaders as before, no pins except the note's, the key has the note only", async () => {
    await load(656);
    const g = await q<G>(GEO);
    expect(g.pins.length).toBe(0);
    expect(g.key.length).toBe(1);
    expect(await q<number>(`document.querySelectorAll('.chart svg [data-key$=":c"]').length`)).toBeGreaterThan(3);
  }, 60000);
});

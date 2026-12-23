// p21j (Kirin, 4.png): the funnel on a phone, in a real browser (Chrome through scripts/cdp, touch emulation): in a part under 560 px each stage is two rows (its words, then its
// shape across the whole width); no name is cut, nothing leaves the picture or lies over another word or a bar; the readout slot under the chart is as tall as the funnel's tallest card.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index"; // parsed here (the browser bundle has no Bun YAML); the document travels as data

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "..");
const MD = "# Funnel\n\n```chart\nkind: funnel\ntitle: From visit to paid\ntone: c1\ndata:\n  - [Visited the site, 48200]\n  - [Opened the sign-up page, 19600]\n  - [Created an account, 8700]\n  - [Started a trial, 4100]\n  - [Paid, 1350]\nannotations:\n  - { kind: note, on: Created an account, label: Biggest drop, text: Most people leave at the sign-up form. }\n```\n\n```chart\nkind: funnel\ntitle: Large counts with a note\nlegend: off\ndata:\n  - [Visitors to the website, 4820000000]\n  - [Registered users, 1960000000]\n  - [Paid, 135000000]\nannotations:\n  - { kind: note, on: Visitors to the website, label: Note, text: The full count stays readable. }\n```\n";
const WIDTHS = [344, 360, 390, 412, 520];
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-funnel-phone-"));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${JSON.stringify(join(root, "node_modules/react"))}; import {createRoot} from ${JSON.stringify(join(root, "node_modules/react-dom/client"))}; import {DhDocument} from ${JSON.stringify(join(root, "src/react/index"))}; createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:${JSON.stringify(parse(MD))}}));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", naming: "[name].[ext]" });
  if (!result.success) throw new Error(result.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody {margin:0;} main {padding:0 8px;}");
  writeFileSync(join(dir, "index.html"), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script src="fixture.js" type="module"></script>');
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) { const path = new URL(req.url).pathname; const name = path === "/" ? "index.html" : path.slice(1); if (!["index.html", "fixture.js", "styles.css"].includes(name)) return new Response("no", { status: 404 }); return new Response(Bun.file(join(dir, name))); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
const q = <T,>(expr: string) => page!.eval<T>(expr);
async function load(w: number, funnelLook: boolean) {
  await page!.viewport(w, 900, true);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 80; i++) { if (await q<boolean>(`document.querySelectorAll('.ck svg').length >= 1`)) break; await page!.sleep(50); }
  await page!.sleep(500);
  if (funnelLook) { await q(`[...document.querySelectorAll('[data-dh-slot="funnel-style"] button')].find((b) => /funnel/i.test(b.textContent)).click()`); await page!.sleep(1500); }
}
type Box = { key: string; x: number; y: number; r: number; b: number; text: string };
const MEASURE = `(() => {
  const svg = document.querySelector('.ck svg'), s = svg.getBoundingClientRect(), vis = (e) => +getComputedStyle(e).opacity > 0.05;
  const box = (e) => { const r = e.getBoundingClientRect(); return { key: e.getAttribute('data-key'), x: r.left, y: r.top, r: r.right, b: r.bottom, text: e.textContent }; };
  const words = [...svg.querySelectorAll('text[data-key^="stage:"]')].filter(vis).map(box);
  const bars = [...svg.querySelectorAll('path[data-key]')].filter((p) => vis(p) && /^stage:\\d+(:lost)?$/.test(p.getAttribute('data-key'))).map(box);
  return { svg: { x: s.left, y: s.top, r: s.right, b: s.bottom, w: s.width }, words, bars, pageOverflow: document.documentElement.scrollWidth > innerWidth + 1 };
})()`;
const hit = (a: Box, b: Box) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 0.5 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 0.5;

describe.skipIf(!enabled)("the funnel on a phone, in Chrome", () => {
  for (const funnelLook of [false, true]) for (const w of WIDTHS) {
    test(`${funnelLook ? "Funnel" : "Bars"} look at ${w}: two rows a stage, no cut name, the shape across the width, words clear of each other and of the bars`, async () => {
      await load(w, funnelLook);
      const m = await q<{ svg: Box & { w: number }; words: Box[]; bars: Box[]; pageOverflow: boolean }>(MEASURE);
      expect(m.pageOverflow).toBe(false);
      const names = m.words.filter((t) => /:name$/.test(t.key)), nums = m.words.filter((t) => /:(val|share|drop|sep\d)$/.test(t.key));
      expect(names.length).toBe(5);
      for (const t of m.words) { expect(t.text.includes("…"), `${t.key} is cut: ${t.text}`).toBe(false); expect(t.x, t.key).toBeGreaterThanOrEqual(m.svg.x - 1); expect(t.r, t.key).toBeLessThanOrEqual(m.svg.r + 1); }
      // the name is all there (a wrapped name is its lines under one another)
      expect(names.map((n) => n.text.replace(/\s+/g, "")).join("|")).toContain("Openedthesign-uppage");
      // no word over another word, and no word over a bar, a ghost or a neck (the words sit in their own row above each shape, in both looks)
      for (let a = 0; a < m.words.length; a++) for (let c = a + 1; c < m.words.length; c++) expect(hit(m.words[a], m.words[c]), `${m.words[a].key} over ${m.words[c].key}`).toBe(false);
      for (const bar of m.bars) for (const t of m.words) expect(hit(t, bar), `${t.key} over ${bar.key}`).toBe(false);
      // two rows: each stage's words end above its shape; the first shape is across (at least) 90% of the part
      const first = m.bars.find((b) => b.key === "stage:0")!;
      expect((first.r - first.x) / m.svg.w).toBeGreaterThanOrEqual(0.9);
      for (let i = 0; i < 5; i++) { const bar = m.bars.find((b) => b.key === `stage:${i}`)!; for (const t of m.words.filter((t) => t.key.startsWith(`stage:${i}:`))) expect(t.b, `${t.key} is above its shape`).toBeLessThanOrEqual(bar.y + 1); }
      // one rule for the chart: the numbers share the name's first line in EVERY stage, or sit under the name in EVERY stage
      const under = [0, 1, 2, 3, 4].map((i) => { const nm = names.find((t) => t.key === `stage:${i}:name`)!, v = nums.find((t) => t.key === `stage:${i}:val`)!; return v.y > nm.y + 6 && v.y >= nm.b - 6; });
      expect(new Set(under).size, `stages differ: ${under}`).toBe(1);
      // the numbers are one line: all on one y band, right of the name's first line
      for (let i = 0; i < 5; i++) { const row = nums.filter((t) => t.key.startsWith(`stage:${i}:`)); const ys = row.map((t) => Math.round((t.y + t.b) / 2)); expect(Math.max(...ys) - Math.min(...ys), `stage ${i} numbers on one line`).toBeLessThanOrEqual(3); }
    }, 60000);
  }

  test("a stage's card in the slot is its name and ONE line of numbers (no rows), the slot is as tall as the tallest card (within 8 px) and the server's estimate matches it, at every phone width, and does not change when a card opens", async () => {
    for (const w of WIDTHS) {
      await load(w, false);
      const slot0 = await q<number>(`document.querySelector('.dh-pop-slot').getBoundingClientRect().height`), est = await q<number>(`+document.querySelector('.dh-pop-slot').getAttribute('data-est')`);
      expect(slot0, "the card is compact: far under the 121 px of a card with four rows").toBeLessThan(80);
      expect(Math.abs(est - slot0), `at ${w}: estimate ${est}, slot ${slot0}`).toBeLessThanOrEqual(8);
      let tallest = 0;
      for (let i = 0; i < 5; i++) {
        const at = await q<{ x: number; y: number }>(`(() => { const e = document.querySelectorAll('.ck .chart-mark[data-hit^="stage:"]')[${i}]; e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -200); const r = e.getBoundingClientRect(); return { x: r.left + 24, y: r.top + r.height / 2 }; })()`);
        await page!.sleep(200); await page!.touch("touchStart", [at]); await page!.touch("touchEnd", []); await page!.sleep(500);
        const c = await q<{ card: number; slot: number } | null>(`(() => { const c = document.querySelector('.dh-pop'), s = document.querySelector('.dh-pop-slot'); return c && s.contains(c) ? { card: c.getBoundingClientRect().height, slot: s.getBoundingClientRect().height } : null; })()`);
        expect(c, `a card opened in the slot at ${w}, stage ${i}`).not.toBeNull();
        const words = await q<{ rows: number; text: string }>(`(() => { const c = document.querySelector('.dh-pop'); return { rows: c.querySelectorAll('.dh-pop-row').length, text: c.textContent.replace(/×/g, '').trim() }; })()`);
        expect(words.rows, "no rows in the phone's card").toBe(0);
        if (i) expect(words.text, `stage ${i}`).toMatch(/^.+\d[\d,]* · [\d.]+% of the first · [\d.]+% dropped$/);
        else expect(words.text).toMatch(/48,200 · 100% of the first$/);
        tallest = Math.max(tallest, c!.card);
        expect(Math.abs(c!.slot - slot0), `the slot moved when stage ${i}'s card opened at ${w}`).toBeLessThanOrEqual(1.5);
        await page!.key("Escape", "Escape", 27); await page!.sleep(150);
      }
      expect(Math.abs(slot0 - tallest), `at ${w}: the slot is ${slot0} px, the tallest card ${tallest} px`).toBeLessThanOrEqual(8);
    }
  }, 120000);

});

// a wider face than the one measured (CI's fallback font is about 10% wider): the words keep clear of each other, of the bars and of the edges
describe.skipIf(!enabled)("the funnel on a phone with a wider face (+10% letter width)", () => {
  for (const funnelLook of [false, true]) for (const w of [344, 360, 390]) for (const n of [0, 1]) {
    test(`${funnelLook ? "Funnel" : "Bars"} look at ${w}, chart ${n}: no word over another word, a bar or the edge`, async () => {
      await load(w, funnelLook);
      await q(`(() => { const st = document.createElement('style'); st.textContent = '.ck svg text { letter-spacing: .7px !important; }'; document.head.appendChild(st); })()`); await page!.sleep(300);
      const m = await q<{ svg: Box & { w: number }; words: Box[]; bars: Box[] }>(MEASURE.replace("document.querySelector('.ck svg')", `document.querySelectorAll('.ck svg')[${n}]`));
      for (const t of m.words) { expect(t.x, t.key).toBeGreaterThanOrEqual(m.svg.x - 1); expect(t.r, t.key).toBeLessThanOrEqual(m.svg.r + 1); }
      for (let a = 0; a < m.words.length; a++) for (let c = a + 1; c < m.words.length; c++) expect(hit(m.words[a], m.words[c]), `${m.words[a].key} over ${m.words[c].key}`).toBe(false);
      for (const bar of m.bars) for (const t of m.words) expect(hit(t, bar), `${t.key} over ${bar.key}`).toBe(false);
    }, 60000);
  }
});

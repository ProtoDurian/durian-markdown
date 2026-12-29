// The line "↔ Swipe the table to see all of it" under a wide table must stay under its table, and never lie over the
// words below it, whatever moves around it: a first open, a block added above and one after it, a window that goes
// through other widths. It sits in the flow (base.css), so these are plain layout measures in a real browser.
// Skipped when google-chrome is not installed, or with DH_CDP_TEST=0.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildCss } from "../scripts/build-css";
import type { Page } from "../scripts/cdp";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { DhDocument } from "../src/react/index";
import { parse } from "../src/index";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const table = [
  "| Service name | Storage kind | Capacity | Owner address | Current state | Region name | Note |",
  "|---|---|---|---|---|---|---|",
  "| alpha-service-01 | block-storage | 10 TB | owner-a.example | ready | north-america | ok |",
  "| beta-service-02 | block-storage | 20 TB | owner-b.example | ready | south-america | this note is one whole sentence that is long enough to make its cell wide and tall |",
  "| gamma | net | 30 | owner-c | ready | east | ok |",
  "| delta | net | 40 | owner-d | ready | west | ok |",
].join("\n");
const below = "## After the table\n\nA paragraph straight after the heading.\n\n- first item of a list\n- second item of a list\n";
const MD = () => `Intro words.\n\n${table}\n\n${below}`;
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types 'none'";

let dir = "", page: Page | null = null, server: ReturnType<typeof Bun.serve> | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-table-hint-"));
  const bundle = await Bun.build({ entrypoints: [join(import.meta.dir, "helpers/table-hint-fixture.tsx")], outdir: dir, target: "browser", define: { "process.env.NODE_ENV": '"development"' } });
  if (!bundle.success) throw Error(bundle.logs.join("\n"));
  const css = buildCss() + "\nbody{margin:0}.col{width:min(390px,100%);margin:0 auto}.column .dh-doc,.chat-flow .dh-doc{display:flex;flex-direction:column}.chat-flow .dh-doc{justify-content:flex-end}.frame{border:1px solid;padding:16px}";
  const body = renderToString(createElement(DhDocument, { doc: parse(MD()) }));
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const url = new URL(req.url), path = url.pathname;
    if (path === "/entry.js") return new Response(Bun.file(join(dir, "table-hint-fixture.js")), { headers: { "content-type": "text/javascript" } });
    if (path === "/style.css") return new Response(css, { headers: { "content-type": "text/css" } });
    return new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body class="${url.searchParams.has("column") ? "column" : ""}"><main class="col"><div id="app">${body}</div></main><script id="markdown" type="application/json">${JSON.stringify(MD()).replace(/</g, "\\u003c")}</script><script type="module" src="/entry.js"></script></body></html>`, { headers: { "content-type": "text/html", "content-security-policy": CSP } });
  } });
  page = await (await import("../scripts/cdp")).launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const frames = "await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));await new Promise(r => setTimeout(r, 150));";
async function open(width = 390, query = "") {
  const p = page!; await p.viewport(width, 844, true); await p.goto(`http://127.0.0.1:${server!.port}/${query}`);
  for (let i = 0; i < 100; i++) { if (await p.eval<boolean>("!!document.querySelector('.table-more')")) break; await p.sleep(20); }
  await p.eval(`(async()=>{${frames}})()`);
}
type Seen = { scrolls: boolean; hints: number; gap: number; position: string; transform: string; over: string[]; issues: string[] };
// where the line is, compared with its table, and which words of the page lie over its text
const look = (): Promise<Seen> => page!.eval<Seen>(`(() => {
  const w = document.querySelector('.table-wrap'), hints = [...document.querySelectorAll('.table-more')], hint = hints[0];
  const scrolls = w.scrollWidth > w.clientWidth + 2;
  const issues = window.__issues ?? ['fixture not ready'];
  if (!hint) return { scrolls, hints: 0, gap: NaN, over: [], issues };
  const gap = hint.getBoundingClientRect().top - w.getBoundingClientRect().bottom;
  const mine = document.createRange(); mine.selectNodeContents(hint);
  const lines = [...mine.getClientRects()], over = [];
  const walk = document.createTreeWalker(document.querySelector('.dh-doc'), NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    if (hint.contains(n) || !n.nodeValue.trim()) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const a of r.getClientRects()) for (const b of lines) if (a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5) { over.push(n.nodeValue.trim().slice(0, 30)); break; }
  }
  const style = getComputedStyle(hint);
  return { scrolls, hints: hints.length, gap, position: style.position, transform: style.transform, over: [...new Set(over)], issues };
})()`);
// Geometry can happen to be right until the next layout. Also require the root fix: ordinary flow, no transform.
const sits = (s: Seen) => { expect(s.hints).toBe(1); expect(Math.abs(s.gap)).toBeLessThanOrEqual(2); expect(s.over).toEqual([]); expect(s.position).toBe("static"); expect(s.transform).toBe("none"); expect(s.issues).toEqual([]); };
async function evidence(name: string, seen: Seen) {
  if (process.env.DH_TABLE_HINT_REPORT) console.log(name, JSON.stringify(seen));
  const shots = process.env.DH_TABLE_HINT_SHOTS;
  if (shots) { mkdirSync(shots, { recursive: true }); await page!.shot(join(shots, `${name}.png`)); }
}

describe.skipIf(!withBrowser)("the swipe line stays under its table and covers nothing", () => {
  test("first open: it is at the bottom of the table, over no text", async () => {
    await open(); const s = await look();
    await evidence("first-open", s);
    expect(s.scrolls).toBe(true); sits(s);
  }, 60000);
  test("a block added above the table, then one after it: it follows the table", async () => {
    await open();
    // Preserve the wrapper: remounting it would let the first size observation repair an old absolute hint.
    await page!.eval(`(async()=>{window.__table=document.querySelector('.table-wrap');const p=document.createElement('p');p.textContent='A message added above the table, long enough to wrap over several lines on a phone.';window.__table.before(p);${frames}})()`);
    const above = await look(); await evidence("added-above", above);
    await page!.eval(`(async()=>{const p=document.createElement('p');p.textContent='A later message after the list.';document.querySelector('.dh-doc').append(p);${frames}})()`);
    const after = await look(); await evidence("added-after", after);
    expect(await page!.eval<boolean>("window.__table === document.querySelector('.table-wrap')")).toBe(true);
    for (const s of [above, after]) { expect(s.scrolls).toBe(true); sits(s); }
  }, 60000);
  test("the window goes 390, 900, 600, 390: the line is under the table at each width (and absent when the table fits)", async () => {
    await open();
    const states: Seen[] = [];
    for (const w of [390, 900, 600, 390]) {
      await page!.viewport(w, 844, true); await page!.eval(`(async()=>{${frames}})()`);
      const s = await look();
      await evidence(`width-${w}-${states.length}`, s); states.push(s);
      if (w === 390) expect(s.scrolls).toBe(true);
      if (w === 900) expect(s.scrolls).toBe(false);
    }
    for (const s of states) { if (s.scrolls) sits(s); else { expect(s.hints).toBe(0); expect(s.issues).toEqual([]); } }
  }, 60000);
  test("adding the line moves nothing after it (the room is the margin under the table)", async () => {
    await open();
    const tops = () => page!.eval<number[]>(`[...document.querySelectorAll('h2, .dh-doc > p:not(.table-more), ul')].map(e => Math.round(e.getBoundingClientRect().top * 10) / 10)`);
    for (const next of [below, "A paragraph directly below the table.", "- a list directly below the table", ""]) {
      await page!.eval(`(async()=>{window.__set(${JSON.stringify(table)}+'\\n\\n'+${JSON.stringify(next)});document.querySelector('.table-wrap').dispatchEvent(new Event('scroll'));${frames}})()`);
      sits(await look());
      const withLine = await tops();
      const height = await page!.eval<number>("document.querySelector('.dh-doc').getBoundingClientRect().height");
      await page!.eval(`document.querySelector('.table-more').remove()`);
      expect(await tops()).toEqual(withLine);
      expect(await page!.eval<number>("document.querySelector('.dh-doc').getBoundingClientRect().height")).toBe(height);
    }
  }, 60000);
  test("a host switches its chat to a column layout while messages arrive", async () => {
    await open();
    await page!.eval(`(async()=>{document.body.classList.add('chat-flow');const p=document.createElement('p');p.textContent='Another message above the same table.';document.querySelector('.table-wrap').before(p);${frames}})()`);
    const s = await look(); await evidence("chat-layout", s); sits(s);
  }, 60000);
  test("a block above an already placed hint grows without a scroll or table size change", async () => {
    await open(390, "?column");
    const bounds = () => page!.eval<number[]>("(()=>{const r=document.querySelector('.table-wrap').getBoundingClientRect();return [r.width,r.height,r.top]})()");
    const before = await bounds();
    await page!.eval(`(async()=>{document.querySelector('.dh-doc > p').textContent='A long message above the table. '.repeat(12);${frames}})()`);
    const after = await bounds(), s = await look(); await evidence("grown-above", s);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2)); expect(after[2]).toBeGreaterThan(before[2]); sits(s);
  }, 60000);
  test("a table in a frame keeps its hint below it, also in dark mode, and print hides it and the fades", async () => {
    await open();
    await page!.eval(`(async()=>{const app=document.getElementById('app'),frame=document.createElement('section');frame.className='frame';app.before(frame);frame.append(app);dispatchEvent(new Event('resize'));${frames}})()`);
    sits(await look());
    await page!.dark(true); sits(await look());
    await page!.send("Emulation.setEmulatedMedia", { media: "print", features: [] });
    expect(await page!.eval<string>("getComputedStyle(document.querySelector('.table-more')).display")).toBe("none");
    expect(await page!.eval<string>("getComputedStyle(document.querySelector('.table-wrap')).maskImage")).toBe("none");
    await page!.send("Emulation.setEmulatedMedia", { media: "screen", features: [] });
  }, 60000);
  test("a chart table with no bottom margin gives the hint its own line", async () => {
    await open();
    await page!.eval(`(async()=>{const w=document.querySelector('.table-wrap'),details=document.createElement('details');details.className='chart-table';details.open=true;w.before(details);details.append(w);${frames}})()`);
    sits(await look());
    expect(await page!.eval<number>(`(()=>{const d=document.querySelector('.chart-table'),before=d.getBoundingClientRect().height;d.querySelector('.table-more').remove();return before-d.getBoundingClientRect().height})()`)).toBe(18);
  }, 60000);
});

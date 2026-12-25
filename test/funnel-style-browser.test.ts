// The funnel's style toggle in a real browser (pass 20, lane fun): the two buttons are one 32 px row that does not wrap at a phone's width,
// a click (and the keyboard) switches the look, the bars glide from one look to the other, the writer's `style:` is the start, and a second
// funnel on the page keeps its own look. Chrome only (real input through scripts/cdp).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index"; // parsed here (the browser bundle has no Bun YAML); the document travels as data
import { inspectFunnel } from "./funnel-geometry";
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "..");
const ROWS = "data:\n  - [Visited the site, 48200]\n  - [Opened a product page, 19600]\n  - [Created an account, 8700]\n  - [Paid, 1350]\n";
const BASE_MD = `# Funnels\n\n\`\`\`chart\nkind: funnel\ntitle: First\n${ROWS}\`\`\`\n\n\`\`\`chart\nkind: funnel\ntitle: Second\nstyle: funnel\n${ROWS}\`\`\`\n\n\`\`\`chart\nkind: funnel\ntitle: Legend and changing steps\nlegend: { at: right }\ndata:\n  - [Visited the site, 48200]\n  - [A stage with a long name that must wrap without losing any of its words, 19600]\n  - [Paid, 1350]\nsteps:\n  - title: Before\n  - title: After\n    data:\n      - [Visited the site, 49500]\n      - [A stage with a long name that must wrap without losing any of its words, 20100]\n      - [Paid, 1720]\n\`\`\`\n`;
const MD=BASE_MD+`\n\`\`\`chart\nkind: funnel\ntitle: Short labels and full counts\nstyle: funnel\nlegend: off\ndata:\n  - [A, 48200]\n  - [B, 19600]\n\`\`\`\n\n\`\`\`chart\nkind: funnel\ntitle: Large counts with a note\nlegend: off\ndata:\n  - [Visitors to the website, 4820000000]\n  - [Registered users, 1960000000]\nannotations:\n  - { kind: note, on: Visitors to the website, label: Note, text: The full count stays readable. }\nsteps:\n  - title: Before\n  - title: After\n    data:\n      - [Visitors to the website, 111111111111111]\n      - [Registered users, 1111111111111]\n\`\`\`\n`;
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-funnel-style-"));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${JSON.stringify(join(root, "node_modules/react"))}; import {createRoot} from ${JSON.stringify(join(root, "node_modules/react-dom/client"))}; import {DhDocument} from ${JSON.stringify(join(root, "src/react/index"))}; createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:${JSON.stringify(parse(MD))}}));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", naming: "[name].[ext]" });
  if (!result.success) throw new Error(result.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}");
  writeFileSync(join(dir, "index.html"), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script src="fixture.js" type="module"></script>');
  writeFileSync(join(dir, "contrast.html"), '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="styles.css"><div class="dh-doc" id="d"><svg id="s" width="100" height="40"></svg></div>');
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) { const path = new URL(req.url).pathname; const name = path === "/" ? "index.html" : path.slice(1); if (!["index.html", "fixture.js", "styles.css", "contrast.html"].includes(name)) return new Response("", { status: 404 }); return new Response(Bun.file(join(dir, name)), { headers: { "Content-Type": name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "text/html" } }); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
const q = <T,>(expr: string) => page!.eval<T>(expr);
const chart = (n: number) => `document.querySelectorAll('.ck')[${n}]`;
async function load(w: number) {
  await page!.viewport(w, 900, w < 480);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 80; i++) { if (await q<boolean>(`document.querySelectorAll('.ck svg').length >= 2`)) break; await page!.sleep(50); }
  await page!.sleep(500);
}
const pressed = (n: number) => q<string>(`[...${chart(n)}.querySelectorAll('[data-dh-slot="funnel-style"] button')].map(b => b.textContent + ':' + b.getAttribute('aria-pressed')).join(' ')`);
const bar = (n: number) => q<string>(`${chart(n)}.querySelector('[data-key="stage:1"]').getAttribute('d')`);
const centred = (d: string) => { const v = d.match(/-?\d+\.?\d*/g)!.map(Number); return { mid: (v[0] + v[2]) / 2, left: v[0], top: v[1], h: v[4] - v[1] }; };
describe("the funnel style toggle", () => {
  for (const w of [390, 1280]) test.skipIf(!enabled)(`at ${w}: one labelled row, two buttons of at least 32 px, no wrap; the writer's style is pressed`, async () => {
    await load(w);
    expect(await pressed(0)).toBe("Bars:true Funnel:false");
    expect(await pressed(1)).toBe("Bars:false Funnel:true");
    const m = await q<{ h: number[]; tops: number[]; label: string | null; line: boolean; fits: boolean }>(`(() => { const row = ${chart(0)}.querySelector('[data-dh-slot="funnel-style"]'); const bs = [...row.querySelectorAll('button')]; return { h: bs.map(b => b.getBoundingClientRect().height), tops: bs.map(b => Math.round(b.getBoundingClientRect().top)), label: row.getAttribute('aria-label'), line: row.parentElement.className === 'dh-selector-line', fits: row.scrollWidth <= row.clientWidth + 1 }; })()`);
    expect(m.label).toBe("Funnel style"); expect(m.line).toBe(true);
    for (const h of m.h) expect(h).toBeGreaterThanOrEqual(32); expect(new Set(m.tops).size).toBe(1); expect(m.fits).toBe(true);
    if (w === 390) for (const h of m.h) expect(h).toBeLessThanOrEqual(34);
  }, 60000);
  // p21e (Kirin: no circles, keep the drop-off) and p21g (a true funnel): Bars share one left edge; Funnel has taller bands centred on one axis and a drop-off shape between them
  test.skipIf(!enabled)("a click switches the look (taller bands centred on one axis with the drop-off between them, no circles), and back; the other chart does not change", async () => {
    await load(1280);
    const first0 = await q<string>(`${chart(0)}.querySelector('[data-key="stage:0"]').getAttribute('d')`);
    const before = centred(await bar(0)), other = await bar(1);
    expect(Math.abs(before.left - centred(first0).left)).toBeLessThan(0.5); // one left edge
    expect(await q<number>(`${chart(0)}.querySelectorAll('[data-key$=":lost"].kd-ghost').length`)).toBe(3); // Bars: an outline bar for each drop-off, none for the first stage
    expect(await q<number>(`${chart(0)}.querySelectorAll('[data-key$=":drop"]').length`)).toBe(3); // and the percent of each
    await q(`[...${chart(0)}.querySelectorAll('[data-dh-slot="funnel-style"] button')][1].click()`);
    await page!.sleep(1400);
    expect(await pressed(0)).toBe("Bars:false Funnel:true");
    const after = centred(await bar(0)), first = await q<string>(`${chart(0)}.querySelector('[data-key="stage:0"]').getAttribute('d')`);
    expect(after.h - before.h).toBeGreaterThan(10); // the bands are taller
    expect(Math.abs(after.mid - centred(first).mid)).toBeLessThan(0.5); expect(after.left).toBeGreaterThan(before.left + 1); // centred on one axis: the narrower band starts to the right of the widest one's left edge
    expect(Math.abs(centred(first).mid - centred(first0).mid)).toBeLessThan(0.5); // the axis is the middle of the widest bar, which does not move
    expect(await q<number>(`${chart(0)}.querySelectorAll('[data-key$=":drop"]').length`)).toBe(0); // the Funnel look has the shape between its bands instead
    expect(await q<number>(`${chart(0)}.querySelectorAll('circle.kd-st-badge').length`)).toBe(0);
    expect(await q<number>(`${chart(0)}.querySelectorAll('[data-key$=":lost"]').length`)).toBe(3);
    expect(await bar(1)).toBe(other);
    await q(`[...${chart(0)}.querySelectorAll('[data-dh-slot="funnel-style"] button')][0].click()`);
    await page!.sleep(1400);
    expect(await pressed(0)).toBe("Bars:true Funnel:false"); expect(centred(await bar(0)).h).toBeCloseTo(before.h, 0);
  }, 60000);
  test.skipIf(!enabled)("the bars glide: a bar is between its two places a moment after the click", async () => {
    await load(1280);
    const a = centred(await bar(0)).h; // p21e: the looks share the left edge; the band height glides
    await q(`[...${chart(0)}.querySelectorAll('[data-dh-slot="funnel-style"] button')][1].click()`);
    const seen: number[] = [];
    for (let i = 0; i < 30; i++) { seen.push(centred(await bar(0)).h); await page!.sleep(25); }
    const b = seen[seen.length - 1];
    expect(Math.abs(b - a)).toBeGreaterThan(5);
    expect(seen.some((x) => Math.min(a, b) + 1 < x && x < Math.max(a, b) - 1)).toBe(true);
  }, 60000);
  for (const [from, to, w] of [[0, 1, 1280], [1, 0, 1280], [0, 1, 390], [1, 0, 390]] as const) test.skipIf(!enabled)(`switching ${from ? "Funnel to Bars" : "Bars to Funnel"} at ${w}: in every frame no visible word overlaps a bar, neck or ghost`, async () => {
    await load(w);
    const btn = (i: number) => `[...${chart(0)}.querySelectorAll('[data-dh-slot="funnel-style"] button')][${i}].click()`;
    if (from === 1) { await q(btn(1)); await page!.sleep(1600); }
    await q(`window.__frames = []; (() => { const c = ${chart(0)}; const t0 = performance.now(); const tick = () => { const shapes = [...c.querySelectorAll('path[data-key^="stage:"]')].filter((p) => !(innerWidth < 560 && p.classList.contains('kd-neck'))).map((p) => { const r = p.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, +getComputedStyle(p).opacity]; }).filter((r) => r[4] > 0.02);
      const hits = []; let words = 0; for (const t of c.querySelectorAll('text[data-key^="stage:"]')) { const o = +getComputedStyle(t).opacity; if (o <= 0.05) continue; words++; const r = t.getBoundingClientRect(); for (const sh of shapes) { const ox = Math.min(r.right, sh[2]) - Math.max(r.left, sh[0]), oy = Math.min(r.bottom, sh[3]) - Math.max(r.top, sh[1]); if (ox > 1.5 && oy > 1.5) hits.push(t.getAttribute("data-key") + " " + Math.round(ox) + "x" + Math.round(oy)); } }
      window.__frames.push({ t: Math.round(performance.now() - t0), words, hits }); if (performance.now() - t0 < 1700) requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()`);
    await q(btn(to)); await page!.sleep(1900);
    const frames = await q<{ t: number; words: number; hits: string[] }[]>("window.__frames");
    expect(frames.length).toBeGreaterThan(10);
    expect(frames.flatMap((f) => f.hits.map((h) => f.t + "ms " + h))).toEqual([]);
    expect(frames.some((f) => f.words > 0)).toBe(true);
  }, 60000);
  test.skipIf(!enabled)("the keyboard: Space on the focused Funnel button switches", async () => {
    await load(1280);
    await q(`[...${chart(0)}.querySelectorAll('[data-dh-slot="funnel-style"] button')][1].focus()`);
    await page!.key(" ", "Space", 32);
    await page!.sleep(1200);
    expect(await pressed(0)).toBe("Bars:false Funnel:true");
    expect(await q<string>(`document.activeElement.textContent`)).toBe("Funnel");
  }, 60000);
  for (const w of [390, 1378]) for (const dark of [false, true]) test.skipIf(!enabled)(`at ${w}, ${dark ? "dark" : "light"}: readable numbers, wrapped names, legend hide/show and data steps work in both looks`, async () => {
    await page!.dark(dark); await load(w);
    for (const style of ["Bars", "Funnel"]) {
      await q(`[...${chart(2)}.querySelectorAll('[data-dh-slot="funnel-style"] button')].find(b=>b.textContent === ${JSON.stringify(style)}).click()`); await page!.sleep(1100);
      const bad = await q<string[]>(`(() => { const c=${chart(2)}, svg=c.querySelector('svg'), area=svg.getBoundingClientRect(), ts=[...svg.querySelectorAll('text[data-key^="stage:"]')].filter(t=>+getComputedStyle(t).opacity>.05), out=[];
        for(let i=0;i<ts.length;i++){const t=ts[i],r=t.getBoundingClientRect();if(parseFloat(getComputedStyle(t).fontSize)<13)out.push('small '+t.dataset.key); /* p21g TYPE: the data scale: counts 16, names 14, shares 13 px */ if(r.left<area.left-1||r.right>area.right+1||r.top<area.top-1||r.bottom>area.bottom+1)out.push('outside '+t.dataset.key);
          for(let j=i+1;j<ts.length;j++){const b=ts[j].getBoundingClientRect();if(Math.min(r.right,b.right)-Math.max(r.left,b.left)>1&&Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1)out.push(t.dataset.key+' touches '+ts[j].dataset.key);}}
        return out; })()`);
      expect(bad).toEqual([]);
      const proof=await q<ReturnType<typeof inspectFunnel>>(`(${inspectFunnel.toString()})(${chart(2)})`);
      expect([...proof.decorContacts,...proof.lineContacts]).toEqual([]);
      if (w >= 560) { // p21g TYPE: a name is ONE line, whole or cut with an ellipsis (the card keeps the whole name); p21j: under 560 px a name wraps and is never cut (funnel-phone-browser.test.ts)
        const full = "Astagewithalongnamethatmustwrapwithoutlosinganyofitswords", got = await q<string>(`${chart(2)}.querySelector('[data-key="stage:1:name"]').textContent.replace(/\\s/g,'')`);
        expect(got === full || (got.endsWith("…") && full.startsWith(got.slice(0, -1)))).toBe(true);
        expect(await q<number>(`${chart(2)}.querySelector('[data-key="stage:1:name"]').querySelectorAll('tspan').length`)).toBeLessThanOrEqual(1); }
      const before = await q<string>(`${chart(2)}.querySelector('[data-key="stage:0"]').getAttribute('d')`);
      const height = await q<string>(`${chart(2)}.querySelector('svg').getAttribute('height')`);
      await q(`${chart(2)}.querySelector('[data-hit="key:c1"]').click()`); await page!.sleep(1100);
      expect(await q<string>(`${chart(2)}.querySelector('[data-hit="key:c1"]').getAttribute('aria-pressed')`)).toBe("false");
      expect(await q<boolean>(`!!${chart(2)}.querySelector('[data-key="stage:1"]')`)).toBe(false);
      expect(await q<string>(`${chart(2)}.querySelector('[data-key="stage:0"]').getAttribute('d')`)).toBe(before);
      expect(await q<string>(`${chart(2)}.querySelector('svg').getAttribute('height')`)).toBe(height);
      await q(`${chart(2)}.querySelector('.chart-mark-all').click()`); await page!.sleep(1100);
      expect(await q<boolean>(`!!${chart(2)}.querySelector('[data-key="stage:1"]')`)).toBe(true);
      await q(`[...${chart(2)}.querySelectorAll('button')].find(b=>b.textContent.includes('Next')).click()`); await page!.sleep(1100);
      expect(await q<string>(`${chart(2)}.querySelector('[data-key="stage:0:val"]').textContent`)).toBe("49,500");
      await q(`[...${chart(2)}.querySelectorAll('button')].find(b=>b.textContent.includes('Back')).click()`); await page!.sleep(1100);
    }
    await page!.dark(false);
  }, 60000);
  for(const w of [360,390,1378])for(const dark of [false,true])test.skipIf(!enabled)(`budget at ${w}, ${dark?"dark":"light"}: short labels and long counts clear every band, leader, link, badge and note`,async()=>{
    await page!.dark(dark);await load(w);
    for(const index of [3,4]) {
      if(w<480)await q(`${chart(index)}.style.maxWidth='302px'`); // an actual 268 px plot, including the card's padding
      await page!.sleep(600);
      for(const style of ["Bars","Funnel"]) {
        await q(`[...${chart(index)}.querySelectorAll('[data-dh-slot="funnel-style"] button')].find(b=>b.textContent===${JSON.stringify(style)}).click()`);await page!.sleep(1100);
        const proof=await q<ReturnType<typeof inspectFunnel>>(`(${inspectFunnel.toString()})(${chart(index)})`);
        const phoneNeck = (c: string[]) => w < 560 && style === "Funnel" && /:lost$/.test(c[1]); // p21j: on a phone the words sit above each band and the neck passes behind them
        { const hits = [...proof.collisions.filter((c) => !phoneNeck(c)),...proof.decorContacts,...proof.lineContacts]; expect(hits, `${style} ${w} chart ${index}: ${JSON.stringify(hits)}`).toEqual([]); }expect(proof.overflow).toEqual([]);if(w>=560){expect(proof.align).toBe(true);expect(style==="Bars"?proof.barOrigin:proof.axis).toBe(true);expect(proof.drops).toBe(style==="Bars"?1:0);}expect(proof.minNumbers).toBeGreaterThanOrEqual(13); // p21g TYPE: counts 16 px, shares 13 px (was 15)
        if(w>=560)expect(await q<boolean>(`[...${chart(index)}.querySelectorAll('.kd-st-lead')].every(p=>p.getTotalLength()===0||p.getPointAtLength(p.getTotalLength()).x>p.getPointAtLength(0).x)`)).toBe(true);
        expect(await q<string>(`${chart(index)}.querySelector('[data-key="stage:0:val"]').textContent`)).toBe(index===3?"48,200":"4,820,000,000");
        if(index===4) {
          await q(`[...${chart(index)}.querySelectorAll('button')].find(b=>b.textContent.includes('Next')).click()`);await page!.sleep(1100);
          const next=await q<ReturnType<typeof inspectFunnel>>(`(${inspectFunnel.toString()})(${chart(index)})`);
          { const hits = [...next.collisions.filter((c) => !phoneNeck(c)),...next.decorContacts,...next.lineContacts]; expect(hits, `${style} ${w} next step: ${JSON.stringify(hits)} ${JSON.stringify(next.text.filter((t) => /stage:1/.test(t.key)).map((t) => [t.key, t.text, Math.round(t.box.x), Math.round(t.box.y), Math.round(t.box.w), Math.round(t.box.h)]))} notes ${JSON.stringify(next.notes.map((n) => [n.key, Math.round(n.box.x), Math.round(n.box.y), Math.round(n.box.w)]))}`).toEqual([]); }expect(next.overflow, `${style} ${w} next step overflow`).toEqual([]);
          expect(await q<string>(`${chart(index)}.querySelector('[data-key="stage:0:val"]').textContent`)).toBe("111,111,111,111,111");
          await q(`[...${chart(index)}.querySelectorAll('button')].find(b=>b.textContent.includes('Back')).click()`);await page!.sleep(1100);
        }
      }
    }
    await page!.dark(false);
  },60000);
});

// round 2 (victor): the fills and edges that carry the funnel's shape reach 3:1 against the page, every tone, light and dark, bars look and funnel look
describe("the funnel's colours", () => {
  const TONES = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "acc", "good", "warn", "bad", "muted"];
  for (const scheme of ["light", "dark"]) test.skipIf(!enabled)(`${scheme}: every bar fill (dark only: in light the EDGE carries the 3:1), every bar edge, the ghost's dashed edge and the neck's edge are at least 3:1 on the chart surface`, async () => {
    await page!.dark(scheme === "dark");
    await page!.goto(`http://127.0.0.1:${server!.port}/contrast.html`);
    const rows = await q<{ t: string; what: string; fill: number; stroke: number }[]>(`(() => {
      const d = document.getElementById("d"), s = document.getElementById("s"), cv = document.createElement("canvas"); cv.width = cv.height = 1; const x = cv.getContext("2d", { willReadFrequently: true });
      const rgb = (c) => { x.fillStyle = "#000"; x.fillRect(0, 0, 1, 1); x.fillStyle = c; x.fillRect(0, 0, 1, 1); const v = x.getImageData(0, 0, 1, 1).data; return [v[0] / 255, v[1] / 255, v[2] / 255]; };
      const lum = (c) => { const f = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
      const ratio = (a, b) => { const p = lum(a), r = lum(b); return (Math.max(p, r) + 0.05) / (Math.min(p, r) + 0.05); };
      const surf = rgb(getComputedStyle(d).getPropertyValue("--surface").trim()), out = [];
      for (const t of ${JSON.stringify(TONES)}) for (const [what, cls] of [["bar 1", "kd-b100"], ["bar last", "kd-b88"], ["ghost", "kd-lost kd-ghost"], ["neck", "kd-lost kd-neck"], ["badge", "kd-st-badge"], ["leader", "kd-st-lead"], ["link", "kd-st-link"]]) {
        const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("class", "kd-fun " + cls + " kd-t-" + t); s.appendChild(p);
        const cs = getComputedStyle(p); out.push({ t, what, fill: ratio(rgb(cs.fill), surf), stroke: cs.stroke === "none" ? 0 : ratio(rgb(cs.stroke), surf) }); p.remove();
      }
      for (const cls of ["kd-st-drop", "kd-st-drop kd-st-rise"]) { // the drop-off percent is small text: 4.5:1
        const tx = document.createElementNS("http://www.w3.org/2000/svg", "text"); tx.setAttribute("class", cls); s.appendChild(tx);
        out.push({ t: "text", what: cls, fill: ratio(rgb(getComputedStyle(tx).fill), surf), stroke: 99 }); tx.remove();
      }
      return out; })()`);
    for (const r of rows) {
      if (r.t === "text") { expect(r.fill, `${scheme} ${r.what} text`).toBeGreaterThanOrEqual(4.5); continue; }
      if (r.what.startsWith("bar") && scheme === "dark") expect(r.fill, `${scheme} ${r.t} ${r.what} fill`).toBeGreaterThanOrEqual(3); // pass 21h: in light a bar is the full Chart.js colour, which may be lighter than 3:1; its EDGE (below) is 3:1
      expect(r.stroke, `${scheme} ${r.t} ${r.what} edge`).toBeGreaterThanOrEqual(3);
    }
    await page!.dark(false);
  }, 60000);
});

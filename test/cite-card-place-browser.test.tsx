// p21g review 1, finding 3: on the first desktop open a citation's card was measured as the full-width sheet (its first state) and then
// drawn compact at the left margin, away from its mark, so moving toward it closed it. The card must be measured compact: its middle is the mark's.
// Also finding 5b: a card's Close on touch is a 44 px target.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const MD = "A source [@one] sits in the middle of this line.\n\n```references\n- id: one\n  author: Doe, Jane\n  title: A source about markers\n  year: 2026\n```\n";
let dir = "", page: Page | undefined, server: ReturnType<typeof Bun.serve> | undefined;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-citeplace-"));
  const entry = join(dir, "entry.tsx"), repo = resolve(import.meta.dir, "..");
  writeFileSync(entry, `import React from ${JSON.stringify(join(repo, "node_modules/react"))};import {createRoot} from ${JSON.stringify(join(repo, "node_modules/react-dom/client"))};import {DhDocument} from ${JSON.stringify(join(repo, "src/react/index"))};
createRoot(document.getElementById("root")).render(React.createElement("main",{className:"dh-doc",style:{width:"min(900px, 100% - 32px)",margin:"16px auto",textAlign:"center"}},React.createElement(DhDocument,{doc:${JSON.stringify(parse(MD))}})));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser" });
  if (!result.success) throw new Error(result.logs.map(String).join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss());
  writeFileSync(join(dir, "index.html"), '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="styles.css"></head><body><div id="root"></div><script type="module" src="entry.js"></script></body></html>');
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) { const name = new URL(req.url).pathname.slice(1) || "index.html", f = Bun.file(join(dir, name)); return (await f.exists()) ? new Response(f) : new Response("", { status: 404 }); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const MEASURE = `(async()=>{const wait=(t)=>new Promise(r=>setTimeout(r,t));const m=document.querySelector('.cite-mark');m.scrollIntoView({block:'center'});await wait(200);m.focus();m.click();await wait(500);
  const c=document.querySelector('.cite-card'),mr=m.getBoundingClientRect(),cr=c.getBoundingClientRect(),close=[...c.querySelectorAll('button,a')].map(b=>Math.round(b.getBoundingClientRect().height));
  return {sheet:c.classList.contains('dh-pop-sheet'),markMid:mr.left+mr.width/2,cardMid:cr.left+cr.width/2,left:cr.left,right:cr.right,w:cr.width,vw:innerWidth,btn:close};})()`;
describe.skipIf(!enabled)("the citation card in a browser", () => {
  test("laptop 1280, first open: the card is compact and centred on its mark", async () => {
    const p = page!; await p.viewport(1280, 800, false); await p.goto(`http://127.0.0.1:${server!.port}/`);
    await p.eval("new Promise((res,rej)=>{const s=Date.now();const t=()=>document.querySelector('.cite-mark')?res(true):Date.now()-s>10000?rej(new Error('no mark')):setTimeout(t,50);t();})");
    const r = await p.eval<any>(MEASURE);
    expect(r.sheet).toBe(false);
    expect(r.w).toBeLessThan(400);
    expect(Math.abs(r.cardMid - r.markMid)).toBeLessThan(4);
  });
  test("phone 390 (touch): the card is a sheet and its buttons are at least 44 px tall", async () => {
    const p = page!; await p.viewport(390, 844, true); await p.goto(`http://127.0.0.1:${server!.port}/`);
    await p.eval("new Promise((res,rej)=>{const s=Date.now();const t=()=>document.querySelector('.cite-mark')?res(true):Date.now()-s>10000?rej(new Error('no mark')):setTimeout(t,50);t();})");
    const r = await p.eval<any>(MEASURE);
    expect(r.sheet).toBe(true);
    for (const h of r.btn) expect(h).toBeGreaterThanOrEqual(44);
  });
  test("phone 390: the sheet covers neither the tapped mark nor the reference entry it points to (round 5)", async () => {
    const p = page!; await p.viewport(390, 844, true); await p.goto(`http://127.0.0.1:${server!.port}/`);
    await p.eval("new Promise((res,rej)=>{const s=Date.now();const t=()=>document.querySelector('.cite-mark')?res(true):Date.now()-s>10000?rej(new Error('no mark')):setTimeout(t,50);t();})");
    // the entry is near the bottom of the screen, where a bottom sheet would land on it
    const r = await p.eval<any>(`(async()=>{const wait=(t)=>new Promise(r=>setTimeout(r,t));document.body.style.paddingBottom='150vh';const hd=document.createElement('nav');hd.id='fake-nav';hd.style.cssText='position:fixed;top:0;left:0;right:0;height:56px;z-index:5;background:#fff';document.body.appendChild(hd);const m=document.querySelector('.cite-mark'),e=document.querySelector('[data-note-id="'+m.dataset.noteId+'"]:not([data-note-mark])');
      window.scrollBy(0,e.getBoundingClientRect().bottom-(innerHeight-70));await wait(300);m.focus();m.click();await wait(500);
      const rc=(x)=>{const r=x.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom};},c=document.querySelector('.cite-card');return {card:rc(c),mark:rc(m),entry:rc(e),nav:rc(hd),vh:innerHeight};})()`);
    const hit = (a: any, b: any) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
    expect(hit(r.card, r.mark), "the sheet is over the tapped mark " + JSON.stringify(r)).toBe(false);
    expect(hit(r.card, r.entry), "the sheet is over the entry it points to " + JSON.stringify(r)).toBe(false);
    expect(hit(r.card, r.nav), "the sheet is over the page's fixed header or nav " + JSON.stringify(r)).toBe(false);
    expect(r.card.t >= 0 && r.card.b <= r.vh, "the sheet is on the screen").toBe(true);
  });
});

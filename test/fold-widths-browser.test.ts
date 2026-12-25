// Pass 21i (fold sizes): on the Format page, parts stuck out of their section's frame between phone and laptop widths: the calculator
// by 3 to 17 px at 412 to 740, a state machine and an ER diagram by 16 to 25 px at 360 to 560, a dense table by 3 px at 412. A part
// that grows past its column (the phone's edge-to-edge animation, the phone's calculator, a wide table) now grows only to the inside
// of the nearest bordered ancestor (src/ui/frame-box.ts). With no frame it still uses the page, as before.
// The widths include folds and small tablets (344, 412, 600, 692, 717, 740, 841, 884), touch and mouse.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const MD = readFileSync(join(import.meta.dir, "fixtures/fold-widths.dh.md"), "utf8");
const FOLD_WIDTHS = [344, 360, 390, 412, 560, 600, 692, 717, 740, 768, 841, 884, 1280];
let dir = "", page: Page | undefined, server: ReturnType<typeof Bun.serve> | undefined;

// the host page: a centred main with side gutters; ?frame=1 puts the document in a bordered section (like the Format page's panes)
const HTML = `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="styles.css">
<style>main{max-width:960px;margin:0 auto;padding:0 18px}.frame{border:1px solid #ccd;border-radius:12px;padding:16px;margin:24px 0}@media (max-width:560px){.frame{padding:12px}}</style>
<script>window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));addEventListener('unhandledrejection',e=>__errs.push(String(e.reason)));const ce=console.error;console.error=(...a)=>{__errs.push(a.map(String).join(' '));ce(...a)};</script>
</head><body><div id="root"></div><script type="module" src="entry.js"></script></body></html>`;

beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-fold-"));
  const entry = join(dir, "entry.tsx"), repo = resolve(import.meta.dir, "..");
  writeFileSync(entry, `import React from ${JSON.stringify(join(repo, "node_modules/react"))};import {createRoot} from ${JSON.stringify(join(repo, "node_modules/react-dom/client"))};import {DhDocument} from ${JSON.stringify(join(repo, "src/react/index"))};
const q=new URLSearchParams(location.search),framed=q.has("frame"),far=q.has("far"),doc=React.createElement("div",{className:"dh-doc"},React.createElement(DhDocument,{doc:${JSON.stringify(parse(MD))}}));
createRoot(document.getElementById("root")).render(React.createElement("main",null,far?React.createElement("div",{style:{height:"400vh"}}):null,framed?React.createElement("section",{className:"frame"},doc):doc));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser" });
  if (!result.success) throw new Error(result.logs.map(String).join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss());
  writeFileSync(join(dir, "index.html"), HTML);
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) { const name = new URL(req.url).pathname.slice(1) || "index.html", f = Bun.file(join(dir, name)); return (await f.exists()) ? new Response(f) : new Response("", { status: 404 }); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const READY_FAR = "new Promise((res,rej)=>{const s=Date.now();const t=()=>document.querySelector('.scn')&&[...document.querySelectorAll('.dh-doc')].some(d=>d.style.getPropertyValue('--dh-bleed-w'))?res(true):Date.now()-s>15000?rej(new Error('no room on the document')):setTimeout(t,50);t();})";
const READY = "new Promise((res,rej)=>{const s=Date.now();const t=()=>document.querySelector('.scn')&&document.querySelector('.pc-calc')?res(true):Date.now()-s>15000?rej(new Error('parts not drawn')):setTimeout(t,50);t();})";
// every box of 60 by 30 or more (outside SVG) against its nearest bordered ancestor, unless a box between them scrolls or clips:
// how far it leaves that frame on either side (the owner's lead's check, out2.mjs)
const OUT = `(()=>{const framed=e=>{const s=getComputedStyle(e);return parseFloat(s.borderLeftWidth)>0&&parseFloat(s.borderRightWidth)>0&&s.borderLeftStyle!=='none'&&s.borderLeftColor!=='rgba(0, 0, 0, 0)'};const out=[];
  for(const e of document.querySelectorAll('main *')){if(e.closest('svg'))continue;const r=e.getBoundingClientRect();if(r.width<60||r.height<30)continue;let q=e.parentElement,sc=false;
    while(q&&q.tagName!=='MAIN'){const s=getComputedStyle(q);if(s.overflowX!=='visible'){sc=true;break}if(framed(q))break;q=q.parentElement}
    if(sc||!q||q.tagName==='MAIN')continue;const f=q.getBoundingClientRect(),d=Math.max(r.right-f.right,f.left-r.left);if(d>2)out.push(String(e.className).slice(0,40)+' +'+Math.round(d)+' in '+String(q.className).slice(0,30))}
  return [...new Set(out)];})()`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!enabled)("parts at fold and tablet widths", () => {
  for (const touch of [true, false]) {
    test(`${touch ? "touch" : "mouse"}: in a bordered section no part leaves the frame at ${FOLD_WIDTHS.join(", ")} px`, async () => {
      const p = page!; await p.viewport(692, 840, touch); await p.goto(`http://127.0.0.1:${server!.port}/?frame=1`); await p.eval(READY); await wait(600);
      const bad: string[] = [];
      for (const w of FOLD_WIDTHS) { await p.viewport(w, 840, touch); await wait(500); const o = await p.eval<string[]>(OUT); if (o.length) bad.push(`${w}: ${o.join(" | ")}`); }
      expect(bad, bad.join("\n")).toEqual([]);
    }, 120000);
  }

  test(`far down the page, before its parts hydrate (the Format page's case), no part leaves the frame at ${FOLD_WIDTHS.join(", ")} px`, async () => {
    const p = page!; await p.viewport(390, 840, true); await p.goto(`http://127.0.0.1:${server!.port}/?frame=1&far=1`); await p.eval(READY_FAR); await wait(600);
    // this page draws its parts at once; a server's page draws them as they come near the screen. Until then a part has no
    // room of its own (anim.tsx sets --bleed-l and --bleed-w once live): take it away at each width, so only the
    // document's room (--dh-bleed-l, --dh-bleed-w) and parts.css place it
    const STRIP = "(()=>{const s=[...document.querySelectorAll('.scn')];s.forEach(e=>{e.style.removeProperty('--bleed-l');e.style.removeProperty('--bleed-w')});return s.length})()";
    const bad: string[] = [];
    for (const w of FOLD_WIDTHS) { await p.viewport(w, 840, true); await wait(500); expect(await p.eval<number>(STRIP)).toBeGreaterThan(0); await wait(60); const o = await p.eval<string[]>(OUT); if (o.length) bad.push(`${w}: ${o.join(" | ")}`); }
    expect(bad, bad.join("\n")).toEqual([]);
  }, 120000);

  test("with no frame, the phone's state machine still runs edge to edge (390) and the calculator still takes the page less the gutters (692)", async () => {
    const p = page!; await p.viewport(390, 840, true); await p.goto(`http://127.0.0.1:${server!.port}/`); await p.eval(READY); await wait(600);
    const scn = await p.eval<{ l: number; w: number; vw: number }>("(()=>{const r=document.querySelector('.scn').getBoundingClientRect();return {l:r.left,w:r.width,vw:document.documentElement.clientWidth}})()");
    expect(Math.abs(scn.l)).toBeLessThan(1.5);
    expect(Math.abs(scn.w - scn.vw)).toBeLessThan(1.5);
    await p.viewport(692, 840, true); await wait(600);
    const fig = await p.eval<{ l: number; r: number; vw: number }>("(()=>{const r=document.querySelector('.pc-calc').closest('figure').getBoundingClientRect();return {l:r.left,r:r.right,vw:document.documentElement.clientWidth}})()");
    expect(Math.abs(fig.l - 16)).toBeLessThan(1.5);
    expect(Math.abs(fig.vw - fig.r - 16)).toBeLessThan(1.5);
  }, 60000);

  test("resized from 390 to 841 and back with no error, and nothing leaves the frame after", async () => {
    const p = page!; await p.viewport(390, 840, true); await p.goto(`http://127.0.0.1:${server!.port}/?frame=1`); await p.eval(READY); await wait(600);
    for (let w = 390; w <= 841; w += 41) { await p.viewport(w, 840, true); await wait(120); }
    await p.viewport(841, 840, true); await wait(300);
    for (let w = 841; w >= 390; w -= 41) { await p.viewport(w, 840, true); await wait(120); }
    await p.viewport(390, 840, true); await wait(600);
    expect(await p.eval<string[]>("window.__errs")).toEqual([]);
    expect(await p.eval<string[]>(OUT)).toEqual([]);
  }, 90000);
});

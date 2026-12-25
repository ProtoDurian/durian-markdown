// Pass 21j, lane ui (Kirin's test of 0.12.0): no scrollbar on a row of chips or segments, the Log options rows wrap, every two-way switch is the one sliding pill,
// and the chart's readout card never scrolls sideways. Real Chrome at 360, 656, 900 and 1280, with touch and with a mouse. Chrome only (scripts/cdp).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index";
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "..");
const MD = [
  "# Switches",
  "```log #log fold=off",
  "2026-11-20T18:09:03Z debug warming up the cache before the first request arrives from the gateway",
  "2026-11-20T18:09:03Z info ready",
  "2026-11-20T18:09:05Z warn slow",
  "2026-11-20T18:09:07Z error timeout",
  "@highlight line 2 [warn] \"the first sign that something was about to go wrong\"",
  "@highlight lines 3-4 [bad] \"every line from the slow call to the timeout, so the reader sees the whole failure\"",
  "```",
  "```json explore #json",
  "{\"order\":{\"sku\":\"tea\",\"qty\":2,\"paid\":true},\"items\":[1,2]}",
  "```",
  "```diff",
  "--- a/a.ts", "+++ b/a.ts", "@@ -1 +1 @@", "-const n = 1;", "+const n = 2;",
  "```",
  "```trace title=\"POST /checkout\" unit=ms",
  "web        POST /checkout        0 842",
  "  gateway  route /checkout       3 838",
  "  auth     verify.token          6  44",
  "```",
  "```chart",
  "kind: funnel\ntitle: Signup\ndata:\n  - [Visited the site, 48200]\n  - [Opened the sign-up page, 19600]\n  - [Created an account, 8700]\n  - [Paid, 1350]",
  "```",
  "```chart",
  JSON.stringify({ kind: "bar", title: "Deploys per weekday", x: { values: ["Mon", "Tue", "Wed", "Thu", "Fri"] }, series: [{ name: "Deploys", data: [14, 22, 19, 25, 11] }] }),
  "```",
  "```chart",
  "kind: bar\ntitle: Annotated weekday deploys\nx: { label: day, values: [Mon, Tue, Wed, Thu, Fri] }\ny: { label: deploys }\nseries:\n  - name: deploys\n    data: [14, 22, 19, 25, 11]\nannotations:\n  - { at: Mon, label: Freeze ends }\n  - { x: [Wed, Thu], label: Release week }\n  - { y: 20, label: Team target, tone: good }\n  - { on: Tue, label: Busy }\n  - { at: [Fri, 13], label: Quiet, kind: label }\n  - { on: Thu, label: Record, text: The most deploys this quarter., kind: note }",
  "```",
  "```chart",
  "kind: line\ntitle: Latency over the week\nx: { label: day, values: [Mon, Tue, Wed, Thu, Fri] }\ny: { label: ms }\nseries:\n  - name: p95\n    data: [210, 340, 280, 460, 300]\nannotations:\n  - { y: 400, label: Limit, tone: bad }\n  - { on: Fri, label: Calm }",
  "```",
].join("\n");
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-p21j-ui-"));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${JSON.stringify(join(root, "node_modules/react"))}; import {createRoot} from ${JSON.stringify(join(root, "node_modules/react-dom/client"))}; import {DhDocument} from ${JSON.stringify(join(root, "src/react/index"))}; createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:${JSON.stringify(parse(MD))}}));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", naming: "[name].[ext]" });
  if (!result.success) throw new Error(result.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}");
  writeFileSync(join(dir, "index.html"), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script type="module" src="fixture.js"></script>');
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) { const path = new URL(req.url).pathname; const name = path === "/" ? "index.html" : path.slice(1); if (!["index.html", "fixture.js", "styles.css"].includes(name)) return new Response("", { status: 404 }); return new Response(Bun.file(join(dir, name)), { headers: { "Content-Type": name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "text/html" } }); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
const q = <T,>(expr: string) => page!.eval<T>(expr);
async function load(w: number, touch: boolean) {
  await page!.viewport(w, 900, touch);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 60 && !(await q<boolean>(`!!document.querySelector(".dh-menu-btn")`)); i++) await page!.sleep(50);
  for (let i = 0; i < 100; i++) { await q(`window.scrollBy(0, 500)`); await page!.sleep(80); if (await q<number>(`document.querySelectorAll("svg.chart-svg").length`) >= 2) break; }
  await q(`window.scrollTo(0, 0)`); await page!.sleep(300);
}
/** every row of chips, segments or tabs that can scroll sideways: its height of horizontal bar (0 = none drawn) */
const ROWS = `(()=>{const sel='[data-dh-selector], .dx-chips, .lg-hl-list, .lg-levels, .lg-key-list, .tab-bar, .ed-tabs, .ide-tabs, .cmp-tabs, .site-nav';
 return [...document.querySelectorAll(sel)].filter((e)=>{const o=getComputedStyle(e).overflowX;return o==='auto'||o==='scroll';}).map((e)=>{const cs=getComputedStyle(e),bar=e.offsetHeight-e.clientHeight-parseFloat(cs.borderTopWidth)-parseFloat(cs.borderBottomWidth);return {name:e.className||e.tagName,bar:cs.scrollbarWidth==='none'?0:bar};});})()`;
/** every switch: the track's radius, the pill's insets and radius, and where the pressed button sits against the pill */
const SWITCHES = `(()=>[...document.querySelectorAll('.dh-pill, .pc-seg, .ck-seg')].filter((s)=>s.getClientRects().length).map((s)=>{
 const cs=getComputedStyle(s),b=getComputedStyle(s,'::before'),btns=[...s.children].filter((c)=>c.tagName==='BUTTON'),i=Math.max(0,btns.findIndex((x)=>x.getAttribute('aria-pressed')==='true')),sr=s.getBoundingClientRect(),n=btns.length,bw=parseFloat(cs.borderLeftWidth),inner=sr.width-2*bw,pw=(inner-6)/n,
 pill={l:sr.left+bw+3+i*pw,r:sr.left+bw+3+(i+1)*pw,t:sr.top+bw+3,b:sr.bottom-bw-3},pr=btns[i].getBoundingClientRect();
 return {name:s.className,n,trackR:cs.borderTopLeftRadius,pillR:b.borderTopLeftRadius,top:b.top,bottom:b.bottom,left:b.left,overflow:cs.overflowX+'/'+cs.overflowY,
  dl:Math.abs(pr.left-pill.l),dr:Math.abs(pr.right-pill.r),dt:Math.abs(pr.top-pill.t),db:Math.abs(pr.bottom-pill.b),pillH:pill.b-pill.t,trackH:sr.height,bh:pr.height,w:sr.width,fs:getComputedStyle(btns[0]).fontSize,pad:getComputedStyle(btns[0]).paddingLeft};}))()`;
const CONFIGS: [number, boolean][] = [[360, true], [656, true], [900, true], [1280, false], [900, false], [360, false]];
describe.skipIf(!enabled)("pass 21j ui: scrollbars, switches, readout card", () => {
  for (const [w, touch] of CONFIGS) {
    const tag = `${w} ${touch ? "touch" : "mouse"}`;
    test(`${tag}: no chip, segment or tab row shows a scrollbar; the Log options rows wrap`, async () => {
      await load(w, touch);
      const rows = await q<{ name: string; bar: number }[]>(ROWS);
      for (const r of rows) expect(r.bar, `${r.name} bar`).toBe(0);
      await q(`document.querySelector('.lg .dh-menu-btn').click()`); await page!.sleep(250);
      const m = await q<any>(`(()=>{const menu=document.querySelector('.dh-menu');if(!menu)return null;const rows=[...menu.querySelectorAll('[data-dh-selector]')].map((e)=>{const cs=getComputedStyle(e);return {name:e.className,wide:e.scrollWidth-e.clientWidth,wrap:cs.flexWrap,overflowX:cs.overflowX,grid:cs.display==='grid',bar:e.offsetHeight-e.clientHeight};});
        const cs=getComputedStyle(menu);return {rows,sheet:menu.classList.contains('dh-menu-sheet'),vbar:menu.offsetWidth-menu.clientWidth-parseFloat(cs.borderLeftWidth)-parseFloat(cs.borderRightWidth),sbw:cs.scrollbarWidth,hbar:menu.offsetHeight-menu.clientHeight-parseFloat(cs.borderTopWidth)-parseFloat(cs.borderBottomWidth),hwide:menu.scrollWidth-menu.clientWidth,culprit:[...menu.querySelectorAll("*")].filter((e)=>e.getBoundingClientRect().right>menu.getBoundingClientRect().left+menu.clientWidth+0.5).slice(0,4).map((e)=>e.tagName+"."+e.className+" "+Math.round(e.getBoundingClientRect().right-menu.getBoundingClientRect().left-menu.clientWidth)).join(" | ")};})()`);
      expect(m).not.toBeNull();
      expect(m.rows.length).toBeGreaterThanOrEqual(4);   // levels, times, lines, highlights
      for (const r of m.rows) { expect(r.wide, `${r.name} scrolls sideways`).toBeLessThanOrEqual(1); expect(r.bar, `${r.name} bar`).toBe(0); expect(r.grid || r.wrap === "wrap", `${r.name} wraps`).toBe(true); }
      expect(m.hwide, "the panel itself: "+m.culprit).toBeLessThanOrEqual(1);
      expect(m.sbw).toBe("thin"); expect(m.vbar).toBeLessThanOrEqual(10);   // a thin vertical bar (or none on an overlay scrollbar)
    });
    test(`${tag}: every two-way switch is the same sliding pill, whole inside a round track, in both states`, async () => {
      await load(w, touch);
      const read = () => q<any[]>(SWITCHES);
      const check = (all: any[], when: string) => {
        expect(all.length, `${when}: switches found`).toBeGreaterThanOrEqual(w >= 900 ? 4 : 3);
        for (const s of all) {
          const at = `${when} ${s.name}`;
          expect(s.pillR, `${at} radius`).toBe(s.trackR);
          expect(parseFloat(s.top), `${at} top`).toBeCloseTo(3, 0); expect(parseFloat(s.bottom), `${at} bottom`).toBeCloseTo(3, 0); expect(parseFloat(s.left), `${at} left`).toBeCloseTo(3, 0);
          expect(s.overflow, `${at} clips or scrolls`).toBe("visible/visible");
          for (const k of ["dl", "dr", "dt", "db"]) expect(s[k], `${at} ${k}`).toBeLessThanOrEqual(1);
          if (touch && /dh-pill/.test(s.name)) expect(s.bh, `${at} button height on touch`).toBeGreaterThanOrEqual(44);   // the funnel's own switch (pc-seg, ck-seg) is 34 drawn, its 44 px target is the button's ::after
          expect(Math.abs(s.pillH - (s.trackH - 8)), `${at} pill fills the track`).toBeLessThanOrEqual(1);
        }
      };
      const first = await read();
      check(first, "first state");
      const model = first.find((s) => /ck-seg/.test(s.name));
      expect(model, "the funnel switch is on the page").toBeTruthy();
      for (const s of first.filter((x) => /dh-pill/.test(x.name))) { expect(s.fs, `${s.name} font size is the funnel switch's`).toBe(model.fs); expect(s.pad, `${s.name} padding`).toBe(model.pad); }
      await q(`document.querySelectorAll('.dh-pill > button[aria-pressed="false"]').forEach((b)=>b.click())`); await page!.sleep(450);
      const other = await read();
      check(other, "other state");
      first.forEach((s, i) => { if (/dh-pill/.test(s.name)) expect(Math.abs(other[i].w - s.w), `${s.name} track width changes with the pressed side`).toBeLessThanOrEqual(0.5); });
      // the Raw / Rich switch in particular: its pill is as tall as its buttons and starts at the left edge of the track
      const rr = await q<any>(`(()=>{const s=document.querySelector('.dx-switch'),r=s.getBoundingClientRect(),b=s.querySelector('button').getBoundingClientRect();return {sameH:Math.abs(b.height-(r.height-8))<=1,inside:b.left>=r.left+3&&b.right<=r.right-3&&b.top>=r.top+3&&b.bottom<=r.bottom-3};})()`);
      expect(rr).toEqual({ sameH: true, inside: true });
    });
    test(`${tag}: the readout card of a chart never scrolls sideways`, async () => {
      await load(w, touch);
      const at = await q<{ x: number; y: number } | null>(`(()=>{const svg=[...document.querySelectorAll('svg.chart-svg')].find((s)=>/Deploys/.test(s.getAttribute('aria-label')||'')||s.closest('.chart')&&/Deploys/.test(s.closest('.chart').innerText));if(!svg)return null;svg.scrollIntoView({block:'center'});const m=svg.parentElement.querySelector('.chart-mark[data-hit]');const r=m.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
      expect(at).not.toBeNull();
      if (touch) { await page!.touch("touchStart", [at!]); await page!.touch("touchEnd", []); } else { await page!.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at!.x, y: at!.y }); }
      await page!.sleep(400);
      const c = await q<any>(`(()=>{const e=document.querySelector('.dh-pop:not(.dh-pop-ghost)');if(!e)return null;const cs=getComputedStyle(e);return {wide:e.scrollWidth-e.clientWidth,ox:cs.overflowX,hbar:e.offsetHeight-e.clientHeight-parseFloat(cs.borderTopWidth)-parseFloat(cs.borderBottomWidth),slotted:e.classList.contains('dh-pop-slotted'),culprit:[...e.querySelectorAll("*")].filter((x)=>x.getBoundingClientRect().right>e.getBoundingClientRect().left+e.clientWidth+0.5).slice(0,4).map((x)=>x.tagName+"."+x.className).join(" | "),tall:e.scrollHeight-e.clientHeight};})()`);
      expect(c, "a card opened").not.toBeNull();
      expect(c.wide, "card: "+c.culprit).toBeLessThanOrEqual(1); expect(c.ox === "scroll" || c.ox === "auto").toBe(false);
      if (c.slotted) expect(await q<string>(`getComputedStyle(document.querySelector('.dh-pop:not(.dh-pop-ghost)'),'::after').display`)).toBe("none");
    });
  }
});

// Kirin 5b: a chart on a phone never scrolls sideways (a pin's hit box at the plot's right edge used to reach 2 px past the drawing)
describe.skipIf(!enabled)("pass 21j ui: no chart scrolls sideways on a phone", () => {
  for (const w of [344, 360, 412]) {
    test(`${w} touch: every chart canvas fits (scrollWidth <= clientWidth + 1)`, async () => {
      await load(w, true);
      const res = await q<any[]>(`(async()=>{const cs=[...document.querySelectorAll('.chart-canvas')],out=[];for(const c of cs){c.scrollIntoView({block:'center',behavior:'instant'});for(let i=0;i<40;i++){const s=c.querySelector('svg');if(s&&Math.abs(parseFloat(s.getAttribute('width'))-c.clientWidth)<2)break;await new Promise((r)=>setTimeout(r,50));}const wide=[...c.querySelectorAll('*')].filter((e)=>e.getBoundingClientRect().right>c.getBoundingClientRect().right+1).slice(0,3).map((e)=>e.tagName+'.'+String(e.className.baseVal??e.className));out.push({t:c.querySelector('svg')?.getAttribute('aria-label')||'?',over:c.scrollWidth-c.clientWidth,scrolls:c.classList.contains('chart-scroll'),wide});}return out;})()`);
      expect(res.length, "the fixture has charts").toBeGreaterThanOrEqual(4);
      for (const c of res) if (!c.scrolls) expect(c.over, `${c.t}: ${c.wide.join(", ")}`).toBeLessThanOrEqual(1);
    }, 60000);
  }
});

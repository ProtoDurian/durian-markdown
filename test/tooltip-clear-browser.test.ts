// A card never covers the mark it came from or that mark's words (p21g TIPS review 3, Kirin's picture: a funnel card covered the next stage's label and bar).
// In a real browser, at a phone's 390 and a laptop's 1378: for a funnel, bars, a pie and a line chart, open the card of several marks and check that
// the card's box does not meet the hovered mark's box nor the words that belong to it (the funnel's stage name and numbers), and that it is wholly on screen.
// Real input (mouse hover at 1378, touch at 390). Chrome only (scripts/cdp).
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
const CHARTS: Record<string, unknown> = {
  funnel: "kind: funnel\ntitle: Signup\ndata:\n  - [Visited the site, 48200]\n  - [Opened the sign-up page, 19600]\n  - [Created an account, 8700]\n  - [Paid, 1350]",
  bars: { kind: "bar", title: "Orders by region", x: { values: ["eu-west", "us-east", "ap-south"] }, series: [{ name: "Q1", data: [12, 18, 9] }, { name: "Q2", data: [15, 11, 14] }] },
  pie: { kind: "pie", title: "Time in one create", x: { values: ["Ask", "Validate", "Generate", "Write"] }, series: [{ name: "seconds", data: [4, 5, 12, 5] }] },
  line: { kind: "line", title: "Latency", x: { values: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] }, series: [{ name: "p50", data: [12, 15, 11, 18, 16, 14] }, { name: "p95", data: [30, 41, 28, 52, 47, 39] }] },
};
CHARTS.sunburst = "kind: sunburst\ntitle: Lines of code by team\ndata:\n  - name: Platform\n    children:\n      - { name: Runtime, value: 93 }\n      - { name: Storage, value: 66 }\n  - name: Product\n    children:\n      - { name: Web, value: 95 }\n      - { name: Mobile, value: 69 }\n  - name: Data\n    children:\n      - { name: Search, value: 40 }\n  - { name: Docs, value: 18 }";
const NAMES = Object.keys(CHARTS);
// the fences are JSON (valid YAML); the document is parsed here (the browser bundle has no Bun YAML) and travels as data
const TRACE = "```trace title=\"POST /checkout\" unit=ms\nweb        POST /checkout        0 842\n  gateway  route /checkout       3 838\n    auth   verify.token          6  44\n    cart   cart.load            47 205\n      db   SELECT prices       126 198\n    payment charge.card        208 812\n      payment provider.call    258 804\n```\n";
const CAL = "```chart\nkind: calendar\ntitle: Commits\nfrom: 2026-01-01\nto: 2026-12-31\ndata: [[\"2026-01-02\", 7], [\"2026-07-02\", 6], [\"2026-08-03\", 5], [\"2026-09-07\", 4]]\n```\n";
const FLAME = "```flame title=\"Request, traced\"\n0 120 request\n  2 14 auth.check\n  15 95 handler.order\n    16 70 db.query\n```\n";
const MAP = "```map title=\"Lunch\"\nplace office \"Office\" 37.7897, -122.3972\nplace cafe \"Blue Cafe\" 37.7880, -122.4010 [c3]\n```\n";
const MD = "# Cards\n\n" + NAMES.map((k) => "```chart\n" + (typeof CHARTS[k] === "string" ? CHARTS[k] : JSON.stringify(CHARTS[k])) + "\n```\n").join("\n") + "\n" + FLAME + "\n" + MAP + "\n" + TRACE + "\n" + CAL;
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-tip-clear-"));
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
type R = { l: number; t: number; r: number; b: number };
async function load(w: number, mobile: boolean) {
  await page!.viewport(w, 900, mobile);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  // charts below the fold are drawn when they come near the screen: walk down the page once so every chart exists
  for (let i = 0; i < 100; i++) {
    await q(`window.scrollBy(0, 500)`); await page!.sleep(100);
    if (await q<number>(`document.querySelectorAll("svg.chart-svg").length`) >= NAMES.length) break;
  }
  await q(`window.scrollTo(0, 0)`);
  await page!.sleep(600);
}
/** the marks of chart n (not keys or notes): key, box and the boxes of the words that belong to it (a funnel stage's name and numbers), the chart scrolled to the middle */
const diag = () => q<string>(`JSON.stringify({svgs:[...document.querySelectorAll('svg.chart-svg')].map(s=>s.getAttribute('aria-label')),charts:[...document.querySelectorAll('[data-dh-slot]')].map(e=>e.getAttribute('data-dh-slot')).filter((v,i,a)=>a.indexOf(v)===i).slice(0,30),text:document.querySelector('main').innerText.slice(0,300),h:document.body.scrollHeight})`);
const marks = (n: number) => q<{ key: string; box: R; words: R[]; names: R[]; bars: R[]; chart: R; others: R[]; avoid: R[]; slot: R | null; plot: R; slotH: number; pts: { x: number; y: number }[] }[]>(`(()=>{const svg=document.querySelectorAll('svg.chart-svg')[${n}];svg.scrollIntoView({block:'center'});
 const host=svg.parentElement,rect=(e)=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom};},sr=svg.getBoundingClientRect(),pt=svg.createSVGPoint(),out=[];
 for(const m of host.querySelectorAll('.chart-mark[data-hit]')){if(/chart-mark-(key|ann)/.test(m.className))continue;const key=m.getAttribute('data-hit');
  const words=[...svg.querySelectorAll('text')].filter((t)=>(t.getAttribute('data-key')||'').startsWith(key+':')).map(rect);
  const bars=[...svg.querySelectorAll('[data-key]')].filter((e)=>{const k=e.getAttribute('data-key')||'';return (k===key||k.startsWith(key+':'))&&e.tagName!=='text';}).map(rect); // the bar, its leader line to the numbers and any other shape drawn for the stage
  const names=[...svg.querySelectorAll('text')].filter((t)=>/:name$/.test(t.getAttribute('data-key')||'')).map(rect);
  const p=svg.querySelector('path[data-key="'+key+'"]'),pts=[];
  if(p&&key.startsWith('slice:')){const b=p.getBBox();for(let i=0;i<12;i++)for(let j=0;j<12;j++){const x=b.x+b.width*(i+.5)/12,y=b.y+b.height*(j+.5)/12;pt.x=x;pt.y=y;if(p.isPointInFill(pt))pts.push({x:sr.left+x,y:sr.top+y});}}
  out.push({key,box:rect(m),words,names,bars,chart:rect(svg.closest('.chart, .ck')||svg.parentElement),avoid:[...(svg.closest('.chart, .ck')||svg.parentElement).querySelectorAll('.chart-mark-key, svg [data-key^="key:"], svg text[data-key^="t:"], button:not(.chart-mark), input, select, summary')].filter((e)=>!e.closest('.dh-pop, .dh-pop-slot')).map(rect).filter((r)=>r.r>r.l&&r.b>r.t),slot:(()=>{const e=(svg.closest('.chart, .ck')||svg.parentElement).querySelector('.dh-pop-slot');return e?rect(e):null;})(),plot:rect(svg),slotH:(()=>{const e=(svg.closest('.chart, .ck')||svg.parentElement).querySelector('.dh-pop-slot');return e?e.getBoundingClientRect().height:0;})(),others:[...document.querySelectorAll('.chart')].filter((c)=>c!==(svg.closest('.chart, .ck')||svg.parentElement)).map(rect),pts});}
 return out;})()`);
/** the dots of the open card: how many, and how many have a colour of their own (an inline background) */
const dots = (n: number) => q<{ n: number; coloured: number; off: string[] }>(`(()=>{const d=[...document.querySelectorAll('.dh-pop .dh-pop-dot')],paint=new Set();for(const e of document.querySelectorAll('svg.chart-svg')[${n}].querySelectorAll('rect,path,circle,polygon')){const cs=getComputedStyle(e);paint.add(cs.fill);paint.add(cs.stroke);}return {n:d.length,coloured:d.filter((e)=>e.style.background!=='').length,off:d.map((e)=>getComputedStyle(e).backgroundColor).filter((c)=>!paint.has(c))};})()`);
const popup = () => q<R | null>(`(()=>{const c=document.querySelector('.dh-pop');if(!c)return null;const r=c.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom};})()`);
const hits = (a: R, b: R, gap = 0) => a.l < b.r + gap && a.r > b.l - gap && a.t < b.b + gap && a.b > b.t - gap;
const pick = <T,>(a: T[]): T[] => (a.length <= 3 ? a : [a[0], a[Math.floor(a.length / 2)], a[a.length - 1]]);
for (const [w, mobile] of [[1378, false], [390, true]] as const) {
  for (const [n, name] of NAMES.entries()) {
    test.skipIf(!enabled)(`at ${w}, the ${name} card never covers its mark or the mark's words, and fits on the screen`, async () => {
      await load(w, mobile);
      if ((await q<number>(`document.querySelectorAll("svg.chart-svg").length`)) <= n) throw new Error("no chart " + name + ": " + await diag());
      const all = (await marks(n)).filter((m) => m.box.r - m.box.l > 4 && m.box.b - m.box.t > 4), ms = name === "funnel" || mobile ? all : pick(all); // (a funnel: every stage, stage 2 is Kirin's picture)
      expect(ms.length).toBeGreaterThan(0);
      let tallest = 0;
      for (const m of ms) {
        const x = m.pts.length ? m.pts[Math.floor(m.pts.length / 2)].x : (m.box.l + m.box.r) / 2, y = m.pts.length ? m.pts[Math.floor(m.pts.length / 2)].y : (m.box.t + m.box.b) / 2;
        if (mobile) { await page!.touch("touchStart", [{ x, y }]); await page!.touch("touchEnd", []); await page!.sleep(500); }
        else { await page!.mouse("mouseMoved", x - 6, y - 6, "none", 0); await page!.mouse("mouseMoved", x, y, "none", 0); await page!.sleep(600); }
        const c = await popup();
        if (name === "sunburst" && c === null) continue; // a ring with rings inside zooms in (no card); the first arc that opens one is checked
        expect(c, `${name} ${m.key}: a card opened`).not.toBeNull();
        const card = c!, vw = w, vh = 900;
        expect(card.l >= 0 && card.t >= 0 && card.r <= vw && card.b <= vh, `${name} ${m.key}: on screen ${JSON.stringify(card)}`).toBe(true);
        if (m.pts.length) { const hit = m.pts.filter((p) => p.x >= card.l && p.x <= card.r && p.y >= card.t && p.y <= card.b).length; expect(hit, `${name} ${m.key}: ${hit} of ${m.pts.length} slice points under the card`).toBe(0); }
        // a funnel's mark is its whole row (the bar, its name, its numbers and the empty track between): the card may take the empty track, so the parts drawn are checked
        else if (name === "funnel") for (const t of m.bars) expect(hits(card, t, 8), `funnel ${m.key}: card is closer than 8 px to a drawn part (bar, outline or leader) ${JSON.stringify(t)}`).toBe(false);
        else expect(hits(card, m.box), `${name} ${m.key}: card ${JSON.stringify(card)} meets the mark ${JSON.stringify(m.box)}`).toBe(false);
        // Kirin's picture (a funnel's stage 2): at a laptop's width the empty stretch beside the bar takes the card, so no stage's name is under it
        if (name === "funnel" && !mobile) for (const t of m.names) expect(hits(card, t), `funnel ${m.key}: card meets a stage name ${JSON.stringify(t)}`).toBe(false);
        for (const t of m.words) expect(hits(card, t), `${name} ${m.key}: card meets its words ${JSON.stringify(t)}`).toBe(false);
        // round 3: every row's dot is the colour of what is pointed at; a phone's card sits in or against the chart's own box (never over the page's controls far from it)
        // never over another chart (Kirin's typography pictures: a phone's funnel card sat on the next chart's controls, a line card 2000 px below its chart)
        for (const o of m.others) expect(hits(card, o), `${name} ${m.key}: the card is over another chart ${JSON.stringify(o)}`).toBe(false);
        const d = await dots(n); expect(d.coloured, `${name} ${m.key}: ${d.coloured} of ${d.n} dots have a colour`).toBe(d.n);
        // round 5: a dot is the colour the chart paints its series with (the mark colour token, not the family colour: a darker teal read as another series)
        if (name !== "funnel") expect(d.off, `${name} ${m.key}: dot colours that no mark of the chart has`).toEqual([]);
        tallest = Math.max(tallest, card.b - card.t);
        // round 4 rule A: on a phone the card is in the readout slot, in the chart's flow, directly under its plot, inside the chart box; the slot's height does not change when the card opens
        if (mobile) {
          const sl = await q<{ inSlot: boolean; slot: R | null; h: number }>(`(()=>{const c=document.querySelector('.dh-pop');const s=c&&c.closest('.dh-pop-slot');return {inSlot:!!s,slot:s?(()=>{const r=s.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom};})():null,h:s?s.getBoundingClientRect().height:0};})()`);
          expect(sl.inSlot, `${name} ${m.key}: the card is in the readout slot`).toBe(true);
          expect(sl.slot!.t >= m.plot.b - 1, `${name} ${m.key}: the slot (top ${sl.slot!.t}) is under the plot (bottom ${m.plot.b})`).toBe(true);
          expect(sl.slot!.t >= m.chart.t && sl.slot!.b <= m.chart.b + 1, `${name} ${m.key}: the slot is inside the chart's box`).toBe(true);
          expect(Math.abs(sl.h - m.slotH), `${name} ${m.key}: the slot's height kept (${m.slotH} before, ${sl.h} open)`).toBeLessThan(1.5);
          for (const a of m.avoid) expect(hits(card, a), `${name} ${m.key}: the card is over a legend, label or control ${JSON.stringify(a)}`).toBe(false);
          // pass 21g: 10 px of air between a legend or control above the slot and the card (it read as touching at 6)
          for (const a2 of m.avoid) if (a2.b <= card.t + 1 && a2.r > card.l && a2.l < card.r) expect(card.t - a2.b, `${name} ${m.key}: the card is ${card.t - a2.b} px under a legend or control`).toBeGreaterThanOrEqual(9);
        }
        // round 4 rule B: a floating card keeps off the legend, the axis tick labels and every control
        for (const a of m.avoid) expect(hits(card, a), `${name} ${m.key}: the card is over a legend, tick label or control ${JSON.stringify(a)}`).toBe(false);
        if (mobile) { const gap = Math.max(0, m.chart.t - card.b, card.t - m.chart.b); expect(gap, `${name} ${m.key}: phone card ${gap}px from the chart's box`).toBeLessThanOrEqual(16); }
        await page!.key("Escape", "Escape", 27); await page!.sleep(200);
        if (mobile) { await page!.touch("touchStart", [{ x: 2, y: 2 }]); await page!.touch("touchEnd", []); await page!.sleep(300); }
        if (name === "sunburst") break;
      }
      // the slot keeps the height of the chart's own tallest card, so a card opens with nothing moving (within 4 px)
      if (mobile) { const h = await q<number>(`(()=>{const svg=document.querySelectorAll('svg.chart-svg')[${n}];const e=(svg.closest('.chart, .ck')||svg.parentElement).querySelector('.dh-pop-slot');return e?e.getBoundingClientRect().height:0;})()`); if (name === "sunburst") expect(h, `${name}: the slot holds at least the card tested`).toBeGreaterThanOrEqual(tallest - 4); else expect(Math.abs(h - tallest), `${name}: the slot is ${h} px, the tallest card ${tallest} px`).toBeLessThanOrEqual(4); }
      // round 5: the server's markup already holds the slot at (about) that height, so the script starting moves the page by a few px at most
      if (mobile) { const est = await q<number>(`(()=>{const svg=document.querySelectorAll('svg.chart-svg')[${n}];const e=(svg.closest('.chart, .ck')||svg.parentElement).querySelector('.dh-pop-slot');return +(e.getAttribute('data-est')||0);})()`); const h2 = await q<number>(`(()=>{const svg=document.querySelectorAll('svg.chart-svg')[${n}];const e=(svg.closest('.chart, .ck')||svg.parentElement).querySelector('.dh-pop-slot');return e.getBoundingClientRect().height;})()`); expect(Math.abs(h2 - est), `${name}: the server reserved ${est} px, the slot is ${h2} px`).toBeLessThanOrEqual(12); }
    }, 120000);
  }
}

// round 4: a tall plot's card is never out of sight and the page never moves on a tap. The slot of a plot taller than the screen is stuck to the screen's bottom while the chart is on screen;
// a mark near the top is tapped, the card is wholly on the screen, the page has not scrolled and the card is not over the mark.
describe("a card in the readout slot of a tall plot", () => {
  for (const [what, sel] of [["trace", '[data-dh-slot="span"]'], ["calendar", '.ck-calendar .chart-mark-day']] as const) {
    test.skipIf(!enabled)(`at 390 by 844, the ${what}'s card is on the screen after a tap near the top, and the page has not moved`, async () => {
      await load(390, true);
      const target = await q<{ x: number; y: number; r: R; sy: number; h: number } | null>(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'start'});window.scrollBy(0,-120);const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,r:{l:r.left,t:r.top,r:r.right,b:r.bottom},sy:window.scrollY,h:innerHeight};})()`);
      expect(target, `a ${what} mark`).not.toBeNull();
      await page!.sleep(300);
      await page!.touch("touchStart", [{ x: target!.x, y: target!.y }]); await page!.touch("touchEnd", []); await page!.sleep(700);
      const c = await popup();
      expect(c, "a card opened").not.toBeNull();
      const info = await q<string>(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}),h=e.closest('.ck, .trace, .dh-pop-host'),sl=h.querySelector('.dh-pop-slot'),r=(x)=>{const b=x.getBoundingClientRect();return [Math.round(b.top),Math.round(b.bottom)];};return JSON.stringify({tall:sl.getAttribute('data-tall'),est:sl.getAttribute('data-est'),host:r(h),slot:r(sl),pos:getComputedStyle(sl).position});})()`);
      expect(c!.t >= 0 && c!.b <= target!.h, `the card is wholly on the screen ${JSON.stringify(c)} of ${target!.h} ${info}`).toBe(true);
      expect(await q<number>("window.scrollY"), "the page has not moved").toBe(target!.sy);
      if (what === "calendar") expect(await q<string>(`(()=>{const e=document.querySelector('.ck-calendar [aria-expanded="true"]');if(!e)return 'none';const cs=getComputedStyle(e);return cs.outlineStyle+' '+cs.outlineWidth;})()`), "the tapped day keeps a ring while its card is open").toBe("solid 2px");
      expect(hits(c!, target!.r), "the card is not over the tapped mark").toBe(false);
    }, 90000);
  }

// round 5: a flame's card (a mouse hover) is never over the hovered frame, the search box or a button of the part
describe("a flame's card on a laptop", () => {
  test.skipIf(!enabled)("the card keeps clear of the hovered frame, the search box and the buttons", async () => {
    await load(1378, false);
    const frames = await q<{ x: number; y: number }[]>(`(()=>{const f=[...document.querySelectorAll('.flame [data-pop-id]')];f[0].scrollIntoView({block:'center'});return f.map((e)=>{const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};});})()`);
    expect(frames.length).toBeGreaterThan(2);
    for (let k = 0; k < frames.length; k++) {
      const at = await q<{ x: number; y: number }>(`(()=>{const e=document.querySelectorAll('.flame [data-pop-id]')[${k}];e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      await page!.sleep(200);
      await page!.mouse("mouseMoved", at.x - 6, at.y - 6, "none", 0); await page!.mouse("mouseMoved", at.x, at.y, "none", 0); await page!.sleep(700);
      const c = await popup(); expect(c, "frame " + k + " opens a card").not.toBeNull();
      const boxes = await q<{ frame: R; controls: R[] }>(`(()=>{const rc=(e)=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom};};const e=document.querySelectorAll('.flame [data-pop-id]')[${k}];const host=e.closest('.flame');return {frame:rc(e),controls:[...host.querySelectorAll('button:not([data-pop-id]),input,select')].map(rc)};})()`);
      expect(hits(c!, boxes.frame), "the card is over frame " + k).toBe(false);
      for (const b of boxes.controls) expect(hits(c!, b), "the card is over a control or the search box, frame " + k + " " + JSON.stringify(b)).toBe(false);
      await page!.mouse("mouseMoved", 5, 5, "none", 0); await page!.sleep(400);
    }
  }, 90000);
});

// round 5: on a phone a map's card reads in the slot under the map, never over a pin
describe("a map's card on a phone", () => {
  test.skipIf(!enabled)("the card is in the map's slot and covers no pin", async () => {
    await load(390, true);
    const at = await q<{ x: number; y: number } | null>(`(()=>{const e=document.querySelector('.map-pin');if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    expect(at, "a pin").not.toBeNull();
    await page!.sleep(300);
    await page!.touch("touchStart", [at!]); await page!.touch("touchEnd", []); await page!.sleep(700);
    const r = await q<{ inSlot: boolean; card: R | null; pins: R[] }>(`(()=>{const rc=(e)=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom};};const c=document.querySelector('.dh-pop');return {inSlot:!!c&&!!c.closest('.dh-pop-slot'),card:c?rc(c):null,pins:[...document.querySelectorAll('.map-pin')].map(rc)};})()`);
    expect(r.card, "a card opened").not.toBeNull();
    expect(r.inSlot, "the card is in the slot").toBe(true);
    for (const p of r.pins) expect(hits(r.card!, p), "the card is over a pin " + JSON.stringify(p)).toBe(false);
  }, 60000);
});
});

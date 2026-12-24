// A sankey's flow and node open their card on a real mouse hover (p21g TIPS: the part's own pointer-enter handler replaced the card's, so a hover only
// lit the flow and no card opened on a laptop; a tap worked). A real mouse in a real browser: hover a flow, then a node; each opens its card, and the card
// leaves when the pointer does. Chrome only (scripts/cdp).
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
const MD = "# Flow\n\n```sankey title=\"Where a request's time goes\" unit=ms\nrequest -> auth: 12\nrequest -> handler: 80\nhandler -> db: 55\nnode db \"Postgres\" [c3]\n```\n\n```sankey title=\"Where 100,000 requests end up\" unit=requests\nrequests -> cache: 55000\nrequests -> app: 45000\napp -> answered: 33000\napp -> timeout: 7000\napp -> failed: 5000\nnode cache \"Served from cache\"\nnode timeout \"Timed out\"\nnode failed \"Failed\"\nnode answered \"Answered\"\n```\n";
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-sankey-hover-"));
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
describe("a sankey's card opens on a mouse hover", () => {
  test.skipIf(!enabled)("a flow and a node each open their card, and the card goes when the pointer leaves", async () => {
    await page!.viewport(1200, 900);
    await page!.goto(`http://127.0.0.1:${server!.port}/`);
    for (let i = 0; i < 100; i++) { if (await q<number>(`document.querySelectorAll(".sankey .sk-node").length`) > 0) break; await page!.sleep(50); }
    await page!.sleep(500);
    const centre = (sel: string, n: number) => q<{ x: number; y: number }>(`(()=>{const e=document.querySelectorAll(${JSON.stringify(sel)})[${n}];e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    const card = () => q<string | null>(`(()=>{const c=document.querySelector('.dh-pop:not(.dh-pop-ghost)');return c?c.querySelector('.dh-pop-title').textContent:null;})()`);
    const move = async (p: { x: number; y: number }) => { await page!.mouse("mouseMoved", p.x - 8, p.y - 8, "none", 0); await page!.mouse("mouseMoved", p.x, p.y, "none", 0); await page!.sleep(700); };
    // a node (the first one: the rectangle drawn, which the card is named after)
    await move(await centre(".sankey .sk-node .sk-rect", 0));
    expect(await card(), "a node's card").toBeTruthy();
    await page!.mouse("mouseMoved", 3, 3, "none", 0); await page!.sleep(600);
    expect(await card(), "the node's card goes when the pointer leaves").toBeNull();
    // a flow: the point in the middle of its drawn path
    const at = await q<{ x: number; y: number }>(`(()=>{const p=document.querySelectorAll('.sankey .sk-flow .sk-band')[1];p.scrollIntoView({block:'center'});const s=p.ownerSVGElement,len=p.getTotalLength(),pt=p.getPointAtLength(len/2),m=p.getScreenCTM();return {x:m.a*pt.x+m.c*pt.y+m.e,y:m.b*pt.x+m.d*pt.y+m.f};})()`);
    await move(at);
    expect(await card(), "a flow's card").toContain("→");
  }, 60000);

// round 5: on a phone the names of one row ("Served from cache", "Answered", "Timed out") never touch: each name sits inside its own plate and the plates never touch
describe("a sankey's names on a phone", () => {
  test.skipIf(!enabled)("the plates of one row never touch, and each name is inside its plate, at the common phone widths", async () => {
    for (const vw of [360, 375, 390, 412]) {
    await page!.viewport(vw, 844, true);
    await page!.goto(`http://127.0.0.1:${server!.port}/`);
    for (let i = 0; i < 100; i++) { if (await q<number>(`document.querySelectorAll(".sankey").length`) > 1) break; await page!.sleep(50); }
    await page!.sleep(800);
    const items = await q<{ name: string; plate: number[]; text: number[] }[]>(`[...document.querySelectorAll(".sankey")[1].querySelectorAll(".sk-node")].map((n)=>{const rc=(e)=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom];};return {name:n.querySelector(".sk-label").textContent,plate:rc(n.querySelector(".sk-plate")),text:rc(n.querySelector(".sk-label"))};})`);
    expect(items.length).toBeGreaterThan(3);
    for (const a of items) {
      expect(a.text[0] >= a.plate[0] - 0.5 && a.text[2] <= a.plate[2] + 0.5, `${vw}: ${a.name}: the name is inside its plate`).toBe(true);
      for (const b of items) {
        if (a === b) continue;
        const sameRow = a.plate[1] < b.plate[3] && a.plate[3] > b.plate[1];
        if (sameRow) { const gap = a.plate[0] < b.plate[0] ? b.plate[0] - a.plate[2] : a.plate[0] - b.plate[2]; expect(gap, `${vw}: ${a.name} and ${b.name}: ${gap} px between the plates`).toBeGreaterThanOrEqual(3.5); }
      }
    }
    }
  }, 90000);
});
});

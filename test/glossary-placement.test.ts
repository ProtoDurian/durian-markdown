// Real card geometry: no scroll/resize event may be needed to repair the first placement.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "..");
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-glossary-placement-"));
  const definition = "The time between a request and its response, including the work and waiting along the way. ".repeat(4);
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${JSON.stringify(join(root, "node_modules/react"))};
import {createRoot} from ${JSON.stringify(join(root, "node_modules/react-dom/client"))};
import GlossaryInline from ${JSON.stringify(join(root, "src/parts/glossary/inline-view"))};
const data = {id:"latency",label:"Latency",also:[],segs:[{t:${JSON.stringify(definition)}}],plain:${JSON.stringify(definition)},link:""};
createRoot(document.getElementById("app")).render(React.createElement(React.Fragment,null,
  ...["160px", "calc(100vh - 72px)"].map((top,i)=>React.createElement("p",{key:i,id:"word-"+i,style:{position:"fixed",left:"38vw",top,margin:0}},
    React.createElement(GlossaryInline,{text:"Latency",data:{...data,id:"latency-"+i}})))));`);
  const built = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", naming: "[name].[ext]" });
  if (!built.success) throw new Error(built.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss());
  writeFileSync(join(dir, "index.html"), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><body style="margin:0"><div class="dh-doc" data-dh-motion="off"><div id="app"></div></div><script type="module" src="fixture.js"></script>');
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const name = new URL(req.url).pathname.slice(1) || "index.html";
    return ["index.html", "styles.css", "fixture.js"].includes(name)
      ? new Response(Bun.file(join(dir, name))) : new Response("", { status: 404 });
  } });
  page = await launch();
}, 60000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

async function fixture(width: number) {
  await page!.viewport(width, 900, width <= 640);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 50; i++) {
    if (await page!.eval(`document.querySelectorAll('.glossary-term').length === 2`)) return;
    await page!.sleep(20);
  }
  throw new Error("glossary fixture did not mount");
}
async function open(index = 0, hover = false) {
  const { x, y } = await page!.eval<{ x: number; y: number }>(`(() => {const r=document.querySelector('#word-${index} .glossary-term').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await page!.mouse("mouseMoved", x, y);
  if (!hover) { await page!.mouse("mousePressed", x, y, "left"); await page!.mouse("mouseReleased", x, y, "left"); }
  await page!.sleep(hover ? 220 : 50);
}
async function close() {
  await page!.key("Escape", "Escape", 27);
  await page!.mouse("mouseMoved", 0, 0);
  await page!.sleep(30);
  expect(await page!.eval<boolean>(`document.querySelector('.glossary-card') === null`)).toBe(true);
}
async function compact(index = 0) {
  const got = await page!.eval<any>(`(() => {
    const c=document.querySelector('.glossary-card'), m=document.querySelector('#word-${index} .glossary-term');
    if(!c)return null;
    const r=c.getBoundingClientRect(), a=m.getBoundingClientRect();
    return {left:r.left,top:r.top,width:r.width,height:r.height,wordTop:a.top,wordBottom:a.bottom,
      expectedLeft:Math.max(8,Math.min(innerWidth-r.width-8,a.left+a.width/2-r.width/2)),
      sheet:c.classList.contains('dh-pop-sheet'),visible:getComputedStyle(c).visibility};
  })()`);
  expect(got).not.toBeNull();
  expect(got.sheet).toBe(false);
  expect(got.visible).toBe("visible");
  expect(Math.abs(got.left - got.expectedLeft)).toBeLessThan(2);
  expect(got.width).toBeLessThanOrEqual(320);
  return got;
}

describe.skipIf(!enabled)("glossary card placement in Chrome", () => {
  test("first desktop click and hover are centred without a corrective scroll", async () => {
    await fixture(1280);
    await open();
    const click = await compact();
    expect(Math.abs(click.top - click.wordBottom - 8)).toBeLessThan(2);
    await close();
    await open(0, true);
    await compact();
  }, 20000);

  test("a word near the bottom measures compact wrapping before choosing above", async () => {
    await fixture(1280);
    await open(1);
    const got = await compact(1);
    expect(Math.abs(got.top + got.height + 8 - got.wordTop)).toBeLessThan(2);
    expect(got.top).toBeGreaterThanOrEqual(0);
  }, 20000);

  test("a closed phone sheet is measured afresh when reopened on desktop", async () => {
    await fixture(390);
    await open();
    expect(await page!.eval<boolean | undefined>(`document.querySelector('.glossary-card')?.classList.contains('dh-pop-sheet')`)).toBe(true);
    await close();
    await page!.viewport(1280, 900, false);
    await open();
    await compact();
  }, 20000);

  test("an open sheet switches to compact geometry at the desktop breakpoint", async () => {
    await fixture(640);
    await open(1);
    expect(await page!.eval<boolean | undefined>(`document.querySelector('.glossary-card')?.classList.contains('dh-pop-sheet')`)).toBe(true);
    await page!.viewport(1280, 900, false);
    await page!.sleep(100);
    const got = await compact(1);
    expect(Math.abs(got.top + got.height + 8 - got.wordTop)).toBeLessThan(2);
    await page!.viewport(390, 900, true);
    await page!.sleep(100);
    expect(await page!.eval<boolean | undefined>(`document.querySelector('.glossary-card')?.classList.contains('dh-pop-sheet')`)).toBe(true);
  }, 20000);
});

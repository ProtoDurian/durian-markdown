import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildCss } from "../scripts/build-css";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
let dir = "", page: Page | null = null, server: ReturnType<typeof Bun.serve> | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-table-removal-"));
  const bundle = await Bun.build({ entrypoints: [join(import.meta.dir, "helpers/table-removal-fixture.tsx")], outdir: dir, target: "browser", define: { "process.env.NODE_ENV": '"production"' } });
  if (!bundle.success) throw Error(bundle.logs.join("\n"));
  const css = buildCss();
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/entry.js") return new Response(Bun.file(join(dir, "table-removal-fixture.js")), { headers: { "content-type": "text/javascript" } });
    if (path === "/style.css") return new Response(css, { headers: { "content-type": "text/css" } });
    return new Response('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="app"></div><script type="module" src="/entry.js"></script></body></html>', { headers: { "content-type": "text/html" } });
  } });
  page = await (await import("../scripts/cdp")).launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
async function mount() {
  const p = page!; await p.viewport(390, 844, true); await p.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 100; i++) { if (await p.eval<boolean>("document.querySelector('.table-wrap')?.dataset.more === 'r' && !!document.querySelector('.table-more')")) return; await p.sleep(20); }
  throw Error("the wide-table positive control did not initialize");
}
const frames = "await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))";
describe.skipIf(!withBrowser)("generated table hints follow their wrappers", () => {
  test("removing only the wrapper removes its hint and size observers", async () => {
    await mount();
    const result = await page!.eval<any>(`(async()=>{const w=document.querySelector('.table-wrap'),hint=w.nextElementSibling;w.remove();${frames};${frames};return {connected:hint.isConnected,hints:document.querySelectorAll('.table-more').length,observed:window.__observed.size}})()`);
    expect(result).toEqual({ connected: false, hints: 0, observed: 0 });
  }, 60000);
  test("removing an ancestor also disconnects table size observers", async () => {
    await mount();
    const result = await page!.eval<any>(`(async()=>{document.getElementById('left').remove();${frames};${frames};return {hints:document.querySelectorAll('.table-more').length,observed:window.__observed.size}})()`);
    expect(result).toEqual({ hints: 0, observed: 0 });
  }, 60000);
  test("moving a wrapper leaves exactly one hint beside its new position", async () => {
    await mount();
    const result = await page!.eval<any>(`(async()=>{const w=document.querySelector('.table-wrap');document.getElementById('right').append(w);${frames};${frames};return {hints:document.querySelectorAll('.table-more').length,beside:w.nextElementSibling?.classList.contains('table-more')??false,observed:window.__observed.size}})()`);
    expect(result).toEqual({ hints: 1, beside: true, observed: 2 });
  }, 60000);
  test("unmount with pending mutations cannot recreate a hint", async () => {
    await mount();
    const result = await page!.eval<any>(`(async()=>{document.querySelector('.table-wrap').remove();window.__unmount();window.dispatchEvent(new Event('resize'));${frames};${frames};return {hints:document.querySelectorAll('.table-more').length,observed:window.__observed.size}})()`);
    expect(result).toEqual({ hints: 0, observed: 0 });
  }, 60000);
  for (const sleeping of ["details", "data-wait"]) test(`moving into ${sleeping} clears the displaced line without sizing the sleeping table`, async () => {
    await mount();
    const result = await page!.eval<any>(`(async()=>{const w=document.querySelector('.table-wrap'),hint=w.nextElementSibling,root=document.querySelector('.dh-doc'),container=document.createElement(${JSON.stringify(sleeping === "details" ? "details" : "figure")});let marker;if(${JSON.stringify(sleeping)}==='data-wait'){container.className='part';container.dataset.dhPart='terminal';marker=document.createElement('span');marker.className='dh-turn';marker.setAttribute('data-wait','');container.append(marker);}const body=document.createElement('section');container.append(body);root.append(container);const before=window.__sizeReads();body.append(w);${frames};${frames};const hidden={connected:hint.isConnected,hints:document.querySelectorAll('.table-more').length,reads:window.__sizeReads()-before};if(marker){container.dataset.dhShown='live';marker.removeAttribute('data-wait');}else container.open=true;${frames};${frames};return {hidden,awake:w.nextElementSibling?.classList.contains('table-more')??false}})()`);
    expect(result).toEqual({ hidden: { connected: false, hints: 0, reads: 0 }, awake: true });
  }, 60000);
});

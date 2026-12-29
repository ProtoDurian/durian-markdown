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
  dir = mkdtempSync(join(tmpdir(), "dh-table-near-"));
  const helperRef = process.env.TABLE_HELPER_REF;
  const bundle = await Bun.build({ entrypoints: [join(import.meta.dir, "helpers/table-near-fixture.tsx")], outdir: dir, target: "browser", define: { "process.env.NODE_ENV": '"production"' }, plugins: helperRef ? [{ name: "replay-table-helper", setup(build) {
    build.onLoad({ filter: /[/\\]src[/\\]react[/\\]table-more\.ts$/ }, () => {
      const original = Bun.spawnSync(["git", "show", `${helperRef}:src/react/table-more.ts`], { cwd: join(import.meta.dir, ".."), stdout: "pipe", stderr: "pipe" });
      if (original.exitCode) throw Error(original.stderr.toString());
      return { contents: original.stdout.toString(), loader: "ts" };
    });
  } }] : [] });
  if (!bundle.success) throw Error(bundle.logs.join("\n"));
  const css = buildCss();
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/entry.js") return new Response(Bun.file(join(dir, "table-near-fixture.js")), { headers: { "content-type": "text/javascript" } });
    if (path === "/style.css") return new Response(css, { headers: { "content-type": "text/css" } });
    return new Response('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="app"></div><script type="module" src="/entry.js"></script></body></html>', { headers: { "content-type": "text/html" } });
  } });
  page = await (await import("../scripts/cdp")).launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
async function mount(fallback = false) {
  const p = page!; await p.viewport(390, 844, true);
  await p.send("Emulation.setEmulatedMedia", { media: "screen", features: [] });
  await p.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 100 && !await p.eval("typeof window.__mount === 'function'"); i++) await p.sleep(20);
  if (fallback) await p.eval("delete window.IntersectionObserver");
  await p.send("Performance.enable");
  const before = await p.send("Performance.getMetrics");
  await p.eval("window.__mount()"); await p.sleep(250);
  const after = await p.send("Performance.getMetrics");
  const count = (m: any) => m.metrics.find((x: any) => x.name === "LayoutCount").value;
  return count(after) - count(before);
}
const frames = "await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))";
const find = (id: string) => `document.querySelector('[data-table-id="${id}"]')`;

describe.skipIf(!withBrowser)("table setup near the view", () => {
  test("distant tables do no size reads; initial layout count stays bounded for eighty tables", async () => {
    const layouts = await mount();
    const state = await page!.eval<any>(`({first:${find("first")}.dataset.more,far:window.__reads['far-79']??0,sleeping:window.__reads.sleeping??0,closed:window.__reads.closed??0})`);
    expect(state).toEqual({ first: "r", far: 0, sleeping: 0, closed: 0 });
    expect(layouts).toBeLessThanOrEqual(6); // Includes every natural layout, so this also bounds synchronous forced layouts.
  }, 60000);
  test("an abrupt jump has its fade and swipe line by the first animation frame", async () => {
    await mount();
    const state = await page!.eval<any>(`(async()=>{const w=${find("far-79")};w.scrollIntoView({block:'start'});return await new Promise(r=>requestAnimationFrame(()=>r({more:w.dataset.more,hint:w.nextElementSibling?.textContent,top:w.getBoundingClientRect().top})));})()`);
    expect(state.more).toBe("r"); expect(state.hint).toBe("↔ Swipe the table to see all of it");
    expect(state.top).toBeGreaterThanOrEqual(0); expect(state.top).toBeLessThan(844);
  }, 60000);
  test("a jump inside an animation-frame callback already has its cue and does not move following text", async () => {
    await mount();
    const state = await page!.eval<any>(`(async()=>{const w=${find("far-79")},next=document.querySelector('[data-after-last-table]'),documentY=next.getBoundingClientRect().top+scrollY;return await new Promise(r=>requestAnimationFrame(()=>{w.scrollIntoView({block:'start'});const first={more:w.dataset.more,hint:w.nextElementSibling?.classList.contains('table-more')??false,top:w.getBoundingClientRect().top,documentY,nextY:next.getBoundingClientRect().top+scrollY};requestAnimationFrame(()=>r({...first,laterY:next.getBoundingClientRect().top+scrollY}));}));})()`);
    expect(state.top).toBeGreaterThanOrEqual(0); expect(state.top).toBeLessThan(844);
    expect(state.more).toBe("r"); expect(state.hint).toBe(true);
    expect(state.nextY).toBe(state.documentY); expect(state.laterY).toBe(state.documentY);
  }, 60000);
  test("horizontal scroll, resize, streamed tables and opened details keep their cues", async () => {
    await mount();
    const p = page!;
    const mid = await p.eval<string>(`(async()=>{const w=${find("first")};w.scrollLeft=20;${frames};return w.dataset.more})()`); expect(mid).toBe("lr");
    const end = await p.eval<string>(`(async()=>{const w=${find("first")};w.scrollLeft=w.scrollWidth;${frames};return w.dataset.more})()`); expect(end).toBe("l");
    const fit = await p.eval<any>(`(async()=>{const w=${find("first")};w.parentElement.style.width='1200px';w.style.width='1200px';${frames};${frames};return {fits:w.scrollWidth<=w.clientWidth+2,more:w.dataset.more??'',line:w.nextElementSibling?.classList.contains('table-more')??false}})()`); expect(fit).toEqual({ fits: true, more: "", line: false });
    await p.eval(`window.__append();document.querySelector('details').open=true`); await p.sleep(100);
    const extra = await p.eval<any>(`({streamed:${find("streamed")}.dataset.more,opened:${find("closed")}.dataset.more})`); expect(extra).toEqual({ streamed: "r", opened: "r" });
  }, 60000);
  test("a sleeping part is untouched until its marker wakes, and print removes its cues", async () => {
    await mount();
    const p = page!;
    expect(await p.eval<number>(`window.__reads.sleeping??0`)).toBe(0);
    await p.eval("const f=document.querySelector('figure');f.dataset.dhShown='live';f.querySelector('.dh-turn').removeAttribute('data-wait')"); await p.sleep(100);
    expect(await p.eval<string>(`${find("sleeping")}.dataset.more`)).toBe("r");
    await p.send("Emulation.setEmulatedMedia", { media: "print", features: [] });
    const state = await p.eval<any>(`({hint:getComputedStyle(${find("sleeping")}.nextElementSibling).display,mask:getComputedStyle(${find("sleeping")}).maskImage})`); expect(state).toEqual({ hint: "none", mask: "none" });
  }, 60000);
  test("without IntersectionObserver all tables still initialize, and unmount cancels pending work", async () => {
    await mount(true);
    expect(await page!.eval<string>(`${find("far-79")}.dataset.more`)).toBe("r");
    await mount();
    const state = await page!.eval<any>(`(async()=>{window.__unmount();const before=JSON.stringify(window.__reads);window.dispatchEvent(new Event('scroll'));window.dispatchEvent(new Event('resize'));${frames};return {before,after:JSON.stringify(window.__reads),hints:document.querySelectorAll('.table-more').length}})()`);
    expect(state.before).toBe(state.after); expect(state.hints).toBe(0);
  }, 60000);
  test("removing just a table wrapper removes its owned hint and cancels queued work", async () => {
    await mount();
    const state = await page!.eval<any>(`(async()=>{const w=${find("first")},line=w.nextElementSibling;if(!line?.classList.contains('table-more'))throw Error('missing positive hint');w.remove();window.dispatchEvent(new Event('resize'));${frames};${frames};return {lineConnected:line.isConnected}})()`);
    expect(state.lineConnected).toBe(false);
  }, 60000);
  test("a streamed scene still receives its document's framed room and follows resize", async () => {
    await mount();
    const p = page!;
    await p.eval("(()=>{const frame=document.getElementById('app');frame.style.border='1px solid #ccd';frame.style.padding='12px';const scene=document.createElement('div');scene.className='scn';scene.textContent='Scene';frame.querySelector('.dh-doc').append(scene)})()");
    await p.sleep(100);
    const inspect = "(()=>{const frame=document.getElementById('app').getBoundingClientRect(),scene=document.querySelector('.scn').getBoundingClientRect(),root=document.querySelector('.dh-doc');return {room:root.style.getPropertyValue('--dh-bleed-w'),left:scene.left-frame.left,right:frame.right-scene.right}})()";
    const first = await p.eval<any>(inspect);
    expect(first.room).toMatch(/px$/); expect(first.left).toBeGreaterThanOrEqual(4); expect(first.right).toBeGreaterThanOrEqual(4);
    await p.viewport(500, 844, true); await p.sleep(100);
    const resized = await p.eval<any>(inspect);
    expect(resized.room).not.toBe(first.room); expect(resized.left).toBeGreaterThanOrEqual(4); expect(resized.right).toBeGreaterThanOrEqual(4);
  }, 60000);
});

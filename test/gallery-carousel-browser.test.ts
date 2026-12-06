// The gallery carousel in a real browser (0.9.0, phone review items 4, 5 and 6), a phone-sized touch page under a strict CSP with
// Trusted Types: the slides have a gap (a token); a swipe makes the slide follow the finger and settle, a short slow one snaps back,
// a mostly vertical one leaves the carousel alone (the page scrolls); arrows and buttons slide; the full-screen view slides too and keeps
// the dots; motion="off" changes at once. Chromium, real CDP touch events. Skipped when google-chrome is not installed, or DH_CDP_TEST=0.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize, resolve } from "node:path";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'";
const MEDIA = join(import.meta.dir, "../src/parts/gallery/media");

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-gallery-car-"));
  const r = Bun.spawnSync(["bun", "build", join(import.meta.dir, "gallery-carousel-page.tsx"), "--outdir", dir, "--format=esm", "--target=browser", "--entry-naming=[name].[ext]", "--production"], { cwd: resolve(import.meta.dir, ".."), env: { ...process.env, NODE_ENV: "production" }, stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error("the test page did not build: " + r.stderr.toString().slice(0, 2000));
  const css = Bun.spawnSync(["bun", "-e", `import { buildCss } from ${JSON.stringify(join(import.meta.dir, "../scripts/build-css"))}; await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: resolve(import.meta.dir, "..") });
  if (css.exitCode !== 0) throw new Error("the css was not made: " + css.stderr.toString().slice(0, 2000));
  writeFileSync(join(dir, "page.css"), `body { margin: 0; padding: 0 16px; } #root { min-height: 1600px; }`);
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>gallery</title><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"><script type="module" src="gallery-carousel-page.js"></script></head><body><div id="root"></div></body></html>`);
  const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", svg: "image/svg+xml" };
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname), h = { "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff" };
    const file = path.startsWith("/media/") ? normalize(join(MEDIA, path.slice(7))) : normalize(join(dir, path.replace(/^\/$/, "/index.html")));
    if (!(file.startsWith(dir + "/") || file.startsWith(MEDIA + "/")) || !(await Bun.file(file).exists())) return new Response("not found", { status: 404, headers: h });
    return new Response(Bun.file(file), { headers: { ...h, "Content-Type": TYPES[file.split(".").pop()!] ?? "application/octet-stream" } });
  } });
  const { launch } = await import("../scripts/cdp");
  page = await launch();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__csp = []; window.__errs = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.effectiveDirective + " " + e.blockedURI)); addEventListener("error", (e) => window.__errs.push(String(e.message).slice(0, 200)));` });
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const open = async (w: number, query = "") => {
  const p = page!;
  await p.viewport(w, 844, w < 700);
  await p.goto(`http://127.0.0.1:${server!.port}/index.html${query}`);
  await p.sleep(900);
  await p.eval(`document.querySelector(".gl-car").scrollIntoView({ block: "center" })`);
  await p.sleep(200);
};
/** the first carousel: its slides' left edges, the current dot, the drag in its transform */
const car = () => page!.eval<{ left: number[]; dot: number; gap: number; track: string }>(`(() => {
  const c = document.querySelector(".gl-car"), s = [...c.querySelectorAll(".gl-slide")].map((e) => e.getBoundingClientRect());
  return { left: s.map((b) => Math.round(b.left)), dot: [...c.querySelectorAll(".gl-dot")].findIndex((d) => d.getAttribute("aria-current") === "true"), gap: +(s[1].left - s[0].right).toFixed(1), track: c.querySelector(".gl-track").style.transform };
})()`);
const viewBox = () => page!.eval<{ x: number; y: number; w: number; h: number }>(`(() => { const b = document.querySelector(".gl-view").getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
/** a finger down at (x0,y0), moved to (x1,y1) in steps over `ms`, lifted (hold: not lifted) */
async function swipe(x0: number, y0: number, x1: number, y1: number, ms = 160, hold = false) {
  const p = page!, steps = 8;
  await p.touch("touchStart", [{ x: x0, y: y0 }]);
  for (let i = 1; i <= steps; i++) { await p.touch("touchMove", [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps }]); await p.sleep(ms / steps); }
  if (!hold) await p.touch("touchEnd", []);
}
/** after `act`, the first slide's left edge sampled every frame for 600 ms (the animation, as the eye sees it) */
const trace = (act: string) => page!.eval<number[]>(`new Promise((done) => {
  const out = []; const sl = () => document.querySelector(".gl-car .gl-slide").getBoundingClientRect().left;
  ${act}
  const t0 = performance.now(); const f = () => { out.push(Math.round(sl())); if (performance.now() - t0 < 600) requestAnimationFrame(f); else done(out); }; requestAnimationFrame(f);
})`);

describe.skipIf(!withBrowser)("the gallery carousel in a browser", () => {
  test("6: slides have a gap (the token --gallery-slide-gap), and the token changes it", async () => {
    await open(390);
    const a = await car();
    expect(a.gap).toBeGreaterThan(4);                                    // not flush
    expect(a.left[1] - a.left[0]).toBeCloseTo((await viewBox()).w + a.gap, 0);   // one slide plus the gap
    await page!.eval(`document.querySelector(".dh-doc").style.setProperty("--gallery-slide-gap", "0px")`);
    expect((await car()).gap).toBe(0);
    await page!.eval(`document.querySelector(".dh-doc").style.setProperty("--gallery-slide-gap", "30px")`);
    expect((await car()).gap).toBe(30);
    // the token alone: the grid's own gap (--gallery-gap) still sets the default
    await page!.eval(`document.querySelector(".dh-doc").style.removeProperty("--gallery-slide-gap"); document.querySelector(".dh-doc").style.setProperty("--gallery-gap", "20px")`);
    expect((await car()).gap).toBe(20);
    expect(await page!.eval<string>(`getComputedStyle(document.querySelector(".gl-grid")).columnGap`)).toBe("20px");
  }, 60000);

  test("5: a swipe makes the slide follow the finger, a long one settles on the next, a short slow one snaps back; no layout shift", async () => {
    await open(390);
    const b = await viewBox(), y = b.y + b.h / 2, h0 = await page!.eval<number>(`document.querySelector(".gl-car").getBoundingClientRect().height`);
    await swipe(b.x + b.w * 0.8, y, b.x + b.w * 0.5, y, 160, true);         // 117 px left, finger still down
    const mid = await car();
    expect(mid.left[0]).toBeLessThan(b.x - 80); expect(mid.left[0]).toBeGreaterThan(b.x - 160);   // it moved with the finger
    expect(mid.dot).toBe(0);
    await page!.touch("touchEnd", []);
    await page!.sleep(500);
    const after = await car();
    expect(after.dot).toBe(1); expect(Math.abs(after.left[1] - b.x)).toBeLessThanOrEqual(1);       // settled, flush with the view
    expect(await page!.eval<number>(`document.querySelector(".gl-car").getBoundingClientRect().height`)).toBe(h0);
    // a short, slow swipe: 30 px over 700 ms goes back
    await swipe(b.x + b.w * 0.6, y, b.x + b.w * 0.6 - 30, y, 700);
    await page!.sleep(500);
    const back = await car();
    expect(back.dot).toBe(1); expect(Math.abs(back.left[1] - b.x)).toBeLessThanOrEqual(1);
    expect(back.track).toMatch(/\+ 0px\)/);                                  // no drag left over: nothing stuck half-way
  }, 60000);

  test("5: the settle is an animation (the slide passes through places between), not a jump", async () => {
    await open(390);
    const b = await viewBox(), y = b.y + b.h / 2;
    const t = page!.eval<number[]>(`new Promise((done) => { const out = []; const sl = () => document.querySelector(".gl-car .gl-slide").getBoundingClientRect().left; const t0 = performance.now(); const f = () => { out.push(Math.round(sl())); if (performance.now() - t0 < 900) requestAnimationFrame(f); else done(out); }; requestAnimationFrame(f); })`);
    await swipe(b.x + b.w * 0.85, y, b.x + b.w * 0.3, y, 120);
    const left = await t;
    const between = left.filter((v) => v < b.x - 120 && v > b.x - b.w - 10);
    expect(between.length).toBeGreaterThan(3);                              // seen on several frames, far from both ends
  }, 60000);

  test("5: a mostly vertical swipe does not move the slides (the page's scroll)", async () => {
    await open(390);
    const b = await viewBox(), x = b.x + b.w / 2;
    const y0 = await page!.eval<number>(`window.scrollY`);
    await swipe(x, b.y + b.h * 0.8, x + 18, b.y + b.h * 0.2, 200);
    await page!.sleep(400);
    const c = await car();
    expect(c.dot).toBe(0); expect(c.track).toMatch(/\+ 0px\)/);
    expect(c.left[0]).toBe(Math.round(b.x));
    expect(await page!.eval<number>(`window.scrollY`)).toBeGreaterThan(y0);   // the page scrolled instead
  }, 60000);

  test("5: the arrow keys and the buttons slide too (several frames between), the keys wrap with loop only", async () => {
    await open(1280);
    const b = await viewBox();
    const k = await trace(`document.querySelector(".gl-view").focus(); document.querySelector(".gl-car").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));`);
    expect(k.filter((v) => v < b.x - 40 && v > b.x - b.w - 10).length).toBeGreaterThan(2);
    expect((await car()).dot).toBe(1);
    const n = await trace(`document.querySelector(".gl-next").click();`);
    expect(n.filter((v) => v < b.x - b.w - 40 && v > b.x - 2 * b.w - 30).length).toBeGreaterThan(2);
    expect((await car()).dot).toBe(2);
  }, 60000);

  test('5: motion="off" changes at once, with no frame in between', async () => {
    await open(1280, "?motion=off");
    const b = await viewBox();
    const k = await trace(`document.querySelector(".gl-next").click();`);
    expect(k.filter((v) => v < b.x - 40 && v > b.x - b.w + 10).length).toBe(0);
    expect((await car()).dot).toBe(1);
  }, 60000);

  test("4 and 5: full screen keeps the dots (and the counter), slides with a swipe and the dots, and the page behind stays", async () => {
    await open(390);
    const b = await viewBox();
    await page!.touch("touchStart", [{ x: b.x + b.w / 2, y: b.y + b.h / 2 }]); await page!.touch("touchEnd", []);   // a tap
    await page!.sleep(500);
    const lb = () => page!.eval<{ count: string; dots: number; current: number; left: number; lbBox: number[] }>(`(() => {
      const l = document.querySelector(".lb"), cur = l.querySelector(".lb-stage img:not([alt=''])"), r = cur.getBoundingClientRect();
      return { count: l.querySelector(".lb-count").textContent, dots: l.querySelectorAll(".lb-dot").length, current: [...l.querySelectorAll(".lb-dot")].findIndex((d) => d.getAttribute("aria-current") === "true"), left: Math.round(r.left), lbBox: [] };
    })()`);
    const s0 = await lb();
    expect(s0.count).toBe("1 / 4"); expect(s0.dots).toBe(4); expect(s0.current).toBe(0);
    // a swipe: the picture follows the finger
    await swipe(300, 400, 170, 400, 160, true);
    const mid = await lb();
    expect(mid.left).toBeLessThan(s0.left - 80);
    await page!.touch("touchEnd", []);
    await page!.sleep(500);
    const s1 = await lb();
    expect(s1.count).toBe("2 / 4"); expect(s1.current).toBe(1); expect(Math.abs(s1.left - s0.left)).toBeLessThanOrEqual(2);
    // a dot goes to its picture, sliding
    const tr = page!.eval<number[]>(`new Promise((done) => { const out = []; const t0 = performance.now(); const f = () => { out.push(Math.round(document.querySelector(".lb-stage img:not([alt=''])").getBoundingClientRect().left)); if (performance.now() - t0 < 700) requestAnimationFrame(f); else done(out); }; document.querySelectorAll(".lb-dot")[3].click(); requestAnimationFrame(f); })`);
    const seen = await tr;
    expect((await lb()).count).toBe("4 / 4");
    expect(seen.length).toBeGreaterThan(5);
    // a short slow swipe in full screen snaps back
    await swipe(250, 400, 230, 400, 700);
    await page!.sleep(500);
    const s3 = await lb(); expect(s3.count).toBe("4 / 4"); expect(Math.abs(s3.left - s0.left)).toBeLessThanOrEqual(2);
    // Escape closes it, and the carousel behind followed to the same picture
    await page!.key("Escape", "Escape", 27); await page!.sleep(300);
    expect(await page!.eval<boolean>(`!!document.querySelector(".lb")`)).toBe(false);
    expect((await car()).dot).toBe(3);
    expect(await page!.eval<number>(`window.__csp.length + window.__errs.length`)).toBe(0);
  }, 60000);

  test("full screen: a double tap still zooms in; while zoomed a swipe pans (the picture does not change); zoomed out it slides again", async () => {
    await open(390);
    const b = await viewBox();
    await page!.touch("touchStart", [{ x: b.x + b.w / 2, y: b.y + b.h / 2 }]); await page!.touch("touchEnd", []);
    await page!.sleep(500);
    const scale = () => page!.eval<number>(`new DOMMatrix(getComputedStyle(document.querySelector(".lb-stage img:not([alt=''])")).transform).a`);
    expect(await scale()).toBe(1);
    const tap = async () => { await page!.touch("touchStart", [{ x: 195, y: 420 }]); await page!.touch("touchEnd", []); };
    await tap(); await tap(); await page!.sleep(300);
    expect(await scale()).toBeGreaterThan(2);
    await swipe(300, 420, 120, 420, 160);
    await page!.sleep(500);
    expect(await page!.eval<string>(`document.querySelector(".lb-count").textContent`)).toBe("1 / 4");   // it panned, it did not turn the page
    await tap(); await tap(); await page!.sleep(300);
    expect(await scale()).toBe(1);
    await swipe(300, 420, 120, 420, 160);
    await page!.sleep(500);
    expect(await page!.eval<string>(`document.querySelector(".lb-count").textContent`)).toBe("2 / 4");
  }, 60000);

  test("4: a grid opens full screen with the dots too; with more pictures than the dots hold (24), the counter alone", async () => {
    await open(390);
    await page!.eval(`document.querySelector(".gl-grid .gl-img").click()`); await page!.sleep(400);
    expect(await page!.eval<number>(`document.querySelectorAll(".lb .lb-dot").length`)).toBe(4);
    expect(await page!.eval<string>(`document.querySelector(".lb-count").textContent`)).toBe("1 / 4");
    await open(390, "?many=1");
    const b = await viewBox();
    await page!.touch("touchStart", [{ x: b.x + b.w / 2, y: b.y + b.h / 2 }]); await page!.touch("touchEnd", []);
    await page!.sleep(500);
    expect(await page!.eval<number>(`document.querySelectorAll(".lb .lb-dot").length`)).toBe(0);
    expect(await page!.eval<string>(`document.querySelector(".lb-count").textContent`)).toBe("1 / 26");
  }, 60000);
});

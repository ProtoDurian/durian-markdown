// The full-screen picture viewer, the plain-image zoom and the audio speed in a real browser (pass 19, Kirin's review of 0.10.0, items B4, B6, B17).
//  - the viewer's arrows work with a MOUSE (a press on an arrow was captured by the picture's drag and the click never reached the button);
//  - the caption keeps one height, so the picture does not jump from one picture to the next;
//  - the zoom buttons (+, -, Fit) and the keys + - 0 work, and so do Cmd/Ctrl with them and Ctrl with the wheel (a trackpad pinch):
//    while the viewer is open they zoom the picture and the browser's page zoom does not get them; once it is closed they are the browser's again;
//  - a plain Markdown image opens in the same viewer (a small one, and one inside a link, do not);
//  - a speed picked BEFORE Play is the speed that plays (the file loads on Play, and loading put the speed back to 1x);
//  - the volume bar knows how full it is (--p).
// Chromium, real CDP mouse and key events. Skipped when google-chrome is not installed, or DH_CDP_TEST=0.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize, resolve } from "node:path";
import type { Page } from "../scripts/cdp";
import { decodePng } from "../scripts/png";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'";
const MD = `# Viewer

\`\`\`gallery title="Three pictures" view=grid columns=3 #pics
![First picture](i1.svg "A short caption")
![Second picture](i2.svg)
![Third picture](i3.svg "A much longer caption that goes on and on, so that it takes more than one line on a phone and still must not move the picture or the arrows around")
\`\`\`

A plain picture: ![A big plain picture](i1.svg "Its caption")

\`\`\`gallery view=single
![A small picture](small.svg)
\`\`\`

\`\`\`gallery view=carousel
![A large picture](large.svg)
![Another picture](i2.svg)
\`\`\`

A small badge: ![a badge](badge.svg)

A linked picture: [![A linked picture](i2.svg)](#pics)

\`\`\`audio src="tone.wav" title="A tone" duration=0:20 wave=bars
\`\`\`

\`\`\`video src="v.mp4" title="A clip" duration=0:12
\`\`\`
`;
/** a picture as an SVG file of this size and colour */
const svg = (w: number, h: number, c: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${c}"/><circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 3}" fill="#fff"/></svg>`;
/** 20 seconds of a 440 Hz tone as a mono 8 kHz 16-bit WAV */
function wav() {
  const rate = 8000, n = rate * 20, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
  const tag = (o: number, s: string) => { for (let i = 0; i < 4; i++) b[o + i] = s.charCodeAt(i); };
  tag(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); tag(8, "WAVE"); tag(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 6000), true);
  return b;
}

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-viewer-"));
  const root = resolve(import.meta.dir, "..");
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { DhDocument } from "${join(root, "src/react/index")}";
    import { documentJson } from "${join(root, "src/react/hydrate")}";
    import { parse } from "${join(root, "src/index")}";
    import { buildCss } from "${join(root, "scripts/build-css")}";
    const doc = parse(${JSON.stringify(MD)});
    await Bun.write(${JSON.stringify(join(dir, "body.html"))}, renderToString(React.createElement(DhDocument, { doc, loadMedia: async () => ({ useDefault: true }) })));
    await Bun.write(${JSON.stringify(join(dir, "doc.json"))}, documentJson(doc));
    await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: root, env: { ...process.env } });
  if (make.exitCode !== 0) throw new Error("the server HTML was not made: " + make.stderr.toString().slice(0, 2000));
  const r = Bun.spawnSync(["bun", "build", join(import.meta.dir, "media-viewer-page.tsx"), "--outdir", dir, "--format=esm", "--target=browser", "--entry-naming=[name].[ext]", "--splitting", "--production"], { cwd: root, env: { ...process.env, NODE_ENV: "production" }, stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error("the test page did not build: " + r.stderr.toString().slice(0, 2000));
  const body = await Bun.file(join(dir, "body.html")).text(), json = (await Bun.file(join(dir, "doc.json")).text()).replace(/</g, "\\u003c");
  writeFileSync(join(dir, "page.css"), `body { margin: 0; padding: 0 16px 3000px; }`);   // tall, so the page scrolls
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>viewer</title><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"></head><body><div id="root">${body}</div><script type="application/json" id="doc">${json}</script><script type="module" src="media-viewer-page.js"></script></body></html>`);
  const files: Record<string, [string, BodyInit]> = {
    "/i1.svg": ["image/svg+xml", svg(1200, 800, "#3b6fd4")], "/i2.svg": ["image/svg+xml", svg(800, 1000, "#c0562f")], "/i3.svg": ["image/svg+xml", svg(1000, 1000, "#2f8f5b")],
    "/small.svg": ["image/svg+xml", svg(300, 200, "#7a4fd0")], "/large.svg": ["image/svg+xml", svg(4000, 3000, "#b8860b")],
    "/badge.svg": ["image/svg+xml", svg(60, 20, "#444")], "/tone.wav": ["audio/wav", wav()], "/v.mp4": ["video/mp4", Bun.file(join(resolve(import.meta.dir, ".."), "src/parts/video/media/sample.mp4"))],
  };
  const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css" };
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname), h = { "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff" };
    if (files[path]) return new Response(files[path][1], { headers: { ...h, "Content-Type": files[path][0] } });
    const file = normalize(join(dir, path.replace(/^\/$/, "/index.html")));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404, headers: h });
    return new Response(Bun.file(file), { headers: { ...h, "Content-Type": TYPES[file.split(".").pop()!] ?? "application/octet-stream" } });
  } });
  const { launch } = await import("../scripts/cdp");
  page = await launch();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__csp = []; window.__errs = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.effectiveDirective + " " + e.blockedURI)); addEventListener("error", (e) => window.__errs.push(String(e.message).slice(0, 200)));` });
  await page.viewport(1280, 900);
  await page.goto(`http://127.0.0.1:${server.port}/index.html`);
  await page.sleep(1500);
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const rect = (sel: string, nth = 0) => page!.eval<{ x: number; y: number; w: number; h: number }>(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${nth}]; e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height }; })()`);
/** a real mouse click on the middle of the element (the move, the press and the release, as a mouse does) */
async function click(sel: string, nth = 0) {
  const p = await rect(sel, nth);
  await page!.mouse("mouseMoved", p.x, p.y); await page!.mouse("mousePressed", p.x, p.y, "left", 1); await page!.sleep(30); await page!.mouse("mouseReleased", p.x, p.y, "left", 0); await page!.sleep(450);
}
const text = (sel: string) => page!.eval<string>(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ""`);
const count = (sel: string) => page!.eval<number>(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
const scale = () => page!.eval<number>(`+(document.querySelector(".lb-slide:not([aria-hidden=true]) img").style.transform.match(/scale\\(([\\d.]+)\\)/) || [0, 0])[1]`);
async function closeViewer() { if (await count(".lb")) { await page!.key("Escape", "Escape", 27); await page!.sleep(400); } if (await count(".lb")) await click(".lb-close"); }

describe.skipIf(!withBrowser)("the picture viewer, the plain-image zoom and the audio speed (Chromium, mouse and keys)", () => {
  test("the page hydrated with no CSP violation and no error", async () => {
    expect(await count(".gl-grid .gl-img")).toBe(3);
    expect(await page!.eval<number>(`window.__csp.length + window.__errs.length`)).toBe(0);
  });
  test("B4: a mouse click on the arrows moves to the next and the previous picture", async () => {
    await click(".gl-grid .gl-img", 0);
    expect(await text(".lb-count")).toBe("1 / 3");
    await click(".lb-next"); expect(await text(".lb-count")).toBe("2 / 3");
    await click(".lb-next"); expect(await text(".lb-count")).toBe("3 / 3");
    await click(".lb-next"); expect(await text(".lb-count")).toBe("1 / 3");   // it wraps
    await click(".lb-prev"); expect(await text(".lb-count")).toBe("3 / 3");
    await closeViewer();
  });
  test("B4: the caption has one height for every picture, and the picture and the arrows stay where they are", async () => {
    await click(".gl-grid .gl-img", 0);
    const seen: string[] = [];
    for (let k = 0; k < 3; k++) {
      expect(await text(".lb-count")).toBe(`${k + 1} / 3`);
      seen.push(await page!.eval<string>(`JSON.stringify(["lb-cap", "lb-stage"].map((c) => document.querySelector("." + c).getBoundingClientRect().height))`));
      await page!.key("ArrowRight", "ArrowRight", 39); await page!.sleep(450);   // the key, so this check does not depend on the arrows
    }
    expect(new Set(seen).size).toBe(1);   // the long caption, the short one and the one with none: the same two heights each time
    await closeViewer();
  });
  test("B17: + - Fit and the keys + - 0 zoom the picture", async () => {
    await click(".gl-grid .gl-img", 1);
    expect(await scale()).toBe(1);
    await click(".lb-z", 1); expect(await scale()).toBe(2);
    await click(".lb-z", 1); expect(await scale()).toBe(4);
    await click(".lb-z", 0); expect(await scale()).toBe(2);
    expect(await text(".lb-fit")).toBe("Fit");
    await click(".lb-fit"); expect(await scale()).toBe(1);
    await page!.eval(`document.querySelector(".lb").focus()`);
    await page!.key("+", "Equal", 187); await page!.sleep(300); expect(await scale()).toBe(1.4);
    await page!.key("0", "Digit0", 48); await page!.sleep(300); expect(await scale()).toBe(1);
    await page!.key("0", "Digit0", 48, 1); await page!.sleep(300); expect(await scale()).toBe(1);   // Alt + 0 is not ours: nothing to see, and nothing prevented
    await closeViewer();
  });
  test("B17: Cmd/Ctrl + - 0 and Ctrl + wheel zoom the picture, and the page's own zoom does not get them", async () => {
    // a listener on the window, in the bubbling phase (after the viewer's), records whether the default was already prevented: if not, the browser would zoom the PAGE
    await page!.eval(`(() => { window.__dp = []; for (const t of ["keydown", "wheel"]) window.addEventListener(t, (e) => window.__dp.push(e.defaultPrevented)); })()`);
    const prevented = () => page!.eval<boolean>(`window.__dp[window.__dp.length - 1]`);
    const CTRL = 2, META = 4;
    await click(".gl-grid .gl-img", 1);
    expect(await scale()).toBe(1);
    const hints = await page!.eval<string>(`JSON.stringify([...document.querySelectorAll(".lb-z")].map((b) => b.title))`);
    expect(JSON.parse(hints)).toEqual(["Zoom out (- or Cmd/Ctrl -)", "Zoom in (+ or Cmd/Ctrl +)", "Fit to screen (0 or Cmd/Ctrl 0)"]);
    for (const [name, mod] of [["Ctrl", CTRL], ["Cmd", META]] as const) {
      // focus on the viewer, then on the page behind it (the keys are caught at the document, so where the focus is does not matter)
      for (const focus of [`document.querySelector(".lb").focus()`, `document.activeElement.blur()`]) {
        await page!.eval(focus);
        await page!.key("=", "Equal", 187, mod); await page!.sleep(120); expect(await scale(), `${name} + (=)`).toBe(1.4);
        expect(await prevented(), `${name} + (=) prevented`).toBe(true);
        await page!.key("+", "Equal", 187, mod | 8); await page!.sleep(120); expect(await scale(), `${name} + (+)`).toBe(1.96);
        await page!.key("-", "Minus", 189, mod); await page!.sleep(120); expect(await scale(), `${name} -`).toBe(1.4);
        expect(await prevented(), `${name} - prevented`).toBe(true);
        await page!.key("+", "NumpadAdd", 107, mod); await page!.sleep(120); expect(await scale(), `${name} numpad +`).toBe(1.96);
        await page!.key("-", "NumpadSubtract", 109, mod); await page!.sleep(120); expect(await scale(), `${name} numpad -`).toBe(1.4);
        await page!.key("0", "Digit0", 48, mod); await page!.sleep(120); expect(await scale(), `${name} 0`).toBe(1);
        expect(await prevented(), `${name} 0 prevented`).toBe(true);
      }
    }
    // Ctrl + wheel = a trackpad pinch: over the picture, and over the top bar (outside the picture area); a plain wheel over the bar is not ours
    const bar = await page!.eval<string>(`JSON.stringify((() => { const r = document.querySelector(".lb-top").getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; })())`);
    const [bx, by] = JSON.parse(bar) as [number, number];
    await page!.wheel(720, 450, 0, -100, CTRL); await page!.sleep(120);
    const s1 = await scale(); expect(s1).toBeGreaterThan(1.3); expect(s1).toBeLessThan(1.6);   // one notch is about 1.5
    expect(await prevented()).toBe(true);
    await page!.wheel(bx, by, 0, 100, CTRL); await page!.sleep(120);
    expect(await scale()).toBeLessThan(s1); expect(await prevented()).toBe(true);
    await click(".lb-fit"); expect(await scale()).toBe(1);
    await page!.wheel(bx, by, 0, -100, 0); await page!.sleep(120);
    expect(await scale()).toBe(1); expect(await prevented()).toBe(false);   // a plain wheel off the picture is the browser's
    await closeViewer();
    // closed: the browser has them again
    await page!.key("=", "Equal", 187, CTRL); await page!.sleep(150); expect(await prevented()).toBe(false);
    await page!.wheel(720, 450, 0, -100, CTRL); await page!.sleep(150); expect(await prevented()).toBe(false);
  }, 30000);
  test("B4: a plain image opens in the same viewer, a small one and a linked one do not", async () => {
    const roles = await page!.eval<string>(`JSON.stringify([...document.querySelectorAll("p img")].map((i) => [i.alt, i.getAttribute("role")]))`);
    expect(JSON.parse(roles)).toEqual([["A big plain picture", "button"], ["a badge", null], ["A linked picture", null]]);
    expect(await page!.eval<string>(`getComputedStyle(document.querySelector('img[alt="A big plain picture"]')).cursor`)).toBe("zoom-in");
    await page!.eval(`document.querySelector('img[alt="A big plain picture"]').scrollIntoView({ block: "center" })`); await page!.sleep(200);
    const y0 = await page!.eval<number>(`scrollY`);
    await click(`img[alt="A big plain picture"]`);
    expect(await count(".lb")).toBe(1);
    expect(await count(".lb-count")).toBe(0);                 // one picture: no counter, no arrows
    expect(await count(".lb-nav")).toBe(0);
    expect(await text(".lb-cap")).toContain("Its caption");
    await click(".lb-z", 1); expect(await scale()).toBe(2);
    await page!.key("Escape", "Escape", 27); await page!.sleep(500);
    expect(await count(".lb")).toBe(0);
    expect(Math.abs((await page!.eval<number>(`scrollY`)) - y0)).toBeLessThan(2);   // the page is where it was
    expect(await page!.eval<string>(`document.activeElement.getAttribute("alt")`)).toBe("A big plain picture");   // and the focus is back on the picture
  });
  // Kirin's test of 0.12.0: the pointer over the picture is a magnifying glass, and a click did nothing. Real mouse events: the stage
  // captures the pointer, so element.click() or a made-up dblclick on the picture does not show what a person gets.
  const PIC = ".lb-slide:not([aria-hidden=true]) img";
  const shown = () => page!.eval<{ w: number; h: number; x: number; y: number; cursor: string; dpr: number }>(`(() => { const e = document.querySelector(${JSON.stringify(PIC)}), b = e.getBoundingClientRect(); return { w: b.width, h: b.height, x: b.left, y: b.top, cursor: getComputedStyle(e).cursor, dpr: devicePixelRatio }; })()`);
  const press = async (x: number, y: number, button: "left" | "right" = "left", wait = 600) => { await page!.mouse("mouseMoved", x, y); await page!.mouse("mousePressed", x, y, button, button === "left" ? 1 : 2); await page!.sleep(30); await page!.mouse("mouseReleased", x, y, button, 0); await page!.sleep(wait); };
  const middle = (r: { x: number; y: number; w: number; h: number }) => [r.x + r.w / 2, r.y + r.h / 2] as const;
  for (const dpr of [1, 2]) for (const [name, opener] of [["a grid picture", ".gl-grid .gl-img"], ["a small picture (300 px wide)", ".gl-one .gl-img"], ["a large picture in a carousel (4000 px wide)", ".gl-car .gl-view"], ["a plain Markdown image", `img[alt="A big plain picture"]`]] as const) {
    test(`a mouse click on the picture, and on +, at least doubles it: ${name}, dpr ${dpr}`, async () => {
      await page!.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: dpr, mobile: false });
      try {
        await click(opener);
        const fit = await shown(); expect(fit.dpr).toBe(dpr); expect(fit.w).toBeGreaterThan(100); expect(fit.cursor).toBe("zoom-in");
        const st = await page!.eval<{ t: number; b: number }>(`(() => { const b = document.querySelector(".lb-stage").getBoundingClientRect(); return { t: b.top, b: b.bottom }; })()`);
        expect(fit.y).toBeGreaterThanOrEqual(st.t - 0.5); expect(fit.y + fit.h).toBeLessThanOrEqual(st.b + 0.5);   // "fit" is the whole picture: a tall one ran off the bottom of the stage
        // the picture: in, then back to exactly where it was
        await press(...middle(fit));
        const one = await shown(); expect(one.w).toBeGreaterThanOrEqual(fit.w * 2); expect(one.h).toBeGreaterThanOrEqual(fit.h * 2); expect(one.cursor).toBe("zoom-out");
        await press(...middle(fit)); expect(await shown()).toEqual(fit);
        // the + button doubles it, and Fit puts it back
        await click(".lb-z", 1); expect((await shown()).w).toBeGreaterThanOrEqual(fit.w * 2 - 0.5);
        await click(".lb-fit"); expect(await shown()).toEqual(fit);
      } finally { await closeViewer(); await page!.viewport(1280, 900); }
    }, 20000);
  }
  // a double click: its two clicks carry their own times, 120 ms apart (on a machine under load the test's calls alone can take longer than a double click may)
  const twice = async (x: number, y: number, between?: string) => {
    const t = Date.now() / 1000; await page!.mouse("mouseMoved", x, y);
    await page!.mouse("mousePressed", x, y, "left", 1, 0, t); await page!.mouse("mouseReleased", x, y, "left", 0, 0, t + 0.03); if (between) await page!.eval(between);
    await page!.mouse("mousePressed", x, y, "left", 1, 0, t + 0.12); await page!.mouse("mouseReleased", x, y, "left", 0, 0, t + 0.15); await page!.sleep(900);
  };
  test("a click zooms where it was clicked; a drag pans and is not a click; a double click zooms once; the right button and the space beside the picture do nothing", async () => {
    try { // (a failure here must not leave the viewer open over the next tests' page)
    await click(".gl-car .gl-view");
    const fit = await shown(), px = fit.x + fit.w * 0.3, py = fit.y + fit.h * 0.4;
    await press(px, py);
    const one = await shown(), k = one.w / fit.w;
    expect(Math.abs((px - one.x) / k - (px - fit.x))).toBeLessThan(1); expect(Math.abs((py - one.y) / k - (py - fit.y))).toBeLessThan(1);   // the same spot of the picture is under the pointer
    await page!.drag(px, py, px - 120, py - 60); await page!.sleep(300);
    const panned = await shown(); expect(panned.w).toBe(one.w); expect(Math.round(panned.x - one.x)).toBe(-120); expect(Math.round(panned.y - one.y)).toBe(-60);
    await press(px, py); expect(await shown()).toEqual(fit);
    await twice(px, py); expect((await shown()).w).toBe(one.w);   // a double click
    await press(px, py); expect(await shown()).toEqual(fit);
    // and on a busy page: the second click reaches the viewer 700 ms late, and is still the second half of a double click
    await twice(px, py, `void setTimeout(() => { const t = performance.now(); while (performance.now() - t < 700); }, 0)`); expect((await shown()).w).toBe(one.w);
    await press(px, py); expect(await shown()).toEqual(fit);
    await press(px, py, "right"); expect(await shown()).toEqual(fit);
    await closeViewer();
    await click(".gl-one .gl-img");
    const small = await shown();
    await press(small.x - 60, small.y + small.h / 2); expect(await shown()).toEqual(small);
    } finally { await closeViewer(); }
  }, 20000);
  test("B6: a speed picked before Play is the speed that plays", async () => {
    await click(".am .mu-btn");
    await click(`.am .mu-item[aria-checked="false"]:last-child`);   // the last speed in the list: 2×
    expect(await page!.eval<string>(`document.querySelector(".am .mu-btn").getAttribute("aria-label")`)).toBe("Speed: 2×");
    await click(".am .m-play");
    await page!.sleep(1200);
    const s = await page!.eval<{ rate: number; paused: boolean; t: number }>(`(() => { const a = document.querySelector(".am audio"); return { rate: a.playbackRate, paused: a.paused, t: a.currentTime }; })()`);
    expect(s.paused).toBe(false);
    expect(s.rate).toBe(2);
    await click(".am .m-play"); await click(".am .m-play"); await page!.sleep(300);   // pause, play again: it stays
    expect(await page!.eval<number>(`document.querySelector(".am audio").playbackRate`)).toBe(2);
  });
  test("S20: a video's speed picked before Play is the speed that plays (the file loads on Play, and loading put the speed back to 1x)", async () => {
    await rect(".vm");
    await click(`.vm [data-dh-slot="speed"] .mu-btn, .vm .mu-btn`);
    await click(`.vm .mu-item[aria-checked="false"]:last-child`);   // the last speed in the list: 2×
    expect(await page!.eval<string>(`document.querySelector(".vm .mu-btn").getAttribute("aria-label")`)).toBe("Speed: 2×");
    await click(".vm .vm-bigplay");
    for (let i = 0; i < 40 && !(await page!.eval<boolean>(`(() => { const v = document.querySelector(".vm video"); return !!v && !v.paused && v.currentTime > 0.1; })()`)); i++) await page!.sleep(250);
    const s = await page!.eval<{ rate: number; def: number; paused: boolean; t: number }>(`(() => { const v = document.querySelector(".vm video"); return { rate: v.playbackRate, def: v.defaultPlaybackRate, paused: v.paused, t: v.currentTime }; })()`);
    expect(s.paused).toBe(false); expect(s.rate).toBe(2); expect(s.def).toBe(2);
    await click(".vm .m-ctl[aria-label=Pause]"); await click(".vm .m-ctl[aria-label=Play]"); await page!.sleep(300);   // pause, play again: it stays
    expect(await page!.eval<number>(`document.querySelector(".vm video").playbackRate`)).toBe(2);
  }, 40000);
  test("B6: the volume bar is filled up to the volume (--p), and the fill follows it", async () => {
    expect(await page!.eval<string>(`document.querySelector(".am .m-vol input").style.getPropertyValue("--p")`)).toBe("1");
    await page!.eval(`(() => { const i = document.querySelector(".am .m-vol input"); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "0.4"); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page!.sleep(200);
    expect(await page!.eval<string>(`document.querySelector(".am .m-vol input").style.getPropertyValue("--p")`)).toBe("0.4");
  });
  test("S4 (B6): the volume bar really is painted up to the volume: a pixel under the fill is the player's colour, a pixel past it is the track's", async () => {
    // volume 0.4: left of 40 % is filled, right of it is the bare track
    await page!.eval(`(() => { const i = document.querySelector(".am .m-vol input"); i.scrollIntoView({ block: "center" }); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "0.4"); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page!.sleep(300);
    const r = await page!.eval<{ x: number; y: number; w: number; h: number; track: string }>(`(() => { const i = document.querySelector(".am .m-vol input"), b = i.getBoundingClientRect(); const probe = document.createElement("i"); probe.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;background:var(--surface-3)"; i.closest(".am").append(probe); const track = getComputedStyle(probe).backgroundColor; probe.remove(); return { x: b.x + scrollX, y: b.y + scrollY, w: b.width, h: b.height, track }; })()`);
    const file = join(tmpdir(), `dh-vol-${process.pid}.png`);
    await page!.shot(file, { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.w), height: Math.ceil(r.h) });
    const img = decodePng(new Uint8Array(await Bun.file(file).arrayBuffer())); rmSync(file, { force: true });
    const at = (fx: number) => { const x = Math.round(fx * img.w), y = Math.round(img.h / 2), i = (y * img.w + x) * img.ch; return [img.px[i], img.px[i + 1], img.px[i + 2]]; };
    const want = r.track.match(/\d+/g)!.slice(0, 3).map(Number);
    const filled = at(0.15), bare = at(0.85);
    const dist = (a: number[], b: number[]) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));
    expect(dist(bare, want), `past the volume: the track colour ${want} (got ${bare})`).toBeLessThanOrEqual(6);
    expect(dist(filled, want), `under the volume: not the track colour (got ${filled})`).toBeGreaterThan(40);
    // and the fill follows: at full volume the same spot is filled
    await page!.eval(`(() => { const i = document.querySelector(".am .m-vol input"); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "1"); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page!.sleep(300); await page!.shot(file, { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.w), height: Math.ceil(r.h) });
    const full = decodePng(new Uint8Array(await Bun.file(file).arrayBuffer())); rmSync(file, { force: true });
    const j = (Math.round(full.h / 2) * full.w + Math.round(0.85 * full.w)) * full.ch;
    expect(dist([full.px[j], full.px[j + 1], full.px[j + 2]], want)).toBeGreaterThan(40);
  });
  test("after all of it: no CSP or Trusted Types violation and no script error (the viewer's code is a file of the page's own, loaded on the first open)", async () => {
    expect(await page!.eval<string>(`JSON.stringify([window.__csp, window.__errs])`)).toBe("[[],[]]");
  });
});

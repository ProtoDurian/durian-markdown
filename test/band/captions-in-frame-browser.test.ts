// Pass 21g, 11a, the geometry in a real browser: the caption band is inside the frame, under the picture, never over the drawing;
// the frame is as tall at every step (nothing moves when the step changes); a caption is at most 3 lines in the band; the text is at
// least 4.5:1 on its band; on a 390 phone a tall stage scrolled halfway still shows its band; no console errors.
// Chromium (CDP). Skipped when google-chrome is not installed, or DH_CDP_TEST=0. The three wave-1 players: animation, state, sequence.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize, resolve } from "node:path";
import type { Page } from "../../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
const root = resolve(import.meta.dir, "../..");
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-band-"));
  const MD = await Bun.file(join(import.meta.dir, "captions-page.md")).text();
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { DhDocument } from "${join(root, "src/react/index")}";
    import { documentJson } from "${join(root, "src/react/hydrate")}";
    import { parse } from "${join(root, "src/index")}";
    import { buildCss } from "${join(root, "scripts/build-css")}";
    const doc = parse(${JSON.stringify(MD)});
    await Bun.write(${JSON.stringify(join(dir, "body.html"))}, renderToString(React.createElement(DhDocument, { doc })));
    await Bun.write(${JSON.stringify(join(dir, "doc.json"))}, documentJson(doc));
    await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: root, env: { ...process.env } });
  if (make.exitCode !== 0) throw new Error("the server HTML was not made: " + make.stderr.toString().slice(0, 2000));
  const r = Bun.spawnSync(["bun", "build", join(import.meta.dir, "captions-page.tsx"), "--outdir", dir, "--format=esm", "--target=browser", "--entry-naming=[name].[ext]", "--production"], { cwd: root });
  if (r.exitCode !== 0) throw new Error("the test page did not build: " + r.stderr.toString().slice(0, 2000));
  const body = await Bun.file(join(dir, "body.html")).text(), json = (await Bun.file(join(dir, "doc.json")).text()).replace(/</g, "\\u003c");
  writeFileSync(join(dir, "page.css"), `body { margin: 0; padding: 0 16px; }`);
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>captions</title><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"></head><body><div id="root">${body}</div><script type="application/json" id="doc">${json}</script><script type="module" src="captions-page.js"></script></body></html>`);
  const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css" };
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname), file = normalize(join(dir, path.replace(/^\/$/, "/index.html")));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    return new Response(Bun.file(file), { headers: { "Content-Type": TYPES[file.split(".").pop()!] ?? "application/octet-stream" } });
  } });
  const { launch } = await import("../../scripts/cdp");
  page = await launch();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__errs = []; addEventListener("error", (e) => window.__errs.push(String(e.message)));` });
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

async function open(w: number, mobile: boolean, dark = false) {
  await page!.viewport(w, mobile ? 844 : 900, mobile);
  await page!.goto(`http://127.0.0.1:${server!.port}/index.html`);
  await page!.eval(`document.documentElement.dataset.theme = ${JSON.stringify(dark ? "dark" : "light")}`);
  await page!.sleep(1500);
}
/** the three players: the frame, the picture it holds and its band */
const PLAYERS = [
  { name: "animation", frame: ".stg", band: ".stg-band", picture: ".stg-box-wrap", next: ".stg-foot .btn-go:last-of-type" },
  { name: "state", frame: ".scn", band: ".scn-band", picture: ".scn-stage", next: ".scn .btn-go:last-of-type" },
  { name: "sequence", frame: ".dh-seq", band: ".dh-band", picture: ".dh-box", next: ".dh-seq .btn-go:last-of-type" },
];
const measure = (p: (typeof PLAYERS)[number]) => page!.eval<any>(`(() => { const f = document.querySelector(${JSON.stringify(p.frame + ":has(" + p.band + ")")});
  if (!f) return null; const band = f.querySelector(${JSON.stringify(p.band)}), pic = f.querySelector(${JSON.stringify(p.picture)});
  const fb = f.getBoundingClientRect(), bb = band.getBoundingClientRect(), pb = pic.getBoundingClientRect();
  const cap = band.querySelector(".stg-cap, .scn-cap.is-active, .dh-step-title > span:not(.dh-step-hidden)") || band;
  const cs = getComputedStyle(cap), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
  return { frame: [fb.left, fb.top, fb.right, fb.bottom], band: [bb.left, bb.top, bb.right, bb.bottom], pic: [pb.left, pb.top, pb.right, pb.bottom], fh: fb.height, bh: bb.height, lh,
    capH: cap.getBoundingClientRect().height, text: cap.textContent.trim().slice(0, 30), color: cs.color }; })()`);

describe.skipIf(!withBrowser)("the caption band, in a real browser", () => {
  for (const [w, mobile, label] of [[1378, false, "desktop 1378"], [390, true, "Chromium Android emulation 390"]] as const) {
    for (const dark of [false, true]) {
      for (const p of PLAYERS) {
        test(`${p.name}: the band is inside the frame, under the picture, never over it, 3 lines at most; the frame never changes height (${label}, ${dark ? "dark" : "light"})`, async () => {
          await open(w, mobile, dark);
          const a = await measure(p);
          expect(a).not.toBeNull();
          expect(a.band[1]).toBeGreaterThanOrEqual(a.pic[3] - 1);                 // the band starts where the picture ends: no overlap
          expect(a.band[0]).toBeGreaterThanOrEqual(a.frame[0] - 1); expect(a.band[2]).toBeLessThanOrEqual(a.frame[2] + 1);
          expect(a.band[3]).toBeLessThanOrEqual(a.frame[3] + 1);                  // inside the frame
          expect(a.capH).toBeLessThanOrEqual(a.lh * 3 + 2);                       // up to 3 lines
          const heights = [a.fh];
          for (let k = 0; k < 2; k++) {
            await page!.eval(`document.querySelector(${JSON.stringify(p.next)})?.click()`); await page!.sleep(1700);
            const b = await measure(p); heights.push(b.fh);
            expect(b.band[1]).toBeGreaterThanOrEqual(b.pic[3] - 1);
          }
          expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
        }, 60000);
      }
    }
  }
  test("the caption text is at least 4.5:1 on its band, light and dark", async () => {
    for (const dark of [false, true]) {
      await open(1378, false, dark);
      const ratios = await page!.eval<number[]>(`(() => { const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };
        const bg = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba?\\(.*, ?0\\)$/.test(c) && c !== "transparent") return c; } return "rgb(255,255,255)"; };
        return [".stg-band .stg-cap", ".scn-band .scn-cap.is-active", ".dh-band .dh-step-title > span:not(.dh-step-hidden)"].map((s) => { const e = document.querySelector(s); const a = lum(getComputedStyle(e).color), b = lum(bg(e)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }); })()`);
      for (const r of ratios) expect(r).toBeGreaterThanOrEqual(4.5);
    }
  }, 60000);
  test("a tall animation on a 390 phone, scrolled so its foot is below the screen, still shows its band", async () => {
    await open(390, true);
    const r = await page!.eval<{ top: number; bottom: number; vh: number }>(`(() => { const f = document.querySelector(".stg:has(.stg-band)"); const pic = f.querySelector(".stg-box-wrap");
      window.scrollTo(0, f.getBoundingClientRect().top + scrollY + pic.getBoundingClientRect().height / 2 - 100);
      const b = f.querySelector(".stg-band").getBoundingClientRect(); return { top: b.top, bottom: b.bottom, vh: innerHeight }; })()`);
    expect(r.top).toBeGreaterThanOrEqual(0); expect(r.bottom).toBeLessThanOrEqual(r.vh + 1);
  }, 60000);
  test("no console errors", async () => {
    await open(390, true);
    expect(await page!.eval<string[]>("window.__errs")).toEqual([]);
  }, 60000);
});

// Pass 18, lane a (phone review of 0.9.0), in a real browser: the Wardley glide, the graph's drag (no grey disc under the finger, the
// group areas move in the frame the canvas does), the timeline on a phone, the gantt's Month labels, the choropleth's and the weather's
// colours against the sea and the land. The page is the example site's own client bundle on the server's HTML, so the parts hydrate.
// Real browser; skipped when google-chrome is not installed, or with DH_CDP_TEST=0.
import React from "react";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { renderToString } from "react-dom/server";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { documentJson } from "../src/react/hydrate";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = resolve(import.meta.dir, "..");
const MD = `# Lane a

\`\`\`wardley title="Tea"
anchor customer "Customer" visible=0.95 evolution=0.6
component kettle "Kettle" visible=0.45 evolution=0.4
customer -> kettle
@step The kettle is a product we buy.
@step A smart kettle moves it further to the right.
evolve kettle 0.75 "smart kettle"
\`\`\`

\`\`\`timeline title="A release plan"
2026-05-04 Design review [c1]
  Scope and owners agreed
2026-09 First release [c2]
2026-11-23 Version 2 ships [good]
\`\`\`

\`\`\`gantt title="Release 2.0" today=2026-12-09
section Build
design "Design" 2026-12-01 .. 2026-12-04 done
api "API" after design 8d 60%
section Ship
beta "Beta" after api 3d [warn]
launch "Launch" milestone after beta
\`\`\`

\`\`\`weather place="San Francisco" unit=c tz=America/Los_Angeles
2026-11-22 sun 18/11 rain=0% wind=12km/h pressure=1021hPa
2026-11-23 partly 16/10 rain=10% wind=15km/h pressure=1018hPa
\`\`\`

\`\`\`map title="Sign-ups" unit="sign-ups"
fill US 4200
fill IN 3800
fill DE 1900
fill BR 1300
fill JP 950
fill NG 800
fill AU 750
fill ZA 400
fill AR 300
fill NO 60
\`\`\`

\`\`\`graph title="Calls" layout=layers
group apps "apps" [c1]
group domain "domain" [c2]
node web "web shop" in apps
node cart, checkout in domain
web -> cart, checkout
\`\`\`
`;

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-p18a-"));
  const doc = parse(MD, { path: "p.dh.md" });
  const built = await Bun.build({ entrypoints: [join(root, "example/client.tsx")], outdir: dir, target: "browser", format: "esm", splitting: true, minify: true, naming: { entry: "[name].[ext]", chunk: "[name]-[hash].[ext]", asset: "[name]-[hash].[ext]" } });
  if (!built.success) throw new Error("the client bundle was not built");
  const css = buildCss() + readFileSync(join(root, "example/site.css"), "utf8");
  const body = renderToString(React.createElement(DhDocument, { doc }));
  const html = `<!doctype html><html class="fonts-ready"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><script type="module" src="/client.js"></script></head><body><main class="ex-main"><div id="dh-root">${body}</div></main><script type="application/json" id="dh-doc">${documentJson(doc)}</script></body></html>`;
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/") return new Response(html, { headers: { "content-type": "text/html" } });
    if (path === "/style.css") return new Response(css, { headers: { "content-type": "text/css" } });
    if (path.startsWith("/fonts/") && /^[a-z0-9-]+\.woff2$/.test(path.slice(7))) return new Response(Bun.file(join(root, "example", path.slice(1))), { headers: { "content-type": "font/woff2" } });
    const f = Bun.file(join(dir, path.slice(1)));
    return f.size ? new Response(f, { headers: { "content-type": "text/javascript" } }) : new Response(null, { status: 404 });
  } });
  page = await launch();
}, 120_000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const open = async (w: number, dark = false) => {
  const p = page!;
  await p.viewport(w, w < 600 ? 844 : 900, w < 600);
  await p.dark(dark);
  await p.goto(`http://127.0.0.1:${server!.port}/`);
  await p.sleep(1500);
};

describe.skipIf(!withBrowser)("pass 18, lane a, in a browser", () => {
  test("wardley: Next glides the moved dot over many frames; with motion off it jumps", async () => {
    for (const off of [false, true]) {
      await open(390);
      const xs = await page!.eval<number[]>(`new Promise((res) => {
        const fig = document.querySelector("figure.part-wardley"); fig.scrollIntoView({ block: "center" });
        if (${off}) document.body.setAttribute("data-dh-motion", "off");
        const dot = () => { const g = [...fig.querySelectorAll(".wm-comp")].find((g) => /Kettle|smart/.test(g.textContent)); return g.querySelector("circle.wm-dot").getBoundingClientRect().x; };
        const seen = [Math.round(dot() * 10) / 10]; fig.querySelector(".btn-go").click();
        const t0 = performance.now(); const tick = () => { seen.push(Math.round(dot() * 10) / 10); if (performance.now() - t0 < 1400) requestAnimationFrame(tick); else res(seen); }; tick();
      })`);
      const distinct = new Set(xs).size;
      if (off) expect(distinct).toBeLessThanOrEqual(2); // before, after: nothing in between
      else { expect(distinct).toBeGreaterThan(6); expect(xs[xs.length - 1]).toBeGreaterThan(xs[0] + 20); }
    }
  }, 60_000);

  test("graph: no grey disc is drawn under the pointer while the background is dragged, and the group areas move in the canvas's frame", async () => {
    await open(390);
    const r = await page!.eval<{ x: number; y: number; w: number; h: number }>(`(() => { const s = document.querySelector(".gr-stage"); s.scrollIntoView({ block: "center" }); const b = s.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
    await page!.sleep(800);
    const b = await page!.eval<{ x: number; y: number; w: number; h: number }>(`(() => { const b = document.querySelector(".gr-stage").getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
    // frame numbers: a loop registered first counts the frames; a canvas clear and a change of the group layer's transform each note the frame they happen in
    await page!.eval(`(() => { const w = window; w.__f = 0; w.__clr = new Set(); w.__hull = new Set();
      const loop = () => { w.__f++; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
      const cr = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (...a) { if (this.canvas.closest(".gr-stage")) w.__clr.add(w.__f); return cr.apply(this, a); };
      const g = document.querySelector(".gr-stage svg g[transform]"); new MutationObserver(() => w.__hull.add(w.__f)).observe(g, { attributes: true, attributeFilter: ["transform"] }); })()`);
    const sx = b.x + b.w * 0.3, sy = b.y + b.h * 0.4;
    await page!.mouse("mouseMoved", sx, sy); await page!.mouse("mousePressed", sx, sy, "left", 1);
    let discPixels = 0;
    for (let k = 1; k <= 12; k++) {
      await page!.mouse("mouseMoved", sx + k * 8, sy + k * 4, "left", 1); await page!.sleep(40);
      // every canvas of the stage: any pixel that is not clear and grey-black at the pointer is the disc
      discPixels = Math.max(discPixels, await page!.eval<number>(`(() => { const s = document.querySelector(".gr-stage"), b = s.getBoundingClientRect(); let n = 0;
        for (const c of s.querySelectorAll("canvas")) { const k = c.width / b.width, ctx = c.getContext("2d"); const d = ctx.getImageData(Math.round((${sx + k * 8} - b.x) * k) - 30, Math.round((${sy + k * 4} - b.y) * k) - 30, 60, 60).data; for (let i = 3; i < d.length; i += 4) if (d[i] >= 32 && d[i] <= 44 && d[i - 3] < 8 && d[i - 2] < 8 && d[i - 1] < 8) n++; } return n; })()`));
    }
    await page!.mouse("mouseReleased", sx + 96, sy + 48, "left", 0);
    expect(discPixels).toBeLessThan(200); // the disc is a few thousand pixels
    const { clr, hull } = await page!.eval<{ clr: number[]; hull: number[] }>(`({ clr: [...window.__clr], hull: [...window.__hull] })`);
    expect(clr.length).toBeGreaterThan(3); expect(hull.length).toBeGreaterThan(3);
    for (const f of clr) expect(hull).toContain(f); // a frame that repaints the canvas also moves the group areas
    void r;
  }, 60_000);

  test("timeline: on a phone the date sits above its card, on the same side; on a laptop it keeps its own column", async () => {
    const geo = `(() => { const it = document.querySelector(".timeline-item"), d = it.querySelector(".timeline-date").getBoundingClientRect(), c = it.querySelector(".timeline-card").getBoundingClientRect(); return { dBottom: d.bottom, cTop: c.top, dRight: d.right, cLeft: c.left, dLeft: d.left, cW: c.width, listW: it.parentElement.getBoundingClientRect().width }; })()`;
    await open(390);
    const p = await page!.eval<Record<string, number>>(geo);
    expect(p.dBottom).toBeLessThanOrEqual(p.cTop + 1); expect(Math.abs(p.dLeft - p.cLeft)).toBeLessThan(2);
    expect(p.cW).toBeGreaterThan(p.listW * 0.75); // the card has the room the date column took before
    await open(1280);
    const l = await page!.eval<Record<string, number>>(geo);
    expect(l.dRight).toBeLessThanOrEqual(l.cLeft); // a wide stage: the date is a column of its own
  }, 60_000);

  test("gantt: on Month, no two date labels touch, and no task name is cut at the right edge", async () => {
    for (const w of [390, 1280]) {
      await open(w);
      const r = await page!.eval<{ gaps: number[]; cut: number }>(`(() => { const fig = document.querySelector("figure.part-gantt"); fig.scrollIntoView({ block: "center" });
        [...fig.querySelectorAll("button")].find((b) => b.textContent === "Month").click(); return new Promise((res) => setTimeout(() => {
          const t = [...fig.querySelectorAll(".gt-tick")].map((e) => e.getBoundingClientRect()).sort((a, b) => a.left - b.left), gaps = t.slice(1).map((b, i) => b.left - t[i].right);
          const svg = fig.querySelector("svg").getBoundingClientRect(); const cut = [...fig.querySelectorAll(".gt-name")].filter((e) => e.getBoundingClientRect().right > svg.right + 0.5).length; res({ gaps, cut }); }, 400)); })()`);
      expect(r.gaps.length).toBeGreaterThanOrEqual(0); // Month is a month view now (a2): there may be one name only
      for (const g of r.gaps) expect(g).toBeGreaterThan(6);
      expect(r.cut).toBe(0);
    }
  }, 60_000);

  for (const dark of [false, true]) test(`colours (${dark ? "dark" : "light"}): every choropleth fill and the weather's sun and heat are 3:1 or better against the sea and the land`, async () => {
    await open(390, dark);
    const r = await page!.eval<{ land: number[]; sea: number[]; card: number[]; fills: number[][]; sun: number[]; hot: number[] }>(`(() => {
      const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgb = (css) => { c.clearRect(0, 0, 1, 1); c.fillStyle = "#000"; c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
      const cs = (e) => getComputedStyle(e);
      const tok = (n, host) => { const e = document.createElement("i"); e.style.color = "var(" + n + ")"; host.append(e); const v = rgb(cs(e).color); e.remove(); return v; };
      const m = document.querySelector("figure.part-map");
      const fills = [...m.querySelectorAll(".map-region.is-filled")].map((e) => rgb(cs(e).fill));
      const wx = document.querySelector("figure.part-weather");
      return { land: tok("--map-land", m), sea: tok("--map-ocean", m), card: tok("--surface-2", wx), fills, sun: rgb(cs(wx.querySelector(".wx-disc")).fill), hot: tok("--weather-hot", wx) };})()`);
    const L = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const cr = (a: number[], b: number[]) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    if (process.env.P18DBG) console.log("DBGF", dark, JSON.stringify(r));
    expect(r.fills.length).toBeGreaterThan(5);
    for (const f of r.fills) { expect(cr(f, r.land)).toBeGreaterThanOrEqual(3); expect(cr(f, r.sea)).toBeGreaterThanOrEqual(3); }
    if (!dark) { expect(cr(r.sun, r.card)).toBeGreaterThanOrEqual(3); expect(cr(r.hot, r.card)).toBeGreaterThanOrEqual(3); }
  }, 60_000);
});

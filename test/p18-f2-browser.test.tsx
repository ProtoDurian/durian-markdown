// Pass 18, lane f2, in a real browser: a Wardley glide cut short by a second Next starts from the place on screen (no jump); the graph does
// its layer work once a frame while it is dragged; a flame on a phone holds its height before the page is hydrated.
// Same page set-up as p18-lane-a-browser.test.tsx. Skipped when google-chrome is missing, or DH_CDP_TEST=0.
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
const MD = `# Lane f2

\`\`\`wardley title="Tea"
anchor customer "Customer" visible=0.95 evolution=0.6
component kettle "Kettle" visible=0.45 evolution=0.2
component pot "Pot" visible=0.3 evolution=0.3
customer -> kettle
@step The kettle is a product we buy.
@step A smart kettle moves it further to the right.
evolve kettle 0.85 "smart kettle"
@step The pot follows, and the kettle stays where it is.
evolve pot 0.7 "smart pot"
\`\`\`

\`\`\`flame title="One request" unit=ms
0 120 request
  2 14 auth.check
  15 95 handler.order
    16 70 db.query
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
  dir = mkdtempSync(join(tmpdir(), "dh-p18f2-"));
  const doc = parse(MD, { path: "p.dh.md" });
  const built = await Bun.build({ entrypoints: [join(root, "example/client.tsx")], outdir: dir, target: "browser", format: "esm", splitting: true, minify: true, naming: { entry: "[name].[ext]", chunk: "[name]-[hash].[ext]", asset: "[name]-[hash].[ext]" } });
  if (!built.success) throw new Error("the client bundle was not built");
  const css = buildCss() + readFileSync(join(root, "example/site.css"), "utf8");
  const body = renderToString(React.createElement(DhDocument, { doc }));
  const html = `<!doctype html><html class="fonts-ready"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><script type="module" src="/client.js"></script></head><body><main class="ex-main"><div id="dh-root">${body}</div></main><script type="application/json" id="dh-doc">${documentJson(doc)}</script></body></html>`;
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/nojs") return new Response(html.replace(/<script type="module"[^>]*><\/script>/, ""), { headers: { "content-type": "text/html" } });
    if (path === "/") return new Response(html, { headers: { "content-type": "text/html" } });
    if (path === "/style.css") return new Response(css, { headers: { "content-type": "text/css" } });
    if (path.startsWith("/fonts/") && /^[a-z0-9-]+\.woff2$/.test(path.slice(7))) return new Response(Bun.file(join(root, "example", path.slice(1))), { headers: { "content-type": "font/woff2" } });
    const f = Bun.file(join(dir, path.slice(1)));
    return f.size ? new Response(f, { headers: { "content-type": "text/javascript" } }) : new Response(null, { status: 404 });
  } });
  page = await launch();
}, 120_000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

describe.skipIf(!withBrowser)("pass 18, lane f2, in a browser", () => {
  test("wardley: Next pressed twice, 200 ms apart, never moves the dot more than a tenth of the move in one frame", async () => {
    const p = page!;
    await p.viewport(390, 844, true); await p.dark(false);
    await p.goto(`http://127.0.0.1:${server!.port}/`); await p.sleep(1500);
    // the kettle's x at rest on step 1 and on step 2 (a full move is the difference)
    const xs = await p.eval<number[]>(`new Promise((res) => {
      const fig = document.querySelector("figure.part-wardley"); fig.scrollIntoView({ block: "center" });
      const dot = () => { const g = [...fig.querySelectorAll(".wm-comp")].find((g) => /Kettle|smart/.test(g.textContent)); return g.querySelector("circle.wm-dot").getBoundingClientRect().x; };
      const next = () => fig.querySelector(".btn-go").click();
      const seen = [dot()]; const t0 = performance.now(); let n = 0;
      const tick = () => { const t = performance.now() - t0; if (n === 0) { n = 1; next(); } if (n === 1 && t > 200) { n = 2; next(); } seen.push(dot()); if (t < 1500) requestAnimationFrame(tick); else res(seen); }; tick();
    })`);
    const move = Math.abs(xs[xs.length - 1] - xs[0]);
    expect(move).toBeGreaterThan(30);
    let worst = 0; for (let k = 1; k < xs.length; k++) worst = Math.max(worst, Math.abs(xs[k] - xs[k - 1]));
    expect(worst).toBeLessThan(move / 10);
  }, 60_000);

  test("graph: while the background is dragged, the layer work runs at most once in a frame", async () => {
    const p = page!;
    await p.viewport(390, 844, true); await p.dark(false);
    await p.goto(`http://127.0.0.1:${server!.port}/`); await p.sleep(1500);
    const b = await p.eval<{ x: number; y: number; w: number; h: number }>(`(() => { const s = document.querySelector(".gr-stage"); s.scrollIntoView({ block: "center" }); const b = s.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
    await p.sleep(800);
    await p.eval(`(() => { const w = window; w.__f = 0; w.__per = new Map();
      const loop = () => { w.__f++; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
      const g = document.querySelector(".gr-stage svg g[transform]"); new MutationObserver((ms) => { w.__per.set(w.__f, (w.__per.get(w.__f) || 0) + ms.length); }).observe(g, { attributes: true, attributeFilter: ["transform"] }); })()`);
    const sx = b.x + b.w * 0.3, sy = b.y + b.h * 0.4;
    await p.mouse("mouseMoved", sx, sy); await p.mouse("mousePressed", sx, sy, "left", 1);
    // many moves in a row without waiting: a phone sends several touch moves in a frame
    await p.eval(`(() => { for (let k = 1; k <= 24; k++) window.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: ${sx} + k * 3, clientY: ${sy} + k * 1.5, buttons: 1 })); })()`); // one task: 24 moves
    await p.sleep(300);
    await p.mouse("mouseReleased", sx + 72, sy + 36, "left", 0);
    const per = await p.eval<number[]>(`[...window.__per.values()]`);
    expect(per.length).toBeGreaterThan(0);
    expect(await p.eval<number>(`window.__per.size`)).toBeGreaterThan(0);
    expect(Math.max(...per)).toBeLessThanOrEqual(1);
  }, 60_000);

  test("flame on a phone: the page held the chart's height before it was hydrated, so hydration moves almost nothing", async () => {
    const p = page!;
    await p.viewport(390, 844, true); await p.dark(false);
    const box = `(() => { const f = document.querySelector(".flame"), r = f.getBoundingClientRect(); return { h: r.height, layout: f.dataset.layout, bottom: document.body.scrollHeight }; })()`;
    await p.goto(`http://127.0.0.1:${server!.port}/nojs`); await p.sleep(800);
    const before = await p.eval<{ h: number; layout: string; bottom: number }>(box);
    await p.goto(`http://127.0.0.1:${server!.port}/`); await p.sleep(1800);
    const after = await p.eval<{ h: number; layout: string; bottom: number }>(box);
    expect(after.layout).toBe("down");
    expect(Math.abs(after.h - before.h)).toBeLessThan(40);
    expect(Math.abs(after.bottom - before.bottom)).toBeLessThan(60);
  }, 60_000);
});

// The flame part in a real browser (0.10.0, owner's phone review). Guards: (1) nothing inside a .flame is faded when nothing
// is searched (the down layout once picked up the scene's dimmed-entity rule and the whole chart sat at 42% opacity);
// (2) the down layout reads left to right: the root is in the left column, for a chart and a graph, whatever dir= says.
// The Flame component is drawn on the server at a phone width (390) with the real built CSS. Skipped without google-chrome.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const CHART = "0 120 request\n  2 14 auth.check\n  15 95 handler.order\n    16 70 db.query";
const GRAPH = "main;serve;parse 120\nmain;serve;db.query 300\nmain;gc 45";
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-flame-"));
  const root = join(import.meta.dir, "..");
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { Flame } from "${join(root, "src/parts/flame/view")}";
    import { parseFlame } from "${join(root, "src/parts/flame/part")}";
    import { LIMITS } from "${join(root, "src/index")}";
    import { Budget } from "${join(root, "src/core/budget")}";
    import { buildCss } from "${join(root, "scripts/build-css")}";
    const mk = (body, attrs) => parseFlame({ body, bodyLine: 4, line: 3, attrs, head: body, steps: [] }, LIMITS, new Budget({ steps: 1e12, values: 1e12, chars: 1e12 }));
    const stage = { width: 390, theme: "light", motion: "off", report() {} };
    const one = (id, spec) => '<div id="' + id + '" style="width:390px">' + renderToString(React.createElement(Flame, { spec, error: null, ui: {}, stage, static: false })) + '</div>';
    const body = [one("chart", mk(${JSON.stringify(CHART)}, {})), one("graph", mk(${JSON.stringify(GRAPH)}, {})), one("graph-dir-down", mk(${JSON.stringify(GRAPH)}, { dir: "down" })), one("chart-dir-up", mk(${JSON.stringify(CHART)}, { dir: "up" }))].join("");
    await Bun.write(${JSON.stringify(join(dir, "body.html"))}, body);
    await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: root });
  if (make.exitCode !== 0) throw new Error("the page was not made: " + make.stderr.toString().slice(0, 2000));
  const body = await Bun.file(join(dir, "body.html")).text();
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>flame</title><link rel="stylesheet" href="styles.css"></head><body style="margin:0"><main>${body}</main></body></html>`);
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const file = normalize(join(dir, decodeURIComponent(new URL(req.url).pathname).replace(/^\/$/, "/index.html")));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    return new Response(Bun.file(file), { headers: { "Content-Type": file.endsWith(".css") ? "text/css" : "text/html; charset=utf-8" } });
  } });
  const { launch } = await import("../scripts/cdp");
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

async function open(dark = false) {
  const p = page!;
  await p.viewport(390, 900);
  await p.send("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  await p.goto(`http://127.0.0.1:${server!.port}/index.html`);
  await p.sleep(300);
}
const IDS = ["chart", "graph", "graph-dir-down", "chart-dir-up"];

describe.skipIf(!withBrowser)("flame in a browser", () => {
  for (const dark of [false, true]) test(`no .flame descendant is faded when nothing is searched (${dark ? "dark" : "light"})`, async () => {
    await open(dark);
    const bad = await page!.eval<string[]>(`(() => { const out = []; for (const f of document.querySelectorAll(".flame")) { if (!f.classList.contains("fl-down")) out.push("not down: " + f.parentElement.id);
      for (const e of [f, ...f.querySelectorAll("*")]) { const o = getComputedStyle(e).opacity; if (o !== "1") out.push(f.parentElement.id + " " + e.tagName + "." + (e.getAttribute("class") || "") + " " + o); } } return out; })()`);
    expect(bad).toEqual([]);
  });
  test("the down layout puts the root in the left column, for the chart and the graph, whatever dir= says", async () => {
    await open();
    for (const id of IDS) {
      const r = await page!.eval<{ root: number; deeper: number[] }>(`(() => { const gs = [...document.querySelectorAll("#${id} .fl-frame")].map((g) => ({ x: g.getBoundingClientRect().left, id: +g.getAttribute("data-fid") }));
        return { root: Math.min(...gs.filter((g) => g.id === 0).map((g) => g.x)), deeper: gs.filter((g) => g.id !== 0).map((g) => g.x) }; })()`);
      expect(r.deeper.every((x) => x >= r.root)).toBe(true);
      expect(r.deeper.some((x) => x > r.root + 20)).toBe(true);
    }
  });
});

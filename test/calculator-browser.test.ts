// Calculators in a real browser (pass 18, phone review items 9 to 12: "inputs do not update outputs"). A calculator with no chart under
// it kept its rows, result, verdict and tiles at the start values while the reader moved its inputs (0.9.0: the chart part fell back
// to the page's first evaluation when there was no chart to draw). Here each input is moved by touch (a tap on the slider track or the
// button, a phone-sized page with touch) and by keyboard, and every output must follow. The tank calculator's chart must redraw for
// each of its two sliders. Chromium, real CDP touch events. Skipped when google-chrome is not installed, or DH_CDP_TEST=0.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize, resolve } from "node:path";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'";

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-calc-"));
  const MD = await Bun.file(join(import.meta.dir, "calculator-page.md")).text();
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { DhDocument } from "${join(import.meta.dir, "../src/react/index")}";
    import { documentJson } from "${join(import.meta.dir, "../src/react/hydrate")}";
    import { parse } from "${join(import.meta.dir, "../src/index")}";
    import { buildCss } from "${join(import.meta.dir, "../scripts/build-css")}";
    const doc = parse(${JSON.stringify(MD)});
    await Bun.write(${JSON.stringify(join(dir, "body.html"))}, renderToString(React.createElement(DhDocument, { doc })));
    await Bun.write(${JSON.stringify(join(dir, "doc.json"))}, documentJson(doc));
    await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: resolve(import.meta.dir, ".."), env: { ...process.env } });
  if (make.exitCode !== 0) throw new Error("the server HTML was not made: " + make.stderr.toString().slice(0, 2000));
  const r = Bun.spawnSync(["bun", "build", join(import.meta.dir, "calculator-page.tsx"), "--outdir", dir, "--format=esm", "--target=browser", "--entry-naming=[name].[ext]", "--production"], { cwd: resolve(import.meta.dir, ".."), env: { ...process.env, NODE_ENV: "production" }, stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error("the test page did not build: " + r.stderr.toString().slice(0, 2000));
  const body = await Bun.file(join(dir, "body.html")).text(), json = (await Bun.file(join(dir, "doc.json")).text()).replace(/</g, "\\u003c");
  writeFileSync(join(dir, "page.css"), `body { margin: 0; padding: 0 16px; }`);
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>calculators</title><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"></head><body><div id="root">${body}</div><script type="application/json" id="doc">${json}</script><script type="module" src="calculator-page.js"></script></body></html>`);
  const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css" };
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname), h = { "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff" };
    const file = normalize(join(dir, path.replace(/^\/$/, "/index.html")));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404, headers: h });
    return new Response(Bun.file(file), { headers: { ...h, "Content-Type": TYPES[file.split(".").pop()!] ?? "application/octet-stream" } });
  } });
  const { launch } = await import("../scripts/cdp");
  page = await launch();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__csp = []; window.__errs = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.effectiveDirective + " " + e.blockedURI)); addEventListener("error", (e) => window.__errs.push(String(e.message).slice(0, 200)));` });
  await page.viewport(390, 844, true);
  await page.goto(`http://127.0.0.1:${server.port}/index.html`);
  await page.sleep(1200);
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

/** the calculator whose title holds `t`, as a JS expression */
const calc = (t: string) => `[...document.querySelectorAll('.chart[data-dh-layout="calculator"]')].find((c) => c.querySelector(".chart-title").textContent.includes(${JSON.stringify(t)}))`;
/** what the reader sees: the result, every row value, verdict and tile count, and the chart's lines */
const outputs = (t: string) => page!.eval<{ result: string; rows: string; svg: string }>(`(() => { const c = ${calc(t)};
  return { result: c.querySelector(".pc-result-value").textContent,
    rows: [...c.querySelectorAll(".pc-row-value, .pc-line b, .pc-verdict b, .pc-units-key b")].map((x) => x.textContent).join("|"),
    svg: [...c.querySelectorAll("svg path")].map((p) => p.getAttribute("d")).join(";") }; })()`);
/** the centre of an element inside the calculator, scrolled into view; `fx` is how far along it (0 to 1) */
async function spot(t: string, sel: string, fx = 0.5) {
  return page!.eval<{ x: number; y: number }>(`(() => { const e = ${calc(t)}.querySelectorAll(${JSON.stringify(sel)})[0]; e.scrollIntoView({ block: "center" });
    const b = e.getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height / 2 }; })()`);
}
async function tap(t: string, sel: string, fx = 0.5) {
  const p = await spot(t, sel, fx);
  await page!.touch("touchStart", [p]); await page!.sleep(40); await page!.touch("touchEnd", []); await page!.sleep(250);
}
const valueOf = (t: string, sel: string) => page!.eval<string>(`${calc(t)}.querySelector(${JSON.stringify(sel)}).value`);
const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;

describe.skipIf(!withBrowser)("calculators follow their inputs (touch and keyboard)", () => {
  test("9: the storage bill (no chart): sliders, the select, the toggle and the presets all change the result", async () => {
    const T = "storage cost";
    expect((await outputs(T)).result).toBe("$75.60");
    await tap(T, "input[type=range]", 0.9);                      // Data stored, near its top
    const stored = +(await valueOf(T, "input[type=range]"));
    expect(stored).toBeGreaterThan(1200);
    expect((await outputs(T)).result).toBe(money(+(stored * 0.023).toFixed(2) + 48));
    await page!.eval(`${calc(T)}.querySelector("select").focus()`); await page!.key("ArrowDown", "ArrowDown", 40); await page!.sleep(250);
    if ((await valueOf(T, "select")) !== "Archive") {               // a closed select that does not step with arrows: pick like a picker does
      await page!.eval(`(() => { const s = ${calc(T)}.querySelector("select"); s.value = "Archive"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`); await page!.sleep(250);
    }
    const archive = await outputs(T);
    expect(archive.rows.split("|")[0]).toBe("0.4");               // the class factor follows the select
    expect(archive.result).toBe(money(+(stored * 0.023 * 0.4).toFixed(2) + 48));
    await tap(T, "input[type=checkbox]");                          // Keep a second copy
    expect((await outputs(T)).result).toBe(money(+(stored * 0.023 * 0.4 * 2).toFixed(2) + 48));
    await tap(T, ".pc-presets button");                            // Small archive: 200 GB, 20 million requests, Archive (the copy stays on)
    expect((await outputs(T)).result).toBe(money(+(200 * 0.023 * 0.4 * 2).toFixed(2) + 8));
    await page!.eval(`${calc(T)}.querySelector("input[type=range]").focus()`); await page!.key("ArrowRight", "ArrowRight", 39); await page!.sleep(250);
    expect((await outputs(T)).result).toBe(money(+(300 * 0.023 * 0.4 * 2).toFixed(2) + 8));
  }, 60000);

  test("10: the tank: the days figure and the chart follow both sliders", async () => {
    const T = "tank is full";
    const a = await outputs(T);
    expect(a.result).toBe("0.56 days");
    expect(a.svg.length).toBeGreaterThan(0);
    await tap(T, "input[type=range]", 0.9);                       // Inflow up: the tank fills sooner, the line climbs faster
    const b = await outputs(T);
    expect(b.result).not.toBe(a.result);
    expect(b.svg).not.toBe(a.svg);
    await page!.eval(`${calc(T)}.querySelectorAll("input[type=range]")[1].focus()`); await page!.key("ArrowRight", "ArrowRight", 39); await page!.sleep(900);
    const c = await outputs(T);                                    // Tank size up a step: a later day, a higher cap
    expect(c.result).not.toBe(b.result);
    expect(c.svg).not.toBe(b.svg);
  }, 60000);

  test("11: the seed packets: rows, verdict and tiles follow the sliders and the presets", async () => {
    const T = "seed packets";
    expect((await outputs(T)).rows).toBe("320 seeds|400 seeds|Enough seed|16|4|0");
    await tap(T, "input[type=range]", 0.9);                       // many more beds: short of seed
    const beds = +(await valueOf(T, "input[type=range]")), need = beds * 40, spare = 400 - need;
    expect(spare).toBeLessThan(0);
    const o = await outputs(T);
    expect(o.result).toBe(`${spare.toLocaleString("en-US")} seeds`);
    expect(o.rows).toBe(`${need.toLocaleString("en-US")} seeds|400 seeds|Short of seed|20|0|${Math.round(-spare / 20)}`);
    await tap(T, ".pc-presets button");                           // Small garden: 3 beds, 2 packets
    expect((await outputs(T)).rows).toBe("120 seeds|200 seeds|Enough seed|6|4|0");
    await page!.eval(`${calc(T)}.querySelector("input[type=range]").focus()`); await page!.key("ArrowRight", "ArrowRight", 39); await page!.sleep(250);
    expect((await outputs(T)).result).toBe("40 seeds");             // 4 beds: 160 needed, 200 in the packets
  }, 60000);

  test("12: the trays: the result and the tiles follow the slider", async () => {
    const T = "trays";
    expect((await outputs(T)).rows).toBe("40|24");
    await tap(T, "input[type=range]", 0.95);
    const filled = +(await valueOf(T, "input[type=range]"));
    expect(filled).toBeGreaterThan(40);
    expect(await outputs(T)).toMatchObject({ result: `${64 - filled} trays`, rows: `${filled}|${64 - filled}` });
    expect(await page!.eval<number>(`${calc(T)}.querySelectorAll(".pc-tiles .pc-tile.tone-good").length`)).toBe(filled);
    await page!.eval(`${calc(T)}.querySelector("input[type=range]").focus()`); await page!.key("ArrowLeft", "ArrowLeft", 37); await page!.sleep(250);
    expect((await outputs(T)).rows).toBe(`${filled - 1}|${65 - filled}`);
  }, 60000);

  test("no CSP or Trusted Types refusals, no page errors", async () => {
    expect(await page!.eval<string[]>("window.__csp")).toEqual([]);
    expect(await page!.eval<string[]>("window.__errs")).toEqual([]);
  });
});

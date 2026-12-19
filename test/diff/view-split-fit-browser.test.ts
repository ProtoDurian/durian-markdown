// The split view never scrolls sideways (pass 22, SPLITFIX 2): every engine sample pair, Raw and Rendered, split forced,
// at 360, 375 and 390 px, in Chromium (Android emulation) and WebKit (iPhone emulation, DH_PLAYWRIGHT). The view's
// scrollWidth is at most its clientWidth, the page does not scroll sideways, each Rendered column is at least 140 px.
// Wide content (a table, a diagram) scrolls or shrinks inside its OWN cell.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../../scripts/build-css";
import { launch, type Page } from "../../scripts/cdp";
import { diffDocuments } from "../../src/diff";
import { sample, SAMPLE_NAMES } from "./samples";

setDefaultTimeout(240000);
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "../..");
const PW = process.env.DH_PLAYWRIGHT ?? "";
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-diff-fit-"));
  const J = (p: string) => JSON.stringify(join(root, p));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import { createRoot } from ${J("node_modules/react-dom/client")};
import { renderDiff } from ${J("src/diff/view-index")};
const q = new URLSearchParams(location.search);
const model = await (await fetch("/m-" + q.get("s") + ".json")).json();
const o: any = { idPrefix: "t-", identifierPrefix: "t-", view: q.get("view") || undefined, modeToggle: true, mode: "split" };
createRoot(document.getElementById("app")!).render(renderDiff(model, o));`);
  const r = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", splitting: true, naming: "[name].[ext]" });
  if (!r.success) throw new Error(r.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody{margin:0;padding:8px 0} main{width:min(1240px,100% - 16px);margin:auto}");
  const shell = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app" class="dh-doc"></main><script src="fixture.js" type="module"></script>`;
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const p = new URL(req.url).pathname.slice(1);
    if (/^[\w.-]+\.(js|css)$/.test(p)) return new Response(Bun.file(join(dir, p)), { headers: { "Content-Type": p.endsWith(".js") ? "text/javascript" : "text/css" } });
    const m = /^m-([\w-]+)\.json$/.exec(p);
    if (m) { const s = sample(m[1]); return Response.json(diffDocuments(s.old, s.new)); }
    return new Response(shell, { headers: { "Content-Type": "text/html" } });
  } });
  page = await launch();
}, 120000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

/** run in the page: what scrolls sideways, and the Rendered columns. Returns problems as text, empty when fine. */
const CHECK = `(() => {
  const bad = [], W = innerWidth, root = document.querySelector('.dh-diff');
  const vis = (e) => !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0;
  const over = (label, e) => { if (vis(e) && e.scrollWidth > e.clientWidth + 1) bad.push(label + ' scrolls sideways: ' + e.scrollWidth + ' content vs ' + e.clientWidth + ' client'); };
  over('view', root);
  over('rendered', root.querySelector('.dh-rendered'));
  over('raw view', root.querySelector('.dh-rawview'));
  for (const e of root.querySelectorAll('.dh-rawview .diff-body, .dh-rawview .diff')) over('raw ' + e.className, e);
  if (document.documentElement.scrollWidth > W + 1) bad.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' vs ' + W);
  for (const r of root.querySelectorAll('.dh-rendered .dh-row')) {
    if (!vis(r)) continue;
    const cells = [...r.querySelectorAll(':scope > .dh-cell')].filter(vis);
    if (cells.length === 2) for (const c of cells) if (c.getBoundingClientRect().width < 140) bad.push('column ' + Math.round(c.getBoundingClientRect().width) + ' px wide (row ' + r.dataset.row + ')');
  }
  if (bad.length) { const c = root.querySelector('.dh-rendered') || root; const R = c.getBoundingClientRect().right; const offs = [...root.querySelectorAll('*')].filter((e) => vis(e) && e.getBoundingClientRect().right > R + 1).slice(0, 5).map((e) => e.tagName + '.' + String(e.className).slice(0, 40) + ' w=' + Math.round(e.getBoundingClientRect().width) + ' r=' + Math.round(e.getBoundingClientRect().right - R)); bad.push('OFFENDERS ' + offs.join('; ')); }
  const sp = root.querySelector('.dh-rawview .diff-sp');   // Raw split: the two texts are equal (the numbers and signs take 76 px of each side: 90 px of text is 4 to 5 words at 360 px)
  if (vis(sp)) {
    const row = [...sp.querySelectorAll('tr')].find((r) => r.children.length >= 4 && vis(r));
    const ts = row ? [...row.querySelectorAll('td.diff-t')].map((c) => c.getBoundingClientRect().width) : [];
    if (ts.length === 2 && (Math.min(...ts) < 90 || Math.abs(ts[0] - ts[1]) > 2)) bad.push('raw split texts ' + ts.map(Math.round).join(' and ') + ' px; cells ' + [...row.children].map((c) => Math.round(c.getBoundingClientRect().width)).join(' '));
  }
  return [...new Set(bad)].slice(0, 6).join(' | ');
})()`;
const WIDTHS = [360, 375, 390];
const url = (name: string, view: string) => `http://127.0.0.1:${server!.port}/x?s=${name}&view=${view}`;

describe.skipIf(!enabled)("the split view never scrolls sideways, Chromium Android emulation", () => {
  for (const w of WIDTHS) test(`${w} px: every sample, Raw and Rendered`, async () => {
    const fails: string[] = [];
    for (const name of SAMPLE_NAMES) for (const view of ["raw", "rendered"]) {
      await page!.viewport(w, 844, true);
      await page!.goto(url(name, view));
      for (let i = 0; i < 100 && !(await page!.eval<boolean>(`!!document.querySelector('.dh-diff .dh-bar') && document.fonts.status === 'loaded'`)); i++) await page!.sleep(100);
      await page!.sleep(700);
      const r = await page!.eval<string>(CHECK);
      if (r) fails.push(`${name} ${view}: ${r}`);
    }
    expect(fails, `${w} px`).toEqual([]);
  });
});

describe.skipIf(!enabled || !PW)("the split view never scrolls sideways, WebKit iPhone emulation", () => {
  for (const w of WIDTHS) test(`${w} px: every sample, Raw and Rendered`, async () => {
    const { webkit, devices } = await import(join(PW, "node_modules/playwright"));
    const b = await webkit.launch();
    try {
      const p = await (await b.newContext({ ...devices["iPhone 15"], viewport: { width: w, height: 844 } })).newPage();
      const fails: string[] = [];
      for (const name of SAMPLE_NAMES) for (const view of ["raw", "rendered"]) {
        await p.goto(url(name, view));
        await p.waitForSelector(".dh-diff .dh-bar", { timeout: 60000 });
        await p.waitForTimeout(800);
        const r = await p.evaluate(CHECK);
        if (r) fails.push(`${name} ${view}: ${r}`);
      }
      expect(fails, `${w} px`).toEqual([]);
    } finally { await b.close(); }
  });
});

// the browser's own "ResizeObserver loop completed with undelivered notifications" notice must not appear when the layout is switched (the view measures on the next frame)
describe.skipIf(!enabled || !PW)("no ResizeObserver loop error, WebKit iPhone emulation, dark", () => {
  test("switching Split / Unified / Raw / Rendered many times logs no page error", async () => {
    const { webkit, devices } = await import(join(PW, "node_modules/playwright"));
    const b = await webkit.launch();
    try {
      const p = await (await b.newContext({ ...devices["iPhone 15"], viewport: { width: 390, height: 844 }, colorScheme: "dark" })).newPage();
      const errs: string[] = [];
      p.on("pageerror", (e: Error) => errs.push(String(e).slice(0, 200)));
      p.on("console", (m: any) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
      await p.goto(url("prose-edit", "rendered"));
      await p.waitForSelector(".dh-diff .dh-bar", { timeout: 60000 });
      await p.waitForTimeout(800);
      for (let i = 0; i < 4; i++) {
        for (const act of ["view:raw", "mode:split", "mode:unified", "mode:split", "view:rendered", "mode:unified", "mode:split", "view:raw"]) {
          await p.locator(`[data-dh-act="${act}"]`).tap({ timeout: 15000 });
          await p.waitForTimeout(120);
        }
      }
      await p.waitForTimeout(500);
      expect(errs).toEqual([]);
    } finally { await b.close(); }
  });
});

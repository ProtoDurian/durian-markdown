// Split at every width, and one switch for both views (pass 22, SPLITFIX). Raw and Rendered x Split and Unified at 1280
// (desktop Chromium) and 390 (Chromium Android emulation; WebKit iPhone emulation with DH_PLAYWRIGHT): tapping Split gives
// two columns in both views, ONE Split | Unified switch drives both (no second pill inside Raw), the page never scrolls sideways.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../../scripts/build-css";
import { launch, type Page } from "../../scripts/cdp";
import { diffDocuments } from "../../src/diff";
import { renderDiffHtml } from "../../src/diff/view-index";
import { sample } from "./samples";

setDefaultTimeout(90000);
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "../..");
const S = sample("code-change"), P = sample("prose-edit");
// the prose pair plus the code pair in one page: Rendered has rows and a code block, Raw has the line diff
const OLD = P.old + "\n" + S.old, NEW = P.new + "\n" + S.new;
const MODEL = diffDocuments(OLD, NEW);

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-diff-split-"));
  const J = (p: string) => JSON.stringify(join(root, p));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${J("node_modules/react")}; import { createRoot } from ${J("node_modules/react-dom/client")};
import { renderDiff, hydrateReact } from ${J("src/diff/view-index")};
const model = ${JSON.stringify(MODEL)}; const q = new URLSearchParams(location.search);
const o: any = { idPrefix: "t-", identifierPrefix: "t-", view: q.get("view") || undefined, modeToggle: true };
if (q.get("mode")) o.mode = q.get("mode");
if (location.pathname === "/s") hydrateReact(document.getElementById("app")!, model as any, o).then(() => ((window as any).hydrated = true));
else createRoot(document.getElementById("app")!).render(renderDiff(model as any, o));`);
  const r = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", splitting: true, naming: "[name].[ext]" });
  if (!r.success) throw new Error(r.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody{margin:0;padding:8px 0} main{width:min(1240px,100% - 16px);margin:auto}");
  const shell = (inner: string) => `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app" class="dh-doc">${inner}</main><script src="fixture.js" type="module"></script>`;
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const u = new URL(req.url), p = u.pathname.slice(1);
    if (/^[\w.-]+\.(js|css)$/.test(p)) return new Response(Bun.file(join(dir, p)), { headers: { "Content-Type": p.endsWith(".js") ? "text/javascript" : "text/css" } });
    if (p === "s") { const mode = u.searchParams.get("mode") as any, view = u.searchParams.get("view") as any; return new Response(shell(await renderDiffHtml(MODEL, { idPrefix: "t-", identifierPrefix: "t-", modeToggle: true, ...(mode ? { mode } : {}), ...(view ? { view } : {}) })), { headers: { "Content-Type": "text/html" } }); }
    return new Response(shell(""), { headers: { "Content-Type": "text/html" } });
  } });
  page = await launch();
}, 120000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const ev = <T>(s: string) => page!.eval<T>(s);
async function open(path: string, w: number, mobile: boolean, query = "") {
  await page!.viewport(w, mobile ? 844 : 900, mobile);
  await page!.goto(`http://127.0.0.1:${server!.port}/${path}${query}`);
  for (let i = 0; i < 100; i++) {
    if (await ev<boolean>(path === "s" ? `!!window.hydrated && !!document.querySelector(".dh-diff")` : `!!document.querySelector(".dh-diff .dh-bar")`)) { await page!.sleep(600); return; }
    await page!.sleep(100);
  }
  throw new Error("did not draw");
}
async function tap(sel: string, nth = 0) {
  await ev(`document.querySelectorAll(${JSON.stringify(sel)})[${nth}].scrollIntoView({block:'center'})`);
  const r = await ev<{ x: number; y: number }>(`(()=>{const e=document.querySelectorAll(${JSON.stringify(sel)})[${nth}];const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await page!.mouse("mousePressed", r.x, r.y, "left", 1); await page!.mouse("mouseReleased", r.x, r.y, "left", 0); await page!.sleep(500);
}
const noSideScroll = () => ev<boolean>(`document.documentElement.scrollWidth <= innerWidth + 1`);
/** are the two columns of the shown view side by side? Rendered: a grid row's two cells; Raw: the diff part's split table is the one drawn */
const twoColumns = (view: "raw" | "rendered") => ev<boolean>(view === "rendered"
  ? `(()=>{const r=[...document.querySelectorAll('.dh-rendered .dh-row')].find(r=>r.querySelectorAll(':scope > .dh-cell').length===2&&r.getBoundingClientRect().height>0);if(!r)return false;const [a,b]=[...r.children].map(c=>c.getBoundingClientRect());return b.left>=a.right-1&&Math.abs(a.top-b.top)<1&&a.width>=140&&b.width>=140&&b.right<=innerWidth+1})()`
  : `(()=>{const sp=document.querySelector('.dh-rawview .diff-sp'),u=document.querySelector('.dh-rawview .diff-u');const body=sp&&sp.closest('.diff-body');return !!sp&&sp.getBoundingClientRect().width>0&&(!u||u.getBoundingClientRect().width===0)&&body.scrollWidth<=body.clientWidth+2})()`);
const oneColumn = (view: "raw" | "rendered") => ev<boolean>(view === "rendered"
  ? `(()=>{const r=[...document.querySelectorAll('.dh-rendered .dh-row')].find(r=>r.querySelectorAll(':scope > .dh-cell').length>=1&&r.getBoundingClientRect().height>0);const k=[...r.children].map(c=>c.getBoundingClientRect()).filter(x=>x.width>0);return k.every(x=>Math.abs(x.left-k[0].left)<1)})()`
  : `(()=>{const sp=document.querySelector('.dh-rawview .diff-sp'),u=document.querySelector('.dh-rawview .diff-u');return !!u&&u.getBoundingClientRect().width>0&&(!sp||sp.getBoundingClientRect().width===0)})()`);
const pressed = (act: string) => ev<string>(`document.querySelector('[data-dh-act="${act}"]').getAttribute('aria-pressed')`);

describe.skipIf(!enabled)("Split works at every width, in Raw and in Rendered, from one switch", () => {
  for (const [w, mobile, label] of [[1280, false, "desktop 1280"], [390, true, "Chromium Android emulation 390"]] as const) {
    for (const path of ["a", "s"]) {
      test(`${label}, ${path === "a" ? "React" : "static HTML + hydrateReact"}: Raw and Rendered x Split and Unified`, async () => {
        await open(path, w, mobile);
        for (const view of ["raw", "rendered"] as const) {
          await tap(`[data-dh-act="view:${view}"]`);
          // one switch: the view's own Split | Unified pair, and none inside Raw
          expect(await ev<number>(`document.querySelectorAll('.dh-diff [data-dh-act^="mode:"]').length`), `${view} switch`).toBe(2);
          expect(await ev<number>(`document.querySelectorAll('.dh-rawview .diff-seg, .dh-rawview [aria-label="View"]').length`), `${view} no inner pill`).toBe(0);
          // the switch is visible and enabled in both views
          expect(await ev<boolean>(`(()=>{const b=document.querySelector('[data-dh-act="mode:split"]');return b.getBoundingClientRect().width>0&&!b.disabled})()`), `${view} enabled`).toBe(true);
          await tap('[data-dh-act="mode:split"]');
          expect(await twoColumns(view), `${label} ${view} split: two columns`).toBe(true);
          expect(await pressed("mode:split"), `${view} pressed`).toBe("true");
          expect(await noSideScroll(), `${label} ${view} split: no page overflow`).toBe(true);
          await tap('[data-dh-act="mode:unified"]');
          expect(await oneColumn(view), `${label} ${view} unified: one column`).toBe(true);
          expect(await pressed("mode:unified"), `${view} pressed unified`).toBe("true");
          expect(await noSideScroll(), `${label} ${view} unified: no page overflow`).toBe(true);
          // the one switch drives both: choosing Split here is Split in the other view too
          await tap('[data-dh-act="mode:split"]');
          await tap(`[data-dh-act="view:${view === "raw" ? "rendered" : "raw"}"]`);
          expect(await twoColumns(view === "raw" ? "rendered" : "raw"), `${label} other view follows`).toBe(true);
        }
      });
    }
    test(`${label}: a mode chosen by the host is honoured at this width; no mode is the automatic default (unified when narrow)`, async () => {
      await open("a", w, mobile, "?mode=split");
      expect(await twoColumns("rendered"), "mode=split").toBe(true);
      expect(await noSideScroll()).toBe(true);
      await open("a", w, mobile, "?mode=unified");
      expect(await oneColumn("rendered"), "mode=unified").toBe(true);
      await open("a", w, mobile);
      expect(await (mobile ? oneColumn("rendered") : twoColumns("rendered")), "auto").toBe(true);
    });
  }
});

const PW = process.env.DH_PLAYWRIGHT ?? "";
describe.skipIf(!enabled || !PW)("Split at 390 in WebKit iPhone emulation", () => {
  test("Raw and Rendered x Split and Unified: two columns after a tap, no page overflow, one switch", async () => {
    const { webkit, devices } = await import(join(PW, "node_modules/playwright"));
    const b = await webkit.launch();
    try {
      const ctx = await b.newContext({ ...devices["iPhone 15"], viewport: { width: 390, height: 844 } });
      const p = await ctx.newPage();
      await p.goto(`http://127.0.0.1:${server!.port}/a`);
      await p.waitForSelector(".dh-diff .dh-bar", { timeout: 90000 });
      await p.waitForTimeout(800);
      for (const view of ["raw", "rendered"]) {
        await p.locator(`[data-dh-act="view:${view}"]`).tap();
        expect(await p.evaluate(`document.querySelectorAll('.dh-rawview .diff-seg').length`), view).toBe(0);
        await p.locator('[data-dh-act="mode:split"]').tap();
        await p.waitForTimeout(500);
        expect(await p.evaluate(view === "rendered"
          ? `(()=>{const r=[...document.querySelectorAll('.dh-rendered .dh-row')].find(r=>r.querySelectorAll(':scope > .dh-cell').length===2&&r.getBoundingClientRect().height>0);const [a,c]=[...r.children].map(x=>x.getBoundingClientRect());return c.left>=a.right-1&&Math.abs(a.top-c.top)<1})()`
          : `(()=>{const sp=document.querySelector('.dh-rawview .diff-sp');return !!sp&&sp.getBoundingClientRect().width>0})()`), `${view} split`).toBe(true);
        const over = await p.evaluate(`(()=>{const W=innerWidth;const rr=document.querySelector('.dh-rendered');return {rr:rr&&[getComputedStyle(rr).overflowX,rr.clientWidth,rr.scrollWidth,rr.getBoundingClientRect().width,document.querySelector('.dh-diff').getBoundingClientRect().width,document.querySelector('.dh-diff').dataset.want],sw:document.documentElement.scrollWidth,W,els:[...document.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>W+1&&!e.closest('.dh-rendered,.diff-body')).slice(0,6).map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().right))}})()`);
        expect(over.sw <= over.W + 1, `${view} no overflow ${JSON.stringify(over)}`).toBe(true);
        await p.locator('[data-dh-act="mode:unified"]').tap();
      }
    } finally { await b.close(); }
  }, 300000);
});

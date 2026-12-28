// Pass 21j: whole documents disappeared from the Format page while it hydrated (3 of 158 at 360 wide, 1 at 1280). A caption that
// took 3 lines or fewer under the controls but more than 3 in the band (its type and padding differ) went in and out of the band
// until React stopped (error 185) and removed the document. Two rules, in a real browser at 360 and 656 (touch) and 1280 (mouse):
//   1. the four documents that disappeared, and every stepped sample of the Format page, keep their HTML, with no uncaught error;
//   2. a part that throws once live leaves the HTML it had on the page; the rest of its document works on.
// The test page puts each document in frames of several widths, because the loop needed one particular width of caption.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize, resolve } from "node:path";
import type { Page } from "../../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = resolve(import.meta.dir, "../.."), LOOP = join(import.meta.dir, "../fixtures/caption-loop"), FORMAT = join(root, "fixtures/format");
const PADS = [0, 8, 13, 17, 24, 32];   // the frames' side padding, px
const THROWS = "---\ntitle: throws\n---\n\nBefore the part.\n\n```terminal\n$ echo hello\nhello\n```\n\nAfter the part.\n";
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;

beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-loop-"));
  const docs: { name: string; md: string; pad: number; throws?: boolean }[] = [];
  for (const f of readdirSync(LOOP).sort()) for (const pad of PADS) docs.push({ name: `${f.replace(".dh.md", "")}-${pad}`, md: readFileSync(join(LOOP, f), "utf8"), pad });
  for (const f of readdirSync(FORMAT).sort()) { const md = readFileSync(join(FORMAT, f), "utf8"); if (/^(@step|```(sequence|state|er|class))/m.test(md)) docs.push({ name: f.replace(".dh.md", ""), md, pad: 13 }); }
  docs.push({ name: "throws", md: THROWS, pad: 13, throws: true });
  writeFileSync(join(dir, "docs.json"), JSON.stringify(docs));
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { DhDocument } from "${join(root, "src/react/index")}";
    import { documentJson, HydrationOrder, TurnContext } from "${join(root, "src/react/hydrate")}";
    import { parse } from "${join(root, "src/index")}";
    import { buildCss } from "${join(root, "scripts/build-css")}";
    import { Loops } from "${join(import.meta.dir, "caption-loop-page")}";
    const docs = await Bun.file(${JSON.stringify(join(dir, "docs.json"))}).json(); let body = "";
    for (const [i, d] of docs.entries()) { const doc = parse(d.md), id = "document-" + i;
      const html = renderToString(React.createElement(TurnContext.Provider, { value: null }, React.createElement(DhDocument, { doc, components: d.throws ? { terminal: Loops } : undefined })), { identifierPrefix: id + "-" });
      body += '<section class="frame" style="padding:12px ' + d.pad + 'px"><div data-document="' + id + '" data-name="' + d.name + '"' + (d.throws ? ' data-throws="1"' : "") + '>' + html + '</div></section><script type="application/json" id="' + id + '">' + documentJson(doc).replace(/</g, "\\\\u003c") + '</script>'; }
    await Bun.write(${JSON.stringify(join(dir, "body.html"))}, body);
    await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: root, env: { ...process.env } });
  if (make.exitCode !== 0) throw new Error("the server HTML was not made: " + make.stderr.toString().slice(0, 2000));
  const r = Bun.spawnSync(["bun", "build", join(import.meta.dir, "caption-loop-page.tsx"), "--outdir", dir, "--format=esm", "--target=browser", "--entry-naming=[name].[ext]", "--production"], { cwd: root });
  if (r.exitCode !== 0) throw new Error("the test page did not build: " + r.stderr.toString().slice(0, 2000));
  writeFileSync(join(dir, "page.css"), `body { margin: 0; } main { max-width: 760px; margin: 0 auto; padding: 0 16px; } .frame { border: 1px solid #ccd; border-radius: 12px; margin: 20px 0; }`);
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>captions</title><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"></head><body><main>${await Bun.file(join(dir, "body.html")).text()}</main><script type="module" src="caption-loop-page.js"></script></body></html>`);
  const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css" };
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname), file = normalize(join(dir, path.replace(/^\/$/, "/index.html")));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    return new Response(Bun.file(file), { headers: { "Content-Type": TYPES[file.split(".").pop()!] ?? "application/octet-stream" } });
  } });
  const { launch } = await import("../../scripts/cdp");
  page = await launch();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__errs = []; addEventListener("error", (e) => window.__errs.push(String(e.message)));
    addEventListener("DOMContentLoaded", () => { window.__had = [...document.querySelectorAll("[data-document]")].map((d) => ({ d, parts: d.querySelectorAll(".dh-turn").length })); });` });
}, 120000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const HYDRATED = `new Promise((res, rej) => { const s = Date.now(), t = () => (dispatchEvent(new Event("dh-wake-all")), document.readyState === "complete" && !document.querySelector(".dh-turn[data-wait]")) ? res(true) : Date.now() - s > 90000 ? rej(new Error("not hydrated: " + document.querySelectorAll(".dh-turn[data-wait]").length + " parts wait")) : setTimeout(t, 100); t(); })`;

describe.skipIf(!withBrowser)("hydration never removes a document", () => {
  for (const [w, h, touch] of [[360, 801, true], [656, 728, true], [1280, 800, false]] as const) {
    test(`${w} wide, ${touch ? "touch" : "mouse"}: every document keeps its HTML, no uncaught error`, async () => {
      const p = page!;
      await p.viewport(w, h, touch); await p.goto(`http://127.0.0.1:${server!.port}/index.html?not=throws`);
      await p.eval(HYDRATED);
      await p.sleep(800);
      const r = await p.eval<{ docs: number; gone: string[]; errs: string[]; stages: number }>(`(() => {
        return { docs: __had.length, stages: document.querySelectorAll("[data-band]").length, gone: __had.filter((x) => x.d.isConnected).filter((x) => !x.d.querySelector(".dh-doc") || x.d.querySelectorAll(".dh-turn").length !== x.parts || x.d.getBoundingClientRect().height < 40).map((x) => x.d.dataset.name), errs: __errs }; })()`);
      expect(r.docs).toBeGreaterThan(40);
      expect(r.stages).toBeGreaterThan(24);   // the samples really draw players with captions
      expect(r.gone).toEqual([]);
      expect(r.errs).toEqual([]);
    }, 120000);
  }
  test("a part that throws once live keeps what it showed, and the rest of its document works on", async () => {
    const p = page!;
    await p.viewport(360, 801, true); await p.goto(`http://127.0.0.1:${server!.port}/index.html?only=throws`); await p.sleep(1500);
    // (React's development build reports a caught error to the window too, so this page's error count says nothing)
    const r = await p.eval<{ words: string[]; waits: number; copies: number }>(`(() => { const T = document.querySelector("[data-throws]");
      return { words: [...T.querySelectorAll("p")].map((x) => x.textContent), waits: T.querySelectorAll("[data-wait]").length, copies: T.querySelectorAll(".loops").length }; })()`);
    expect(r.words).toEqual(["Before the part.", "The server drew these words.", "After the part."]);
    expect(r.copies).toBe(1);
    expect(r.waits).toBe(0);
  }, 60000);
  // The loop came only when a part woke up at an unlucky width for its words, so the four documents wake up at many: six frame widths
  // (PADS) times these letter spacings (em). On the code before the fix the first three went at 360. The packet through kube-proxy went
  // at 1280 on the docs site only, in its own font: this page did not reproduce it, so its test keeps the rule but never failed before.
  for (const [w, h, touch, only, spacings] of [[360, 801, true, "track,mesh,cluster-3d", [0, 0.02, 0.04, 0.06]], [1280, 800, false, "kube-proxy", Array.from({ length: 12 }, (_, k) => (k + 1) / 200)]] as const)
    test(`${w} wide: ${only.replaceAll(",", ", ")} stay at every width of their words`, async () => {
      const p = page!, bad: string[] = []; let below = 0, inside = 0;
      await p.viewport(w, h, touch);
      for (const ls of spacings) {
        await p.goto(`http://127.0.0.1:${server!.port}/index.html?only=${only}&ls=${ls}`); await p.eval(HYDRATED); await p.sleep(300);
        const r = await p.eval<{ gone: string[]; errs: number; below: number; inside: number }>(`(() => { const n = (b) => document.querySelectorAll(b).length;
          return { gone: [...document.querySelectorAll("[data-document]")].filter((d) => !d.querySelector(".dh-doc")).map((d) => d.dataset.name), errs: __errs.length, below: n('[data-band="below"]'), inside: n('[data-band]:not([data-band="below"])') }; })()`);
        if (r.gone.length || r.errs) bad.push(`${ls}em: ${r.gone.join(" ")} (${r.errs} errors)`);
        below += r.below; inside += r.inside;
      }
      expect(bad).toEqual([]);
      // pass 21k: where a caption sits no longer depends on its width (a pure function of its length, ui/band.ts): the spacings cannot cross a line any more,
      // so what is checked is that the document survives every spacing and that the part has its (one) place
      expect(below + inside).toBeGreaterThan(0);
    }, 180000);
});

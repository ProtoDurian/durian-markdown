// Pass 21k, Kirin after testing 0.12.0: "it always jumps when we first see it". A part wakes (hydrates) where the reader stops
// scrolling, in view; whatever its server HTML drew that the woken part draws differently moves in front of the reader. The server
// HTML must already be the final layout for the width it is shown at. Checked here on every document of the Format page, at a phone,
// a small tablet, an open fold, a laptop and a desktop: each part's height in the server HTML (DOMContentLoaded) against its height once woken, fonts loaded.
// A part also must not be CLIPPED: a box that holds its height from the first paint (hold bands) hides what is taller than it, so after waking no held box
// may have more content than room (scrollHeight over clientHeight): "moved" and "clipped" are both listed, per kind.
// DH_JUMP_ONLY=<regex on the document name> narrows the documents while working on one kind. DH_NO_WEBGL=1 starts the browser with WebGL off
// (scripts/cdp.ts): a scene that opens in 3D then draws flat, in the box the server held.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { which } from "bun";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch, type Page } from "../scripts/cdp";
import { documentsPage } from "./helpers/documents-page";

// the Format page's documents, every part's samples (funnel, calendar, trace, compare, maps ...) and the chart fixtures
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0", DIRS = ["format", "parts", "charts13", ...(process.env.DH_JUMP_STAGE ? ["stage"] : [])].map((d) => resolve(import.meta.dir, "../fixtures", d)); // (DH_JUMP_STAGE=1: also every stage fixture, the long run)
const ONLY = process.env.DH_JUMP_ONLY ? new RegExp(process.env.DH_JUMP_ONLY) : null;
let page: Page | undefined, site: Awaited<ReturnType<typeof documentsPage>> | undefined;
beforeAll(async () => {
  if (!enabled) return;
  const list = DIRS.flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".dh.md")).sort().map((f) => ({ name: `${dir.split("/").pop()}/${f.replace(".dh.md", "")}`, md: readFileSync(join(dir, f), "utf8") }))).filter((d) => !ONLY || ONLY.test(d.name));
  site = await documentsPage(list, { media: true }); page = await launch(); // (media: the samples' peaks, animation and caption files are served, as the docs site serves them: a part that meets a 404 draws an error line a working page never has)
  // (__dev, pass 21k: the most a part's height was off its first paint at any frame while it woke, not only at the end: a height a part has only
  // for a moment moves the page too; counted once the page fonts are in, a font that comes late is font-late-browser.test.ts)
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("DOMContentLoaded", () => { const figs = [...document.querySelectorAll("figure.part")]; window.__h0 = figs.map((f) => f.getBoundingClientRect().height); window.__dev = figs.map(() => 0); const ro = new ResizeObserver((es) => { if (document.fonts.status !== "loaded") return; for (const e of es) { const k = figs.indexOf(e.target); window.__dev[k] = Math.max(window.__dev[k], Math.abs(e.target.getBoundingClientRect().height - window.__h0[k])); } }); figs.forEach((f) => ro.observe(f)); });` });
}, 180000);
afterAll(async () => { await page?.close(); site?.close(); });

/** Kinds whose first paint is not final yet. Their moved or clipped parts are listed and not failed, but this list must be EMPTY at the end of the pass: a kind is taken off it
 *  in the commit that makes it 0, and the test fails while any name is left. */
const PENDING: string[] = [];
type Moved = { doc: string; part: number; kind: string; html: number; dev: number; woken: number; clip: number };
test.skipIf(!enabled)("every part's server HTML has its final height: nothing moves when it wakes (360, 390, 412, 480, 656, 900, 1024, 1280)", async () => {
  const p = page!, moved: Record<string, Moved[]> = {}, clipped: Record<string, Moved[]> = {}; let parts = 0; const kinds: Record<string, { parts: number; moved: number; clipped: number }> = {};
  const WIDTHS = [[360, 800, true], [390, 844, true], [412, 915, true], [480, 800, true], [656, 728, true], [900, 800, false], [1024, 768, false], [1280, 800, false]] as const;
  for (const [w, h, mobile] of WIDTHS.filter(([w]) => !process.env.DH_JUMP_W || process.env.DH_JUMP_W.split(",").includes(String(w)))) { // (DH_JUMP_W=360,480 narrows the widths while working)
    await p.viewport(w, h, mobile); await p.goto(site!.url);
    await p.eval(`new Promise((res, rej) => { const s = Date.now(), t = () => (dispatchEvent(new Event("dh-wake-all")), document.readyState === "complete" && !document.querySelector(".dh-turn[data-wait]")) ? res(true) : Date.now() - s > 120000 ? rej(new Error("not awake")) : setTimeout(t, 300); t(); })`);
    await p.eval("document.fonts.ready.then(() => true)"); await p.sleep(3000);
    const r = await p.eval<Moved[]>(`[...document.querySelectorAll("figure.part")].map((f, i) => ({ doc: f.closest("[data-name]")?.getAttribute("data-name") ?? "?", part: i, kind: f.getAttribute("data-dh-part") || f.className, html: Math.round(window.__h0[i] * 10) / 10, dev: Math.round(window.__dev[i] * 10) / 10, woken: Math.round(f.getBoundingClientRect().height * 10) / 10, clip: Math.round(Math.max(0, ...[f, ...f.querySelectorAll("[data-dh-held], .dh-hold, .dh-hold-min, .dh-var, .stg-box-wrap")].filter((e) => { const o = getComputedStyle(e).overflowY; return o !== "auto" && o !== "scroll" && e.clientHeight > 0; }).map((e) => e.scrollHeight - e.clientHeight)) * 10) / 10 }))`);
    parts += r.length;
    for (const x of r) { const k = (kinds[x.kind] ??= { parts: 0, moved: 0, clipped: 0 }); k.parts++; if ((Math.abs(x.woken - x.html) > 1 || x.dev > 1)) k.moved++; if (x.clip > 1.5) k.clipped++; }
    const m = r.filter((x) => (Math.abs(x.woken - x.html) > 1 || x.dev > 1) && !PENDING.includes(x.kind)), c = r.filter((x) => x.clip > 1.5 && !PENDING.includes(x.kind));
    if (m.length) moved[w] = m; if (c.length) clipped[w] = c;
  }
  const n = Object.values(moved).reduce((a, m) => a + m.length, 0), nc = Object.values(clipped).reduce((a, m) => a + m.length, 0);
  console.log(`${parts} parts over the widths, ${n} moved when they woke, ${nc} clipped`);
  console.log(Object.entries(kinds).sort().map(([k, v]) => `  ${k}: ${v.parts} parts, ${v.moved} moved, ${v.clipped} clipped${PENDING.includes(k) ? " (pending)" : ""}`).join("\n"));
  const list = (o: Record<string, Moved[]>) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([w, m]) => [w, m.slice(0, 6)])));
  expect(parts).toBeGreaterThan(ONLY ? 0 : 500);
  expect(moved, "moved when they woke: " + list(moved)).toEqual({});
  expect(clipped, "clipped by a held box: " + list(clipped)).toEqual({});
  expect(PENDING, "kinds whose first paint is not final yet (the list must be empty at the end of the pass)").toEqual([]);
}, 600000);

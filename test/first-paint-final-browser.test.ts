// Pass 21k, Kirin after testing 0.12.0: "it always jumps when we first see it". A part wakes (hydrates) where the reader stops
// scrolling, in view; whatever its server HTML drew that the woken part draws differently moves in front of the reader. The server
// HTML must already be the final layout for the width it is shown at. Checked here on every document of the Format page, at a phone,
// a small tablet, an open fold, a laptop and a desktop: each part's height in the server HTML (DOMContentLoaded) against its height once woken, fonts loaded.
// DH_JUMP_ONLY=<regex on the document name> narrows the documents while working on one kind.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { which } from "bun";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch, type Page } from "../scripts/cdp";
import { documentsPage } from "./helpers/documents-page";

// the Format page's documents, every part's samples (funnel, calendar, trace, compare, maps ...) and the chart fixtures
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0", DIRS = ["format", "parts", "charts13"].map((d) => resolve(import.meta.dir, "../fixtures", d));
const ONLY = process.env.DH_JUMP_ONLY ? new RegExp(process.env.DH_JUMP_ONLY) : null;
let page: Page | undefined, site: Awaited<ReturnType<typeof documentsPage>> | undefined;
beforeAll(async () => {
  if (!enabled) return;
  const list = DIRS.flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".dh.md")).sort().map((f) => ({ name: `${dir.split("/").pop()}/${f.replace(".dh.md", "")}`, md: readFileSync(join(dir, f), "utf8") }))).filter((d) => !ONLY || ONLY.test(d.name));
  site = await documentsPage(list, { media: true }); page = await launch(); // (media: the samples' peaks, animation and caption files are served, as the docs site serves them: a part that meets a 404 draws an error line a working page never has)
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("DOMContentLoaded", () => { window.__h0 = [...document.querySelectorAll("figure.part")].map((f) => f.getBoundingClientRect().height); });` });
}, 180000);
afterAll(async () => { await page?.close(); site?.close(); });

type Moved = { doc: string; part: number; kind: string; html: number; woken: number };
// PENDING (pass 21k, stage 1 is landing kind by kind): kinds whose fix is not merged yet. A moved or clipped part of a pending kind is
// printed, not failed. THIS LIST MUST BE EMPTY before the final head of the pass (jaeda's rule).
// charts lane: chart, chart-kinds, map, trace, sankey, interactive, calendar, alignment, wardley, log, flame, compare; diagrams: state, class, er (format 90-92 move 10 to 90 px at 360 and 480)
const PENDING_KINDS = new Set(["chart", "chart-kinds", "map", "trace", "sankey", "interactive", "calendar", "alignment", "wardley", "log", "flame", "compare", "state", "class", "er"]);
const pending = (_doc: string, kind: string) => PENDING_KINDS.has(kind);
test.skipIf(!enabled)("every part's server HTML has its final height: nothing moves when it wakes (360, 480, 656, 900, 1280)", async () => {
  const p = page!, moved: Record<string, Moved[]> = {}, clipped: Record<string, string[]> = {}; let parts = 0;
  for (const [w, h, mobile] of [[360, 800, true], [480, 800, true], [656, 728, true], [900, 800, false], [1280, 800, false]] as const) {
    await p.viewport(w, h, mobile); await p.goto(site!.url);
    await p.eval(`new Promise((res, rej) => { const s = Date.now(), t = () => (dispatchEvent(new Event("dh-wake-all")), document.readyState === "complete" && !document.querySelector(".dh-turn[data-wait]")) ? res(true) : Date.now() - s > 120000 ? rej(new Error("not awake")) : setTimeout(t, 300); t(); })`);
    await p.eval("document.fonts.ready.then(() => true)"); await p.sleep(3000);
    const r = await p.eval<Moved[]>(`[...document.querySelectorAll("figure.part")].map((f, i) => ({ doc: f.closest("[data-name]")?.getAttribute("data-name") ?? "?", part: i, kind: f.getAttribute("data-dh-part") || f.className, html: Math.round(window.__h0[i] * 10) / 10, woken: Math.round(f.getBoundingClientRect().height * 10) / 10 }))`);
    // pass 21k: a held box that is shorter than what is in it hides the rest (a part class with its own height beat .dh-hold at the same
    // specificity, and the heights still agreed): after waking, no held box has more inside it than it is tall (unless it is meant to scroll)
    const clip = await p.eval<string[]>(`[...document.querySelectorAll("figure.part .dh-hold, figure.part .dh-hold-min, figure.part .dh-var, figure.part .stg-box-wrap, figure.part")].filter((e) => { const o = getComputedStyle(e).overflowY; return o !== "auto" && o !== "scroll" && e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0; }).map((e) => (e.closest("[data-name]")?.getAttribute("data-name") ?? "?") + " " + (e.closest("figure.part")?.getAttribute("data-dh-part") ?? "") + " <" + e.tagName.toLowerCase() + "." + [...e.classList].slice(0, 3).join(".") + "> " + e.scrollHeight + ">" + e.clientHeight)`);
    const clipHard = clip.filter((c) => { const [doc, kind] = c.split(" "); return !pending(doc, kind); });
    if (clip.length > clipHard.length) console.log(`${w}: pending kinds clipped: ${clip.length - clipHard.length}`);
    if (clipHard.length) clipped[w] = clipHard;
    parts += r.length; const all = r.filter((x) => Math.abs(x.woken - x.html) > 1), m = all.filter((x) => !pending(x.doc, x.kind));
    if (all.length > m.length) console.log(`${w}: pending kinds moved: ${all.length - m.length} (${[...new Set(all.filter((x) => pending(x.doc, x.kind)).map((x) => x.kind))].join(", ")})`);
    if (m.length) moved[w] = m;
  }
  const n = Object.values(moved).reduce((a, m) => a + m.length, 0);
  console.log(`${parts} parts over five widths, ${n} moved when they woke`);
  expect(parts).toBeGreaterThan(ONLY ? 0 : 500);
  expect(clipped, "held boxes with more inside than their height (hidden or spilling)").toEqual({});
  expect(moved, JSON.stringify(Object.fromEntries(Object.entries(moved).map(([w, m]) => [w, m.slice(0, 6)])))).toEqual({});
}, 600000);

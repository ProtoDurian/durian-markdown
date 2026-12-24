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
  site = await documentsPage(list); page = await launch();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("DOMContentLoaded", () => { window.__h0 = [...document.querySelectorAll("figure.part")].map((f) => f.getBoundingClientRect().height); });` });
}, 180000);
afterAll(async () => { await page?.close(); site?.close(); });

type Moved = { doc: string; part: number; kind: string; html: number; woken: number };
test.skipIf(!enabled)("every part's server HTML has its final height: nothing moves when it wakes (360, 480, 656, 900, 1280)", async () => {
  const p = page!, moved: Record<string, Moved[]> = {}; let parts = 0;
  for (const [w, h, mobile] of [[360, 800, true], [480, 800, true], [656, 728, true], [900, 800, false], [1280, 800, false]] as const) {
    await p.viewport(w, h, mobile); await p.goto(site!.url);
    await p.eval(`new Promise((res, rej) => { const s = Date.now(), t = () => (dispatchEvent(new Event("dh-wake-all")), document.readyState === "complete" && !document.querySelector(".dh-turn[data-wait]")) ? res(true) : Date.now() - s > 120000 ? rej(new Error("not awake")) : setTimeout(t, 300); t(); })`);
    await p.eval("document.fonts.ready.then(() => true)"); await p.sleep(3000);
    const r = await p.eval<Moved[]>(`[...document.querySelectorAll("figure.part")].map((f, i) => ({ doc: f.closest("[data-name]")?.getAttribute("data-name") ?? "?", part: i, kind: f.getAttribute("data-dh-part") || f.className, html: Math.round(window.__h0[i] * 10) / 10, woken: Math.round(f.getBoundingClientRect().height * 10) / 10 }))`);
    parts += r.length; const m = r.filter((x) => Math.abs(x.woken - x.html) > 1); if (m.length) moved[w] = m;
  }
  const n = Object.values(moved).reduce((a, m) => a + m.length, 0);
  console.log(`${parts} parts over five widths, ${n} moved when they woke`);
  expect(parts).toBeGreaterThan(ONLY ? 0 : 500);
  expect(moved, JSON.stringify(Object.fromEntries(Object.entries(moved).map(([w, m]) => [w, m.slice(0, 6)])))).toEqual({});
}, 600000);

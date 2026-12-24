// Pass 21k: a reader's FIRST visit. The page fonts (Poppins, IBM Plex Mono, "DMD Data") are self-hosted, so they arrive after the first paint; with swap
// text drawn in the fallback face re-wraps when they swap in, and everything below it moves. The cure is at the source: each local fallback face (Arial, Roboto,
// DejaVu Sans; Menlo, Consolas ...) carries the web font's advance widths and line metrics (src/ui/theme.css, "METRIC-MATCHED FALLBACKS"), so the swap changes nothing
// you can see. Checked here with the font files held back (documentsPage fontDelay): each part's height and its top inside its document, in the first paint
// (DOMContentLoaded, no web font in yet) against the settled page (fonts in, every part awake).
// DH_FONT_ONLY=<regex on the document name> narrows the documents; DH_FONT_W=390 narrows the widths.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { which } from "bun";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch, type Page } from "../scripts/cdp";
import { documentsPage } from "./helpers/documents-page";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0", DIRS = ["format", "parts"].map((d) => resolve(import.meta.dir, "../fixtures", d));
const ONLY = process.env.DH_FONT_ONLY ? new RegExp(process.env.DH_FONT_ONLY) : null;
/** a part may differ this much (px) from its first paint, in height or in its place in the document: rounding of a line's box, not a re-wrapped paragraph */
const TOL = 1, MAX_DOCS = 0, MAX_PX = 1; // (a part moved by less than TOL px is rounding; MAX_DOCS and MAX_PX: see the end of the test)
// DH_FONT_FAKE=arial | roboto: the machine this runs on may lack the local face (this Linux box: local("Arial") and local("Liberation Sans") find nothing in Chrome, there is no Roboto), so the face of that system is given as a file and every
// other fallback face is left to fail, as it does on that system: arial = Liberation Sans (Arial's metric twin: Windows, macOS, iOS), roboto = the Roboto files of DH_FONT_ROBOTO_DIR (the unpacked @fontsource/roboto package/files: Android).
// Without it the page gets whatever local() finds here (DejaVu Sans on this box: the "Linux without Arial or Liberation" path).
const LIB = "/usr/share/fonts/truetype/liberation", RB = process.env.DH_FONT_ROBOTO_DIR ?? "";
const FAKE: Record<string, string> = process.env.DH_FONT_FAKE === "arial" ? { "Arial": `${LIB}/LiberationSans-Regular.ttf`, "Arial Bold": `${LIB}/LiberationSans-Bold.ttf` } : process.env.DH_FONT_FAKE === "roboto" ? { "Roboto Light": `${RB}/roboto-latin-300-normal.woff2`, "Roboto": `${RB}/roboto-latin-400-normal.woff2`, "Roboto Medium": `${RB}/roboto-latin-500-normal.woff2`, "Roboto Bold": `${RB}/roboto-latin-700-normal.woff2` } : {};
let page: Page | undefined, site: Awaited<ReturnType<typeof documentsPage>> | undefined;
beforeAll(async () => {
  if (!enabled) return;
  const list = DIRS.flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".dh.md")).sort().map((f) => ({ name: `${dir.split("/").pop()}/${f.replace(".dh.md", "")}`, md: readFileSync(join(dir, f), "utf8") }))).filter((d) => !ONLY || ONLY.test(d.name));
  site = await documentsPage(list, { media: true, fontDelay: "hold", localFiles: FAKE }); page = await launch();
  // the first paint: at DOMContentLoaded no page font is in yet (checked below); each part's height, and its top below its document's top
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("DOMContentLoaded", () => { const at = () => [...document.querySelectorAll("figure.part")].map((f) => { const r = f.getBoundingClientRect(), t = f.closest(".frame").getBoundingClientRect().top; return [r.height, r.top - t]; }); window.__f0 = at(); window.__fLoaded0 = [...document.fonts].filter((f) => f.status === "loaded" && !/Fallback/.test(f.family)).length; window.__fAt = at; window.__fFb = [...document.fonts].filter((f) => f.status === "loaded" && /Fallback/.test(f.family)).map((f) => f.family.replace(/ \d+$/, "")); });` });
}, 180000);
afterAll(async () => { await page?.close(); site?.close(); });

type Row = { doc: string; part: number; kind: string; dh: number; dtop: number };
test.skipIf(!enabled)("fonts held back: nothing moves when the page fonts swap in (390, 1280)", async () => {
  const p = page!, moved: Record<string, Row[]> = {}, worst: Record<string, number> = {}, docsOf: Record<string, number[]> = {}; let parts = 0;
  for (const [w, h, mobile] of [[390, 844, true], [1280, 800, false]] as const) {
    if (process.env.DH_FONT_W && !process.env.DH_FONT_W.split(",").includes(String(w))) continue;
    // the visit: no font file answers until the first paint is measured (DOMContentLoaded), then they all do; the browser cache is off, so every visit is a first visit
    await p.send("Network.setCacheDisabled", { cacheDisabled: true }); await p.viewport(w, h, mobile); site!.holdFonts(); await p.send("Page.navigate", { url: site!.url });
    for (let i = 0, ok = false; !ok; i++) { if (i > 1200) throw new Error("no first paint"); ok = await p.eval<boolean>("!!window.__f0").catch(() => false); if (!ok) await p.sleep(50); } // (the page is still loading: an eval may meet a document that is going away)
    expect(await p.eval<number>("window.__fLoaded0"), "the first paint must be before any page font is in (the test is vacuous otherwise)").toBe(0);
    const fb = [...new Set(await p.eval<string[]>("window.__fFb"))], want = process.env.DH_FONT_FAKE === "arial" ? "Poppins Fallback Arial" : process.env.DH_FONT_FAKE === "roboto" ? "Poppins Fallback Roboto" : null;
    console.log(`${w} px: fallback faces in at the first paint: ${fb.join(", ") || "none"}`); if (want) expect(fb, "the faked local face must be in at the first paint").toContain(want);
    site!.releaseFonts();
    // every part awake, then the fonts: the Poppins files of the weights the page uses, the Plex Mono and the data face are all in
    await until(p, `(dispatchEvent(new Event("dh-wake-all")), document.readyState === "complete" && !document.querySelector(".dh-turn[data-wait]"))`, 240000, "not awake");
    await until(p, `[...document.fonts].some((f) => f.family.includes("Poppins") && !f.family.includes("Fallback") && f.status === "loaded") && [...document.fonts].every((f) => f.status !== "loading")`, 120000, "fonts not in");
    await p.eval("document.fonts.ready.then(() => true)"); await p.sleep(3000);
    const r = await p.eval<Row[]>(`(() => { const now = window.__fAt(), parts = [...document.querySelectorAll("figure.part")]; return parts.map((f, i) => ({ doc: f.closest("[data-name]")?.getAttribute("data-name") ?? "?", part: i, kind: f.getAttribute("data-dh-part") || f.className, dh: Math.round((now[i][0] - window.__f0[i][0]) * 10) / 10, dtop: Math.round((now[i][1] - window.__f0[i][1]) * 10) / 10 })); })()`);
    parts += r.length; if (process.env.DH_FONT_OUT) await Bun.write(`${process.env.DH_FONT_OUT}-${w}.json`, JSON.stringify(r));
    const m = r.filter((x) => Math.abs(x.dh) > TOL || Math.abs(x.dtop) > TOL);
    worst[w] = Math.max(0, ...r.map((x) => Math.max(Math.abs(x.dh), Math.abs(x.dtop))));
    const docs = new Set(r.map((x) => x.doc)), movedDocs = new Set(m.map((x) => x.doc)); docsOf[w] = [docs.size, movedDocs.size];
    console.log(`${w} px: ${r.length} parts, ${m.length} moved by more than ${TOL} px in ${movedDocs.size} of ${docs.size} documents, the most ${worst[w]} px`);
    if (m.length) moved[w] = m;
  }
  expect(parts).toBeGreaterThan(ONLY ? 0 : 150 * (process.env.DH_FONT_W ? process.env.DH_FONT_W.split(",").length : 2));
  // A fallback face has the web font's widths on average, not glyph by glyph: a paragraph or heading within about 1 % of its line end can still wrap the other way, and the page moves one line (24 px)
  // (since the owner chose font-display: optional (example/site.css, the docs site) a font that is not there at once is not swapped in at all: NOTHING may move;
  // the counting by documents below stays for a host that writes swap, where about 1 in 10 moved one line)
  // from there down. So the limit counts DOCUMENTS (one flip moves every part below it): at most 15 % of them move at all, none by more than two lines; the old code moves most of them, by up to 570 px.
  const list = JSON.stringify(Object.fromEntries(Object.entries(moved).map(([w, m]) => [w, m.slice(0, 8)])));
  for (const [w, [n, k]] of Object.entries(docsOf)) { expect(k, `${k} of ${n} documents move at ${w} px: ${list}`).toBeLessThanOrEqual(Math.floor(n * MAX_DOCS)); expect(worst[w], `a part moved ${worst[w]} px at ${w} px: ${list}`).toBeLessThanOrEqual(MAX_PX); }
}, 600000);

/** polls a condition with short evals (a long one dies at the protocol's own 120 s on a slow box while the page is still waking) */
async function until(p: Page, cond: string, ms: number, what: string) {
  for (const s = Date.now(); !(await p.eval<boolean>(`!!(${cond})`).catch(() => false)); await p.sleep(500)) if (Date.now() - s > ms) throw new Error(what + ": " + (await p.eval<string>(`document.readyState + " waiting=" + document.querySelectorAll(".dh-turn[data-wait]").length + " fonts=" + [...document.fonts].map((f) => f.family + f.weight + f.status).join(",")`).catch((e) => String(e))));
}

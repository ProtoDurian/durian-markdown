// Pass 21j: on a page of many documents only the parts near the reader wake up (react/turn.tsx AHEAD); the others stay the server's HTML.
// Before, every part of the page woke up at load: 2 minutes of a slow phone's work on the Format page. In a real browser, at 360 and 656
// (touch) and 1280 (mouse), on every sample of the format:
//   1. at load the parts near the window wake up and the far ones do not;
//   2. a reader who scrolls finds every part on the screen awake, and the page does not jump under them, on the way down or up;
//   3. a tap on a part that sleeps wakes it and is not lost, even in the same instant as the jump to it (a link, then a quick finger);
//   4. a part far away still prints whole, answers a "Show span" from a log, and wakes when the page asks for all of them.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch, type Page } from "../scripts/cdp";
import { documentsPage } from "./helpers/documents-page";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0", FORMAT = resolve(import.meta.dir, "../fixtures/format");
let page: Page | undefined, site: Awaited<ReturnType<typeof documentsPage>> | undefined;
beforeAll(async () => {
  if (!enabled) return;
  // every sample of the format, and the one document that holds every part (its log and trace speak to each other)
  const all = { name: "every-part", md: readFileSync(resolve(FORMAT, "../parts/samples.dh.md"), "utf8") };
  site = await documentsPage([...readdirSync(FORMAT).filter((f) => f.endsWith(".dh.md")).sort().map((f) => ({ name: f.replace(".dh.md", ""), md: readFileSync(join(FORMAT, f), "utf8") })), all]);
  page = await launch();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.search === "?noanchor") { const s = CSS.supports.bind(CSS); CSS.supports = (...a) => a[0] === "overflow-anchor" ? false : s(...a); addEventListener("DOMContentLoaded", () => { document.documentElement.style.overflowAnchor = "none"; document.body.style.overflowAnchor = "none"; }); }
    window.__shift = []; window.__errs = []; addEventListener("error", (e) => __errs.push(String(e.message)));
    new PerformanceObserver((l) => { for (const e of l.getEntries()) __shift.push([e.value, e.sources.map((s) => (s.node?.className?.baseVal ?? s.node?.className ?? s.node?.nodeName) + " " + Math.round(s.previousRect.y) + ">" + Math.round(s.currentRect.y)).slice(0, 3).join("; "), Math.round(scrollY)]); }).observe({ type: "layout-shift", buffered: true });` });
}, 180000);
afterAll(async () => { await page?.close(); site?.close(); });

/** wait until no part woke up for a while */
const QUIET = `new Promise((res) => { let last = -1, at = Date.now(); const s = Date.now(), t = () => { const n = document.querySelectorAll(".dh-turn[data-wait]").length; if (n !== last) { last = n; at = Date.now(); } document.readyState === "complete" && Date.now() - at > 900 || Date.now() - s > 40000 ? res(n) : setTimeout(t, 60); }; t(); })`;
const PARTS = `[...document.querySelectorAll(".dh-turn")].filter((m) => m.getClientRects().length).map((m) => { const t = m.getBoundingClientRect().top, b = Math.max(t, m.nextElementSibling?.getBoundingClientRect().bottom ?? t); return { waits: m.hasAttribute("data-wait"), t, b, what: m.closest("[data-name]")?.dataset.name + " " + m.parentElement?.dataset.dhPart }; })`;

describe.skipIf(!enabled)("parts wake up near the reader", () => {
  for (const [w, h, touch] of [[360, 801, true], [656, 728, true], [1280, 800, false]] as const) test(`${w} wide: near parts wake, far ones do not; scrolling never meets a sleeping part, and nothing jumps`, async () => {
    const p = page!; await p.viewport(w, h, touch); await p.goto(site!.url); await p.eval(QUIET);
    const at = await p.eval<{ all: number; awake: number; farAwake: string[]; nearAsleep: string[] }>(`(() => { const P = ${PARTS}; return { all: P.length, awake: P.filter((x) => !x.waits).length, farAwake: P.filter((x) => !x.waits && x.t > innerHeight * 4).map((x) => x.what), nearAsleep: P.filter((x) => x.waits && x.b > 0 && x.t < innerHeight * 1.5).map((x) => x.what) }; })()`);
    expect(at.all).toBeGreaterThan(80); expect(at.awake).toBeGreaterThan(0); expect(at.awake).toBeLessThan(at.all / 4);
    expect(at.farAwake).toEqual([]); expect(at.nearAsleep).toEqual([]);
    // down the page in steps, then from the far end back up
    const walk = async (down: boolean, steps: number) => {
      const asleep: string[] = [];
      for (let k = 0; k < steps; k++) {
        await p.eval(`scrollBy({ top: ${down ? "" : "-"}innerHeight * 0.8, behavior: "instant" })`); await p.eval(QUIET);
        asleep.push(...await p.eval<string[]>(`${PARTS}.filter((x) => x.waits && x.b > 0 && x.t < innerHeight).map((x) => x.what)`));
      }
      return asleep;
    };
    await p.eval("__shift.length = 0"); expect(await walk(true, 10)).toEqual([]);
    const down = await p.eval<[number, string, number][]>("__shift.filter((x) => x[0] > 0.01)");
    await p.eval(`scrollTo({ top: document.documentElement.scrollHeight * 0.6, behavior: "instant" })`); await p.eval(QUIET); await p.eval("__shift.length = 0");
    expect(await walk(false, 10)).toEqual([]);
    const up = await p.eval<[number, string, number][]>("__shift.filter((x) => x[0] > 0.01)");
    expect({ down, up }, JSON.stringify({ down, up })).toEqual({ down: [], up: [] });
    expect(await p.eval<string[]>("__errs")).toEqual([]);
  }, 240000);

  // Safari has no scroll anchoring: here Chrome's is taken away, and a reader who scrolls up past parts that wake up must keep their place
  test("656 wide, a browser without scroll anchoring: a part that wakes up above the window does not move the page", async () => {
    const p = page!; await p.viewport(656, 728, true); await p.goto(site!.url + "?noanchor"); await p.eval(QUIET);
    expect(await p.eval<boolean>(`CSS.supports("overflow-anchor", "auto")`)).toBe(false);
    await p.eval(`scrollTo({ top: document.documentElement.scrollHeight * 0.6, behavior: "instant" })`);
    // (the page's own corrections are counted, so this cannot pass because nothing changed its height)
    await p.eval(`(() => { window.__held = []; const by = window.scrollBy.bind(window); window.scrollBy = (o) => { __held.push(Math.round(o.top)); by(o); }; })()`);
    const moved: string[] = []; let woke = 0;
    for (let k = 0; k < 24; k++) {
      // the first part marker in the window: where it is right after the scroll, before any part can wake, and once everything near has woken up
      const a = await p.eval<{ y: number; waits: number } | null>(`(() => { scrollTo({ top: scrollY - innerHeight * 0.8, behavior: "instant" }); const m = [...document.querySelectorAll(".dh-turn")].find((x) => x.getClientRects().length && x.getBoundingClientRect().top > 0); window.__mark = m; return m && { y: m.getBoundingClientRect().top, waits: document.querySelectorAll(".dh-turn[data-wait]").length }; })()`);
      await p.eval(QUIET); if (!a) continue;
      const b = await p.eval<{ y: number; waits: number }>(`({ y: __mark.getBoundingClientRect().top, waits: document.querySelectorAll(".dh-turn[data-wait]").length })`); woke += a.waits - b.waits;
      if (Math.abs(b.y - a.y) > 2) moved.push(`step ${k}: ${Math.round(b.y - a.y)} px, ${a.waits - b.waits} woke`);
    }
    const held = await p.eval<number[]>("__held"); console.log(`no scroll anchoring: ${woke} parts woke, corrections in px:`, JSON.stringify(held));
    expect(moved).toEqual([]); expect(woke).toBeGreaterThan(5);
    // pass 21k: parts now wake at their final height, so the page has little or nothing left to correct (it was: held.length > 0, a correction for every part that grew or shrank)
  }, 240000);

  // The browser skips the content of a sleeping part far away (content-visibility), at the height it has: nothing may move, and it must be whole again before it is seen
  for (const [w, h, touch] of [[360, 801, true], [1280, 800, false]] as const) test(`${w} wide: far parts are skipped at their exact height; a new width measures them again; a link into one lands on it`, async () => {
    const p = page!; await p.viewport(w, h, touch); await p.goto(site!.url); await p.eval(QUIET); await p.sleep(1500);
    const SKIPPED = `[...document.querySelectorAll(".dh-turn[data-wait]")].map((m) => m.nextElementSibling).filter((e) => e?.style.contentVisibility === "auto")`;
    // every top edge of every part, with the skipping and without it
    const compare = () => p.eval<{ skipped: number; asleep: number; seen: number; moved: string[] }>(`(() => { const s = ${SKIPPED}, tops = () => [...document.querySelectorAll("figure.part")].map((f) => Math.round((f.getBoundingClientRect().top + scrollY) * 10) / 10), a = tops();
      const seen = s.filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).length;
      s.forEach((e) => { e.style.contentVisibility = "visible"; }); const b = tops(); s.forEach((e) => { e.style.contentVisibility = "auto"; });
      return { skipped: s.length, asleep: document.querySelectorAll(".dh-turn[data-wait]").length, seen, moved: a.map((y, i) => Math.abs(y - b[i]) > 0.5 ? i + ": " + y + " > " + b[i] : "").filter(Boolean).slice(0, 5) }; })()`);
    const at = await compare(); console.log(`${w}: ${at.skipped} of ${at.asleep} sleeping parts skipped`);
    expect(at.skipped).toBeGreaterThan(40); expect(at.moved).toEqual([]); expect(at.seen).toBe(0);
    await p.viewport(w === 360 ? 656 : 1000, h, touch); await p.sleep(2500); const wide = await compare(); expect(wide.skipped).toBeGreaterThan(40); expect(wide.moved).toEqual([]);
    // a link to something inside a skipped part
    const link = await p.eval<number>(`(() => { const s = ${SKIPPED}, e = s.slice(s.length >> 1).map((x) => x.querySelector("svg, table, button, p")).find((x) => x); e.id = "far-link"; location.hash = "#far-link"; return new Promise((r) => setTimeout(() => { const b = document.getElementById("far-link")?.getBoundingClientRect(); r(b ? b.top : -9999); }, 100)); })()`);
    expect(link).toBeGreaterThan(-60); expect(link).toBeLessThan(h); await p.eval(QUIET);
    expect((await compare()).seen).toBe(0); expect(await p.eval<string[]>("__errs")).toEqual([]);
  }, 120000);

  test("a fast scroll wakes nothing on its way; where it stops, the parts wake", async () => {
    const p = page!; await p.viewport(360, 801, true); await p.goto(site!.url); await p.eval(QUIET);
    const waits = () => p.eval<number>(`document.querySelectorAll(".dh-turn[data-wait]").length`), before = await waits();
    // three windows a second, a step for every frame's time
    const during = await p.eval<number>(`new Promise((r) => { let t = performance.now(); const t0 = t, go = (n) => { scrollBy({ top: innerHeight * 3 * (n - t) / 1000, behavior: "instant" }); t = n; if (Math.random() < 0.05) while (performance.now() - n < 400); /* a busy page: long tasks in the middle of the scroll */ n - t0 < 5000 ? requestAnimationFrame(go) : r(document.querySelectorAll(".dh-turn[data-wait]").length); }; requestAnimationFrame(go); })`);
    const far = await p.eval<number>("scrollY / innerHeight"); await p.eval(QUIET); const after = await waits();
    console.log(`fast scroll over ${Math.round(far)} windows: ${before - during} parts woke on the way, ${during - after} where it stopped`);
    expect(far).toBeGreaterThan(8); expect(before - during).toBeLessThanOrEqual(3); expect(during - after).toBeGreaterThan(0);
    expect(await p.eval<string[]>(`${PARTS}.filter((x) => x.waits && x.b > 0 && x.t < innerHeight).map((x) => x.what)`)).toEqual([]);
  }, 60000);

  // Everything here is one task of the browser: no timer, frame or observer can wake a part between the jump and the tap. The same taps on
  // the same page with every part awake say what each tap should do.
  for (const [how, query] of [["one order for the page", "?only=every-part"], ["an order for each document (hydrateDocument)", "?only=every-part&own"]] as const) test(`a tap on a sleeping part does what it does on a live one: ${how}`, async () => {
    const p = page!; await p.viewport(1280, 800);
    const TAPS = `(async () => {
      const list = [...document.querySelectorAll("figure.part")].filter((f) => f.querySelector(":scope > .dh-turn")).map((f) => {
        const b = [...f.querySelectorAll('button[aria-pressed="false"], button[aria-expanded="false"]')].find((x) => !x.disabled && x.getClientRects().length && getComputedStyle(x).visibility !== "hidden" && x.closest("figure.part") === f); return b && { f, b }; }).filter(Boolean);
      const out = []; for (const { f, b } of list) {
        const asleep = f.querySelector(":scope > .dh-turn").hasAttribute("data-wait"), was = b.getAttribute("aria-pressed") + b.getAttribute("aria-expanded"); b.scrollIntoView({ block: "center", behavior: "instant" });
        const r = b.getBoundingClientRect(), at = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, view: window };
        const ptr = { ...at, pointerId: 1, isPrimary: true, pointerType: "mouse" };
        b.dispatchEvent(new PointerEvent("pointerdown", { ...ptr, buttons: 1 })); b.dispatchEvent(new MouseEvent("mousedown", { ...at, buttons: 1, detail: 1 }));
        b.dispatchEvent(new PointerEvent("pointerup", ptr)); b.dispatchEvent(new MouseEvent("mouseup", { ...at, detail: 1 })); b.dispatchEvent(new MouseEvent("click", { ...at, detail: 1 }));
        for (let k = 0; k < 20; k++) await null; // (React draws the answer to a tap in a microtask)
        out.push({ part: f.dataset.dhPart, what: (b.getAttribute("aria-label") || b.textContent).slice(0, 30), asleep, worked: b.isConnected && b.getAttribute("aria-pressed") + b.getAttribute("aria-expanded") !== was });
      } return out; })()`;
    type Tap = { part: string; what: string; asleep: boolean; worked: boolean }; const dead = (l: Tap[]) => l.filter((t) => !t.worked).map((t) => `${t.part} "${t.what}"`);
    await p.goto(site!.url + query); await p.eval(QUIET); const asleep = await p.eval<Tap[]>(TAPS);
    await p.goto(site!.url + query); await p.eval(QUIET); await p.eval(`dispatchEvent(new Event("dh-wake-all"))`);
    for (let k = 0; k < 90 && await p.eval<number>(`document.querySelectorAll(".dh-turn[data-wait]").length`); k++) await p.sleep(1000);
    const live = await p.eval<Tap[]>(TAPS); console.log(`${how}: ${asleep.length} parts tapped, ${asleep.filter((t) => t.asleep).length} asleep, ${asleep.filter((t) => t.asleep && t.worked).length} of them answer; of ${live.length} live ones ${live.filter((t) => t.worked).length}; no answer:`, JSON.stringify({ asleep: dead(asleep), live: dead(live) }));
    expect(live.some((t) => t.asleep)).toBe(false); expect(asleep.filter((t) => t.asleep).length).toBeGreaterThan(10); expect(asleep.length).toBeLessThanOrEqual(live.length); // (pass 21k, "hold, then show": a part whose drawing waits shows no button to tap while it sleeps, so the reader taps fewer there)
    // (a page remembers some choices, so the two loads may offer another button of the same part: what counts is that no tap is lost only because the part slept)
    expect(dead(asleep).filter((t) => !dead(live).includes(t))).toEqual([]); expect(asleep.filter((t) => t.asleep && t.worked).length).toBeGreaterThan(20); expect(await p.eval<string[]>("__errs")).toEqual([]);
  }, 200000);

  test("a part far from the reader prints whole, hears a log's Show span, and wakes when the page asks for all", async () => {
    const p = page!; await p.viewport(1280, 800); await p.goto(site!.url); await p.eval(QUIET);
    const waits = await p.eval<number>(`document.querySelectorAll(".dh-turn[data-wait]").length`); expect(waits).toBeGreaterThan(40);
    const print = await p.eval<{ copies: number; after: number }>(`(() => { dispatchEvent(new Event("beforeprint")); const copies = document.querySelectorAll(".dh-print-copy").length; dispatchEvent(new Event("afterprint")); return { copies, after: document.querySelectorAll(".dh-print-copy").length }; })()`);
    expect(print).toEqual({ copies: waits, after: 0 });
    const TRACE = `[...document.querySelectorAll('figure[data-dh-part="trace"]')]`;
    expect(await p.eval<boolean>(`${TRACE}.length > 0 && ${TRACE}.every((t) => t.querySelector(".dh-turn[data-wait]"))`)).toBe(true);
    await p.eval(`document.dispatchEvent(new CustomEvent("dh-trace-focus", { detail: { trace: "", span: "none" } }))`); await p.eval(QUIET);
    expect(await p.eval<boolean>(`${TRACE}.length > 0 && ${TRACE}.every((t) => !t.querySelector(".dh-turn[data-wait]"))`)).toBe(true);
    await p.eval(`dispatchEvent(new Event("dh-wake-all"))`);
    for (let k = 0; k < 90 && await p.eval<number>(`document.querySelectorAll(".dh-turn[data-wait]").length`); k++) await p.sleep(1000);
    expect(await p.eval<number>(`document.querySelectorAll(".dh-turn[data-wait]").length`)).toBe(0);
    expect(await p.eval<string[]>("__errs")).toEqual([]);
  }, 200000);
});

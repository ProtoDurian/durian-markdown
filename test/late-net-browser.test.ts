// 0.12.0 release review: "hold, then show" hides a part's drawing until the part is live; when no script ever makes it live (the bundle
// fails, CSP blocks it, a server-only host, the diff's no-React path) the CSS safety net (parts.css dh-late) shows the server's drawing
// after 8 s. It never did in the built styles.css: the scoping put a second .dh-doc in its selector, "no motion" rules cancelled its
// animation, and one hydrated document turned the net off for every other document on the page. Built CSS, server HTML, no client script:
// every held drawing of every sample part is visible after the net, in normal motion, reduced motion, motion="off", static parts, the
// diff (with and without partStatic) and a page where only one of two documents hydrates.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { launch, type Page } from "../scripts/cdp";
import { HELD, netPages } from "./helpers/net-pages";

setDefaultTimeout(120000);
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
type Held = { parts: number; held: number; hidden: number; kinds: string[] };
let page: Page | undefined, site: Awaited<ReturnType<typeof netPages>> | undefined;
beforeAll(async () => { if (!enabled) return; site = await netPages(); page = await launch(); }, 180000);
afterAll(async () => { await page?.close(); site?.close(); });

/** opens a page; the held drawings soon after the first paint, and once the net has had its 8 s (or all are shown, up to 20 s) */
async function run(path: string, reduce = false): Promise<{ first: Held; after: Held }> {
  const p = page!;
  await p.viewport(1280, 900, false);
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" }] });
  await p.goto(site!.url + path + "?t=" + Date.now());
  const first = await p.eval<Held>(HELD);
  const t0 = Date.now(); let after = first;
  while (Date.now() - t0 < 20000) { await Bun.sleep(500); after = await p.eval<Held>(HELD); if (after.hidden === 0 && Date.now() - t0 > 1000) break; }
  return { first, after };
}

for (const [name, path, reduce] of [["normal motion", "doc", false], ["reduced motion", "doc", true], ['motion="off"', "doc-off", false], ["static parts", "static", false]] as const)
  test.skipIf(!enabled)(`no script: every held drawing shows after the 8 s net (${name})`, async () => {
    const { first, after } = await run(path, reduce);
    if (path !== "static") expect(first.hidden).toBeGreaterThan(0); // (the drawings were held at first: the test is not empty)
    expect(after.held).toBeGreaterThan(20);
    expect({ hidden: after.hidden, kinds: after.kinds }).toEqual({ hidden: 0, kinds: [] });
  });

test.skipIf(!enabled)("the diff's no-React HTML (renderDiffHtml) shows its parts' drawings after the net, in normal and reduced motion", async () => {
  for (const reduce of [false, true]) {
    const { first, after } = await run("diff", reduce);
    expect(first.hidden).toBeGreaterThan(0);
    expect({ reduce, hidden: after.hidden, kinds: after.kinds }).toEqual({ reduce, hidden: 0, kinds: [] });
  }
});

test.skipIf(!enabled)("the diff's no-React hydrate() shows every held drawing at once (its parts never go live), in normal and reduced motion", async () => {
  for (const reduce of [false, true]) {
    const { first } = await run("diff-hyd", reduce);
    expect(await page!.eval<boolean>("!!window.hydrated")).toBe(true);
    expect(first.held).toBeGreaterThan(20);
    expect({ reduce, hidden: first.hidden, kinds: first.kinds }).toEqual({ reduce, hidden: 0, kinds: [] });
  }
});

test.skipIf(!enabled)("renderDiffHtml with partStatic: the parts are static, never hidden", async () => {
  const { first, after } = await run("diff-static");
  expect(first.held).toBeGreaterThan(20);
  expect({ first: first.hidden, after: after.hidden }).toEqual({ first: 0, after: 0 });
});

test.skipIf(!enabled)("two documents on one page, only the first hydrates: the second keeps its net", async () => {
  const { after } = await run("two");
  expect(await page!.eval<boolean>("!!window.hydrated")).toBe(true);
  expect(await page!.eval<boolean>(`!!document.querySelector('[data-document="a"] figure.part[data-dh-shown="live"]')`)).toBe(true);
  expect(after.held).toBeGreaterThan(20);
  expect({ hidden: after.hidden, kinds: after.kinds }).toEqual({ hidden: 0, kinds: [] });
});

test.skipIf(!enabled)("a document the browser draws 9 s after the page began holds its drawing until live: it is never taken for one the net showed", async () => {
  const p = page!;
  await p.viewport(1280, 900, false);
  await p.goto(site!.url + "later?t=" + Date.now());
  const t0 = Date.now(); let got = { mounted: false, shown: "" as string | null, seen: [] as string[] };
  while (Date.now() - t0 < 30000) { await Bun.sleep(500); got = await p.eval(`({ mounted: !!window.mounted, shown: document.querySelector("figure.part")?.getAttribute("data-dh-shown") ?? null, seen: window.seen })`); if (got.shown === "live") break; }
  expect(got).toEqual({ mounted: true, shown: "live", seen: ["live"] });
});

test.skipIf(!enabled)("a script that comes after the net (hydrated at 10 s) keeps the drawing the net showed: it never vanishes", async () => {
  const p = page!;
  await p.viewport(1280, 900, false);
  await p.goto(site!.url + "slow?t=" + Date.now());
  // (from 9 s, after the net, to 4 s after hydration: the held drawing is visible at every read)
  const t0 = Date.now(); let hiddenAfterNet = 0, reads = 0, hydrated = false;
  while (Date.now() - t0 < 16000) {
    await Bun.sleep(250);
    const r = await p.eval<{ held: number; hidden: number; hydrated: boolean }>(`(() => { const h = [...document.querySelectorAll("figure.part :is(.dh-hold, .dh-var, [data-dh-held])")].filter((e) => e.getClientRects().length); return { held: h.length, hidden: h.filter((e) => getComputedStyle(e).visibility === "hidden").length, hydrated: !!window.hydrated }; })()`);
    if (Date.now() - t0 > 9000) { reads++; hiddenAfterNet += r.hidden; expect(r.held).toBeGreaterThan(0); }
    hydrated = r.hydrated;
  }
  expect({ hydrated, hiddenAfterNet, seen: (await p.eval<string[]>("window.seen"))[0] }).toEqual({ hydrated: true, hiddenAfterNet: 0, seen: "late" });
  expect(reads).toBeGreaterThan(10);
});

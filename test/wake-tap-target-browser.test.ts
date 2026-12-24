// Pass 21k (jaeda, after Kirin once found that a tap on a funnel did nothing): a reader's first tap on a sleeping part must do what it
// does on a live part. On a phone a sleeping funnel shows the server's slices; the press wakes the part, the part lays itself out again
// (a phone's funnel has taller slices), and the browser then sent the click to whatever slice was under the finger by then: 8 of 10
// taps opened another slice's card. Real touch input (CDP), a fresh page for every tap, no helper around it.
// Since "hold, then show" (pass 21k) a sleeping funnel shows no slices at all (its drawing waits until the part is live at its width), so the
// reader's first tap comes when the slices appear: the test checks that no slice can be seen while the part sleeps, and taps each slice the
// moment it shows.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { which } from "bun";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch, type Page } from "../scripts/cdp";
import { documentsPage } from "./helpers/documents-page";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
let page: Page | undefined, site: Awaited<ReturnType<typeof documentsPage>> | undefined;
beforeAll(async () => {
  if (!enabled) return;
  site = await documentsPage([{ name: "samples", md: readFileSync(resolve(import.meta.dir, "../fixtures/parts/samples.dh.md"), "utf8") }]);
  page = await launch();
}, 180000);
afterAll(async () => { await page?.close(); site?.close(); });

test.skipIf(!enabled)("a phone reader's first tap on a funnel's slice, the moment the slices show, opens that slice's card; a sleeping funnel shows no slices", async () => {
  const p = page!, got: string[] = [];
  for (let slice = 0; slice < 4; slice++) { // (the sample funnel has 4 stages)
    await p.viewport(390, 844, true); await p.goto(site!.url + "?t=" + slice);
    // (from the first paint until the slice shows: a slice is never visible while its part sleeps; then the tap at once)
    const seen = await p.eval<{ sleepingSeen: number; shown: boolean }>(`new Promise((res) => { let sleepingSeen = 0; const s0 = performance.now(); const t = () => { const f = [...document.querySelectorAll("figure.part")].find((x) => x.querySelector(".chart-mark-stage")); const b = f && f.querySelectorAll(".chart-mark-stage")[${slice}];
      if (b) { if (b.getBoundingClientRect().top > innerHeight * 0.6 || b.getBoundingClientRect().bottom < 0) b.scrollIntoView({ block: "center", behavior: "instant" }); const vis = getComputedStyle(b).visibility !== "hidden" && b.getClientRects().length; const asleep = !!f.querySelector(":scope > .dh-turn[data-wait]");
        if (vis && asleep) sleepingSeen++; if (vis && !asleep) return res({ sleepingSeen, shown: true }); }
      if (performance.now() - s0 > 20000) return res({ sleepingSeen, shown: false }); requestAnimationFrame(t); }; t(); })`);
    expect(seen).toEqual({ sleepingSeen: 0, shown: true });
    const at = await p.eval<{ x: number; y: number; asleep: boolean; label: string }>(`(() => {
      const f = [...document.querySelectorAll("figure.part")].find((x) => x.querySelector(".chart-mark-stage")); window.__f = f;
      const b = f.querySelectorAll(".chart-mark-stage")[${slice}]; b.scrollIntoView({ block: "center", behavior: "instant" }); const r = b.getBoundingClientRect();
      return { x: r.left + Math.min(r.width, 280) / 2, y: r.top + Math.min(r.height / 2, 20), asleep: !!f.querySelector(":scope > .dh-turn[data-wait]"), label: b.getAttribute("aria-label").split(".")[0] }; })()`);
    await p.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] }); await p.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    let open = "";
    // (the answer once the tap has settled: the card the tap leaves open)
    for (let k = 0; k < 20 && !open; k++) { await p.sleep(250); open = await p.eval<string>(`[...window.__f.querySelectorAll(".dh-pop:not(.dh-pop-ghost)")].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden").map((e) => e.textContent).join(" | ")`); }
    await p.sleep(2500); open = await p.eval<string>(`[...window.__f.querySelectorAll(".dh-pop:not(.dh-pop-ghost)")].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden").map((e) => e.textContent).join(" | ")`);
    got.push(open.startsWith(at.label) ? "ok" : `slice ${slice} "${at.label}" opened "${open.slice(0, 40)}"`);
  }
  console.log(got.join("; ")); expect(got).toEqual(["ok", "ok", "ok", "ok"]);
}, 240000);

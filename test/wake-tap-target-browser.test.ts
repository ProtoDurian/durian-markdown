// Pass 21k (jaeda, after Kirin once found that a tap on a funnel did nothing): a reader's first tap on a sleeping part must do what it
// does on a live part. On a phone a sleeping funnel shows the server's slices; the press wakes the part, the part lays itself out again
// (a phone's funnel has taller slices), and the browser then sent the click to whatever slice was under the finger by then: 8 of 10
// taps opened another slice's card. Real touch input (CDP), a fresh page for every tap, no helper around it.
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

test.skipIf(!enabled)("a phone tap on a sleeping funnel's slice opens that slice's card", async () => {
  const p = page!, got: string[] = [];
  for (let slice = 0; slice < 4; slice++) { // (the sample funnel has 4 stages)
    await p.viewport(390, 844, true); await p.goto(site!.url + "?t=" + slice);
    await p.eval("document.readyState === 'complete' || new Promise((r) => addEventListener('load', r))"); await p.sleep(800);
    const at = await p.eval<{ x: number; y: number; asleep: boolean; label: string }>(`(() => {
      const f = [...document.querySelectorAll("figure.part")].find((x) => x.querySelector(".chart-mark-stage")); window.__f = f;
      const b = f.querySelectorAll(".chart-mark-stage")[${slice}]; b.scrollIntoView({ block: "center", behavior: "instant" }); const r = b.getBoundingClientRect();
      return { x: r.left + Math.min(r.width, 280) / 2, y: r.top + Math.min(r.height / 2, 20), asleep: !!f.querySelector(":scope > .dh-turn[data-wait]"), label: b.getAttribute("aria-label").split(".")[0] }; })()`);
    expect(at.asleep).toBe(true);
    await p.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] }); await p.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    let open = "";
    // (the answer once the tap has settled: the card the tap leaves open)
    for (let k = 0; k < 20 && !open; k++) { await p.sleep(250); open = await p.eval<string>(`[...window.__f.querySelectorAll(".dh-pop:not(.dh-pop-ghost)")].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden").map((e) => e.textContent).join(" | ")`); }
    await p.sleep(2500); open = await p.eval<string>(`[...window.__f.querySelectorAll(".dh-pop:not(.dh-pop-ghost)")].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden").map((e) => e.textContent).join(" | ")`);
    got.push(open.startsWith(at.label) ? "ok" : `slice ${slice} "${at.label}" opened "${open.slice(0, 40)}"`);
  }
  console.log(got.join("; ")); expect(got).toEqual(["ok", "ok", "ok", "ok"]);
}, 240000);

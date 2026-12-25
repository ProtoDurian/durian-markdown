// Pass 21j, after deploy 3: on a 360 px phone the step player row (back, play, speed, the step count, next) was wider than its box in
// 56 of the Format page's 77 players (66 at 320 px): "Next" sat past the edge of a row that scrolled sideways under a fade. A row that does
// not fit now wraps instead, Next keeping the right edge, and every touch target stays 44 px tall. Checked on every document of the
// Format page at five phone widths.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { which } from "bun";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch, type Page } from "../scripts/cdp";
import { documentsPage } from "./helpers/documents-page";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0", FORMAT = resolve(import.meta.dir, "../fixtures/format");
let page: Page | undefined, site: Awaited<ReturnType<typeof documentsPage>> | undefined;
beforeAll(async () => {
  if (!enabled) return;
  const list = readdirSync(FORMAT).filter((f) => f.endsWith(".dh.md")).sort().map((f) => ({ name: f.replace(".dh.md", ""), md: readFileSync(join(FORMAT, f), "utf8") }));
  site = await documentsPage(list); page = await launch();
}, 180000);
afterAll(async () => { await page?.close(); site?.close(); });

type Row = { doc: string; over: number; more: string | null; cut: string[]; short: string[]; lines: number };
test.skipIf(!enabled)("every step player row fits a phone: all buttons inside, no sideways scroll, no fade, 44 px touch targets", async () => {
  const p = page!, bad: Record<number, Row[]> = {}; let rows = 0, wrapped = 0;
  for (const w of [320, 344, 360, 390, 412]) {
    await p.viewport(w, 800, true); await p.goto(site!.url);
    await p.eval(`new Promise((res, rej) => { const s = Date.now(), t = () => (dispatchEvent(new Event("dh-wake-all")), document.readyState === "complete" && !document.querySelector(".dh-turn[data-wait]")) ? res(true) : Date.now() - s > 100000 ? rej(new Error("not awake")) : setTimeout(t, 300); t(); })`);
    await p.sleep(2000);
    const r = await p.eval<Row[]>(`[...document.querySelectorAll(".ctl")].filter((e) => e.getClientRects().length).map((e) => {
      const R = e.getBoundingClientRect(), cs = getComputedStyle(e), L = R.left + parseFloat(cs.borderLeftWidth), Rr = R.right - parseFloat(cs.borderRightWidth);
      const live = [...e.querySelectorAll("button, input")].filter((x) => x.getClientRects().length && getComputedStyle(x).visibility !== "hidden");
      const cut = live.filter((x) => { const q = x.getBoundingClientRect(); return q.left < L - 0.5 || q.right > Rr + 0.5; }).map((x) => (x.textContent || x.type).trim().slice(0, 12));
      const coarse = matchMedia("(pointer: coarse)").matches;
      const short = !coarse ? [] : [...e.querySelectorAll("button")].filter((x) => x.getClientRects().length).filter((x) => { const a = getComputedStyle(x, "::after"); return Math.max(x.getBoundingClientRect().height, a.content !== "none" ? parseFloat(a.height) || 0 : 0) < 44 - 0.5; }).map((x) => (x.textContent || "").trim().slice(0, 12));
      const tops = new Set(live.map((x) => Math.round(x.getBoundingClientRect().top / 8)));
      return { doc: e.closest("[data-name]")?.getAttribute("data-name") ?? "?", over: e.scrollWidth - e.clientWidth, more: e.getAttribute("data-more"), cut, short, lines: tops.size };
    })`);
    rows += r.length; wrapped += r.filter((x) => x.lines > 1).length;
    const b = r.filter((x) => x.over > 1 || x.more || x.cut.length || x.short.length); if (b.length) bad[w] = b;
  }
  console.log(`${rows} step player rows over five widths, ${wrapped} of them wrapped`);
  expect(rows).toBeGreaterThan(200);
  expect(bad, JSON.stringify(Object.fromEntries(Object.entries(bad).map(([w, b]) => [w, b.slice(0, 4)])))).toEqual({});
}, 400000);

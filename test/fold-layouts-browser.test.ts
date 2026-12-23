// Pass 21j: folding a phone (390 <-> 841) on a page of many documents. Each part read its size after another part had written a style, so
// the browser laid the whole page out again for each: over a thousand times on the Format page, in tasks of 9 to 20 seconds on a slow
// phone. The reads now run together (src/ui/measure.ts). Counted here: how many times the browser lays the page out for one fold.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { which } from "bun";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch, type Page } from "../scripts/cdp";
import { documentsPage } from "./helpers/documents-page";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0", FORMAT = resolve(import.meta.dir, "../fixtures/format");
let page: Page | undefined, site: Awaited<ReturnType<typeof documentsPage>> | undefined, docs = 0;
beforeAll(async () => {
  if (!enabled) return;
  const list = readdirSync(FORMAT).filter((f) => f.endsWith(".dh.md")).sort().map((f) => ({ name: f.replace(".dh.md", ""), md: readFileSync(join(FORMAT, f), "utf8") }));
  docs = list.length; site = await documentsPage(list); page = await launch();
}, 180000);
afterAll(async () => { await page?.close(); site?.close(); });

test.skipIf(!enabled)("a fold lays the page out a few times, not once per part", async () => {
  const p = page!; await p.send("Performance.enable");
  await p.viewport(390, 844, true); await p.goto(site!.url);
  await p.eval(`new Promise((res, rej) => { const s = Date.now(), t = () => (dispatchEvent(new Event("dh-wake-all")), document.readyState === "complete" && !document.querySelector(".dh-turn[data-wait]")) ? res(true) : Date.now() - s > 100000 ? rej(new Error("not hydrated")) : setTimeout(t, 100); t(); })`);
  await p.sleep(2500);
  const count = async () => { const m = Object.fromEntries((await p.send("Performance.getMetrics")).metrics.map((x: any) => [x.name, x.value])); return { layouts: m.LayoutCount as number, styles: m.RecalcStyleCount as number }; };
  // what the page does in the same time with no fold (its animations play) is not the fold's
  const i0 = await count(); await p.sleep(3000); const i1 = await count(), idle = i1.layouts - i0.layouts;
  const per: { to: number; layouts: number; styles: number }[] = [];
  for (const w of [841, 390, 841, 390]) { const a = await count(); await p.viewport(w, w > 500 ? 904 : 844, true); await p.sleep(3000); const b = await count(); per.push({ to: w, layouts: b.layouts - a.layouts - idle, styles: b.styles - a.styles }); }
  console.log(`${docs} documents, ${await p.eval("document.querySelectorAll('.dh-turn').length")} parts, ${idle} layouts at rest:`, JSON.stringify(per));
  for (const x of per) expect(x.layouts, JSON.stringify(per)).toBeLessThan(docs);
  // a table in a closed <details> is not measured on a fold; opened, it must be right for the width it is opened at
  const tables = await p.eval<{ all: number; wide: number; wrong: string[] }>(`(async () => {
    const shut = [...document.querySelectorAll("details:not([open])")].filter((d) => d.querySelector(".table-wrap")); shut.forEach((d) => { d.open = true; });
    await new Promise((r) => setTimeout(r, 1000)); const ws = shut.flatMap((d) => [...d.querySelectorAll(".table-wrap")]).filter((w) => w.clientWidth), wide = (w) => w.scrollWidth > w.clientWidth + 2;
    return { all: ws.length, wide: ws.filter(wide).length, wrong: ws.filter((w) => wide(w) !== !!w.dataset.more || wide(w) !== !!w.nextElementSibling?.classList.contains("table-more")).map((w) => w.textContent.slice(0, 60)) }; })()`);
  expect(tables.all).toBeGreaterThan(10); expect(tables.wide).toBeGreaterThan(0); expect(tables.wrong).toEqual([]);
}, 200000);

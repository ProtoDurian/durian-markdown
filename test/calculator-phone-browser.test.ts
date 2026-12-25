// p21j (Kirin, 5.png: the calculator on a phone is "a little tight"): in a part under 560 px the calculator card has at least 20 px of padding at its sides, more space between its
// rows, its number boxes and units in two columns (the units left-aligned in one column after the boxes, with a gap), and it sits inside its section's frame with room (pass 21i's rule
// that it never leaves the frame stays). Chrome through scripts/cdp, touch emulation, in a bordered section like the Format page's panes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "..");
const MD = readFileSync(join(import.meta.dir, "fixtures/fold-widths.dh.md"), "utf8");
const WIDTHS = [344, 360, 390, 412, 520];
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-calc-phone-"));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${JSON.stringify(join(root, "node_modules/react"))}; import {createRoot} from ${JSON.stringify(join(root, "node_modules/react-dom/client"))}; import {DhDocument} from ${JSON.stringify(join(root, "src/react/index"))}; createRoot(document.getElementById('app')).render(React.createElement("div",{className:"dh-doc"},React.createElement(DhDocument,{doc:${JSON.stringify(parse(MD))}})));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", naming: "[name].[ext]" });
  if (!result.success) throw new Error(result.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody{margin:0}main{max-width:960px;margin:0 auto;padding:0 14px}.frame{border:1px solid #ccd;border-radius:12px;padding:16px;margin:24px 0}@media (max-width:560px){.frame{padding:10px}}");
  writeFileSync(join(dir, "index.html"), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main><section class="frame" id="app"></section></main><script src="fixture.js" type="module"></script>');
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) { const path = new URL(req.url).pathname; const name = path === "/" ? "index.html" : path.slice(1); if (!["index.html", "fixture.js", "styles.css"].includes(name)) return new Response("no", { status: 404 }); return new Response(Bun.file(join(dir, name))); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
const q = <T,>(expr: string) => page!.eval<T>(expr);
type Seen = { padL: number; padR: number; cardL: number; cardR: number; frameL: number; frameR: number; rowGaps: number[]; unitX: number[]; unitLeftOfBox: boolean[]; unitGap: number[]; numX: number[]; labelOverlap: boolean; overflowX: boolean };
async function look(w: number): Promise<Seen> {
  await page!.viewport(w, 900, true);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 80; i++) { if (await q<boolean>(`!!document.querySelector('.pc-calc')`)) break; await page!.sleep(50); }
  await page!.sleep(900);
  return q<Seen>(`(() => {
    const chart = document.querySelector('.chart[data-dh-layout="calculator"]'), cs = getComputedStyle(chart), cr = chart.getBoundingClientRect(), fr = document.querySelector('.frame').getBoundingClientRect();
    const sliders = [...document.querySelectorAll('.pc-f-slider')], fields = [...document.querySelectorAll('.pc-fields > .pc-field')].map((f) => f.getBoundingClientRect());
    const unit = (f) => f.querySelector('.pc-unit').getBoundingClientRect(), num = (f) => f.querySelector('.pc-num').getBoundingClientRect(), lab = (f) => f.querySelector('.pc-lab').getBoundingClientRect();
    return { padL: parseFloat(cs.paddingLeft), padR: parseFloat(cs.paddingRight), cardL: cr.left, cardR: cr.right, frameL: fr.left + 1, frameR: fr.right - 1,
      rowGaps: fields.slice(1).map((b, i) => b.top - fields[i].bottom), unitX: sliders.map((f) => Math.round(unit(f).left * 10) / 10), unitLeftOfBox: sliders.map((f) => unit(f).left >= num(f).right),
      unitGap: sliders.map((f) => unit(f).left - num(f).right), numX: sliders.map((f) => Math.round(num(f).right * 10) / 10),
      labelOverlap: sliders.some((f) => lab(f).right > num(f).left + 0.5 && Math.abs((lab(f).top + lab(f).bottom) / 2 - (num(f).top + num(f).bottom) / 2) < 12), overflowX: document.documentElement.scrollWidth > innerWidth + 1 };
  })()`);
}

describe.skipIf(!enabled)("the calculator on a phone, in Chrome", () => {
  for (const w of WIDTHS) test(`at ${w}: 20 px of side padding, room between rows, units in one column after the number boxes with a gap, inset from the frame`, async () => {
    const s = await look(w);
    expect(s.padL).toBeGreaterThanOrEqual(20); expect(s.padR).toBeGreaterThanOrEqual(20);
    expect(s.cardL - s.frameL, "the card is inset from the left of its section").toBeGreaterThanOrEqual(8); expect(s.frameR - s.cardR, "the card is inset from the right of its section").toBeGreaterThanOrEqual(8);
    for (const g of s.rowGaps) expect(g, `row gap ${s.rowGaps}`).toBeGreaterThanOrEqual(16);
    expect(new Set(s.unitX).size, `the units start at one x: ${s.unitX}`).toBe(1);
    expect(new Set(s.numX).size, `the number boxes end at one x: ${s.numX}`).toBe(1);
    expect(s.unitLeftOfBox.every(Boolean)).toBe(true);
    for (const g of s.unitGap) expect(g, `gap between box and unit ${s.unitGap}`).toBeGreaterThanOrEqual(10);
    expect(s.labelOverlap).toBe(false); expect(s.overflowX).toBe(false);
  }, 60000);
  test("from 560 px the calculator keeps its look (no extra padding rule)", async () => {
    await page!.viewport(700, 900, true); await page!.goto(`http://127.0.0.1:${server!.port}/`);
    for (let i = 0; i < 80; i++) { if (await q<boolean>(`!!document.querySelector('.pc-calc')`)) break; await page!.sleep(50); }
    await page!.sleep(600);
    expect(await q<number>(`parseFloat(getComputedStyle(document.querySelector('.chart[data-dh-layout="calculator"]')).paddingLeft)`)).toBeLessThan(20);
  }, 30000);
});

// Focused clock/static/inline-card checks. Run against serve.tsx, with the same Playwright environment as browser.mjs.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const { chromium, webkit, devices } = createRequire(import.meta.url)("playwright");
const base = process.env.TWICE_URL ?? "http://127.0.0.1:4137", results = [];
for (const [profile, engine, settings] of [
  ["Chromium desktop 1280", chromium, { viewport: { width: 1280, height: 900 } }],
  ["Chromium Android emulation 390", chromium, { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } }],
  ["WebKit iPhone emulation 390", webkit, { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } }],
]) {
  const browser = await engine.launch(), context = await browser.newContext(settings), page = await context.newPage();
  for (const name of ["terminal", "stage", "codewalk", "chart-steps"]) {
    const row = { profile, name, errors: [] };
    try {
      await page.goto(`${base}/?case=${name}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.twiceReady);
      const a = page.locator('[data-copy="0"]'), b = page.locator('[data-copy="1"]');
      const ranges = [a.locator('.ctl-range').first(), b.locator('.ctl-range').first()];
      await ranges[0].waitFor({ state: "attached" }); await page.waitForTimeout(200);
      row.initial = [await ranges[0].inputValue(), await ranges[1].inputValue()];
      if (row.initial.join(",") !== "0,0") throw new Error("players did not start at step 1");
      const play = a.locator('.btn-play').first();
      if (await play.count()) {
        if (await play.getAttribute("aria-pressed") !== "false") throw new Error("player started playing");
        await play.evaluate(e => e.click());
        await page.waitForFunction(() => Number(document.querySelector('[data-copy="0"] .ctl-range')?.value) > 0, null, { timeout: 12000 });
        if (await ranges[1].inputValue() !== "0" || await b.locator('.btn-play').first().getAttribute("aria-pressed") !== "false") throw new Error("one timer advanced the other copy");
        if (await play.getAttribute("aria-pressed") === "true") await play.evaluate(e => e.click());
      } else {
        row.manualOnly = true;
        await a.locator('.btn-go').first().evaluate(e => e.click());
        if (await ranges[1].inputValue() !== "0") throw new Error("one manual step changed the other copy");
      }
      const paused = await ranges[0].inputValue();
      await page.waitForTimeout(900);
      if (await ranges[0].inputValue() !== paused) throw new Error("paused clock kept advancing");
      await b.locator('.btn-go').first().evaluate(e => e.click());
      if (await ranges[0].inputValue() !== paused) throw new Error("Next in copy 1 changed copy 0");
      await page.goto(`${base}/?case=${name}&still=1`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.twiceReady);
      await page.waitForTimeout(250);
      row.staticControls = await page.locator('.btn-play:visible').count();
      if (row.staticControls) throw new Error("host static step 1 left live player controls");
    } catch (e) { row.errors.push(String(e)); }
    results.push(row); console.log(JSON.stringify(row));
  }
  // An interactive reference runs in a separate sandbox for each document.
  const row = { profile, name: "interactive", errors: [] };
  try {
    await page.goto(`${base}/?case=interactive`, { waitUntil: "domcontentloaded" });
    const a = page.frameLocator('[data-copy="0"] iframe'), b = page.frameLocator('[data-copy="1"] iframe');
    await a.locator("#counter").click();
    if (await a.locator("#counter").textContent() !== "1" || await b.locator("#counter").textContent() !== "0") throw new Error("sandbox counters shared state");
    await b.locator("#counter").click();
    if (await a.locator("#counter").textContent() !== "1" || await b.locator("#counter").textContent() !== "1") throw new Error("second sandbox did not work independently");
  } catch (e) { row.errors.push(String(e)); }
  results.push(row); console.log(JSON.stringify(row));
  const media = { profile, name: "media-loader", errors: [] };
  try {
    await page.goto(`${base}/?case=media-loader`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => [...document.querySelectorAll('.dh-doc img')].length === 2 && [...document.querySelectorAll('.dh-doc img')].every(e => e.complete && e.naturalWidth > 0));
    media.widths = await page.locator('.dh-doc img').evaluateAll(es => es.map(e => e.naturalWidth));
    media.requests = await page.evaluate(() => window.twiceLoads);
    const urls = await page.locator(".dh-doc img").evaluateAll(es => es.map(e => e.src));
    if (media.widths.join(",") !== "2,2" || urls[0] === urls[1] || media.requests.join(",") !== "1,1") throw new Error("document media loaders did not stay independent");
  } catch (e) { media.errors.push(String(e)); }
  results.push(media); console.log(JSON.stringify(media));
  const speed = { profile, name: "speed", errors: [] };
  try {
    await page.goto(`${base}/?case=sankey&repeat=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.twiceReady);
    await page.waitForTimeout(500);
    const a = page.locator('[data-copy="0"] .btn-speed'), b = page.locator('[data-copy="1"] .btn-speed');
    if (await a.count() < 2) throw new Error("speed sample needs multiple players in one document");
    const before = await b.allTextContents();
    await a.first().evaluate(e => e.click()); await page.waitForTimeout(80);
    speed.withinDocument = await a.allTextContents(); speed.sibling = await b.allTextContents();
    if (new Set(speed.withinDocument).size !== 1 || JSON.stringify(speed.sibling) !== JSON.stringify(before) || speed.withinDocument[0] === before[0]) throw new Error("speed did not synchronize only its own document");
  } catch (e) { speed.errors.push(String(e)); }
  results.push(speed); console.log(JSON.stringify(speed));
  await context.close(); await browser.close();
}
if (process.env.TWICE_REPORT) writeFileSync(process.env.TWICE_REPORT, JSON.stringify(results, null, 2));
process.exitCode = results.some(r => r.errors.length) ? 1 : 0;

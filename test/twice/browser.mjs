// Source your Playwright environment, start serve.tsx, then: node test/twice/browser.mjs
// Optional TWICE_URL, TWICE_CASES (comma separated), TWICE_REPORT (JSON output path).
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const { chromium, webkit, devices } = createRequire(import.meta.url)("playwright");
const base = process.env.TWICE_URL ?? "http://127.0.0.1:4137";
const helper = process.env.TWICE_HELPER ? "&helper=1" : "";
const cases = process.env.TWICE_CASES?.split(",") ?? await (await fetch(`${base}/cases`)).json();
const results = [];
const duplicates = () => {
  const ids = [...document.querySelectorAll("[id]")].map(e => e.id);
  return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
};
// Read state, rather than layout measurements (ResizeObserver may still draw a stage).
const state = el => [...el.querySelectorAll("button,input,select,details,[role=tabpanel]")].map(e => [e.tagName, e.textContent, e.getAttribute("aria-selected"), e.getAttribute("aria-pressed"), e.getAttribute("aria-expanded"), e.value, e.checked, e.open, e.hidden]);
for (const [profile, engine, settings] of [
  ["Chromium desktop 1280", chromium, { viewport: { width: 1280, height: 900 } }],
  ["Chromium Android emulation 390", chromium, { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } }],
  ["WebKit iPhone emulation 390", webkit, { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } }],
]) {
  const browser = await engine.launch({ headless: true });
  const context = await browser.newContext(settings);
  for (const name of cases) {
    const page = await context.newPage(), errors = [], consoleErrors = [];
    page.on("pageerror", e => errors.push(String(e)));
    page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text()); });
    const row = { profile, name, errors, consoleErrors, interactions: 0 };
    try {
      await page.goto(`${base}/?case=${name}${helper}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.twiceReady);
      await page.waitForTimeout(450);
      // Lottie deliberately auto-plays near the viewport; stop each copy before comparing reader state.
      await page.locator('.lt.is-playing [data-dh-slot="play"]').evaluateAll(es => es.forEach(e => e.click()));
      await page.waitForTimeout(80);
      row.duplicateIds = await page.evaluate(duplicates);
      const roots = [page.locator('[data-copy="0"]'), page.locator('[data-copy="1"]')];
      row.renderedParts = await roots[0].locator("[data-dh-part]").evaluateAll(es => es.map(e => e.getAttribute("data-dh-part")));
      row.errorBlocks = await roots[0].locator(".dh-error,.cw-error").allTextContents();
      row.mediaErrors = await roots[0].locator(".m-err").allTextContents();
      for (let side = 0; side < 2; side++) {
        // Let ordinary hover/blur dismissal finish before checking the next document's persistent controls.
        await page.mouse.move(0, 0);
        await page.evaluate(() => document.activeElement?.blur?.());
        await page.waitForTimeout(300);
        const other = roots[1 - side];
        // Both copies: tab, disclosure, step, query/filter, options and local zoom controls.
        const controls = roots[side].locator('button:not([disabled]):not([aria-haspopup="dialog"]),summary,select,input[type=range]');
        for (let k = 0; k < Math.min(await controls.count(), 5); k++) {
          const ctl = controls.nth(k);
          if (!await ctl.isVisible()) continue;
          const tag = await ctl.evaluate(e => e.tagName);
          const label = (await ctl.textContent() ?? "") + (await ctl.getAttribute("aria-label") ?? "");
          if (tag === "BUTTON" && /play|source|download|copy|3d|fullscreen|expand.*view/i.test(label)) continue;
          const before = await other.evaluate(state);
          if (tag === "SELECT") {
            const options = await ctl.locator("option").evaluateAll(es => es.map(e => e.value));
            if (options.length > 1) await ctl.selectOption(options[1]);
          } else if (tag === "INPUT") {
            await ctl.focus(); await ctl.press("ArrowRight");
          } else if (await ctl.getAttribute("data-id") || await ctl.getAttribute("data-pop-id")) { await ctl.focus(); await ctl.press("Enter"); }
          else await ctl.click({ timeout: 2000 });
          await page.waitForTimeout(80);
          if (JSON.stringify(await other.evaluate(state)) !== JSON.stringify(before)) errors.push(`copy ${side} changed opposite copy via ${label.slice(0, 60)}`);
          row.interactions++;
        }
      }
      // Two popovers must coexist across document roots; opening one must not close the other.
      if (["glossary", "references"].includes(name)) {
        const selector = name === "glossary" ? ".glossary-term" : ".cite-mark";
        await roots[0].locator(selector).first().evaluate(e => e.click());
        await roots[1].locator(selector).first().evaluate(e => { e.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); e.click(); });
        await page.waitForTimeout(30);
        row.popovers = [await roots[0].locator('[role="dialog"]').count(), await roots[1].locator('[role="dialog"]').count()];
        if (row.popovers.join(",") !== "1,1") errors.push("popovers are not document-local");
        await roots[1].locator(selector).first().evaluate(e => e.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
        await page.waitForTimeout(30);
        if (await roots[0].locator('[role="dialog"]').count() !== 1 || await roots[1].locator('[role="dialog"]').count() !== 0) errors.push("Escape escaped its document");
      }
      row.afterDuplicateIds = await page.evaluate(duplicates);
      await page.goto(`${base}/?case=${name}&same=1${helper}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.twiceReady);
      await page.waitForTimeout(100);
      row.samePrefixDuplicates = await page.evaluate(duplicates);
      if (consoleErrors.some(m => m.startsWith("hydrate ") || /did not match[^\n]*%s (id|aria-controls) /.test(m))) errors.push("hydration mismatch");
    } catch (e) { errors.push(String(e)); }
    await page.close();
    results.push(row);
    console.log(JSON.stringify(row));
  }
  await context.close(); await browser.close();
}
if (process.env.TWICE_REPORT) writeFileSync(process.env.TWICE_REPORT, JSON.stringify(results, null, 2));
process.exitCode = results.some(r => r.errors.length || r.duplicateIds?.length || r.afterDuplicateIds?.length) ? 1 : 0;

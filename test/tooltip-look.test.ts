// One tooltip look (0.11.0, owner's review: "ALL tooltip can look a lot more polished"). Every card or tip that appears on hover,
// focus or tap reads the same --tip-* tokens: the popover (flame, gantt, trace, venn, sankey, compare, charts, map, citation, glossary),
// the audio flag tip, the video thumbnail tip, a sparkline's values and .chart-tip. Two guards: (1) the built stylesheet gives each of
// them the tokens and no hard-coded dark box; (2) in real Chrome, light and dark, the card has the shared radius, shadow, arrow and
// motion, and a long card stays under the max width. Skipped without google-chrome (or with DH_CDP_TEST=0).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "../scripts/cdp";
import { buildCss } from "../scripts/build-css";

const css = buildCss().replace(/\s+/g, " ");
/** every rule that starts with this selector alone, joined (a tip may have its look in one rule and its motion in another) */
const rule = (sel: string) => { let out = "", i = css.indexOf(sel + " {"); while (i >= 0) { out += css.slice(i, css.indexOf("}", i)); i = css.indexOf(sel + " {", i + 1); } return out; };

describe("the stylesheet", () => {
  test("the tokens exist, are the package's own and are NOT read from the older --pop-* ones (a host that set them gave two looks; review 2)", () => {
    for (const t of ["--tip-bg:", "--tip-border:", "--tip-radius: 8px", "--tip-shadow:", "--tip-max-w:", "--tip-arrow:", "--tip-dur:"]) expect(css).toContain(t);
    const tokens = css.slice(css.indexOf("--tip-bg:"), css.indexOf("--tip-bg:") + 700);
    expect(tokens).not.toContain("--pop-");
    // dark: a lighter surface than the page's own, a visible edge
    expect(css).toMatch(/\[data-theme="dark"\] \{ --tip-bg: var\(--surface-3\); --tip-border: var\(--line-2\)/);
  });
  test("every tooltip reads the tokens (none keeps its own dark box)", () => {
    for (const sel of [".dh-doc .dh-pop", ".dh-doc .am-flag-tip", ".dh-doc .vm-tip", ".dh-doc .chart-tip"]) {
      const r = rule(sel); expect(r).toContain("var(--tip-bg"); expect(r).toContain("var(--tip-border"); expect(r).toContain("var(--tip-radius");
    }
    expect(css).toMatch(/\.dh-doc \.spark-card \{[^}]*var\(--tip-bg\)[^}]*var\(--tip-shadow\)/);
    expect(rule(".dh-doc .vm-tip")).not.toContain("rgba(8,10,24");
    expect(rule(".dh-doc .am-flag-tip")).not.toContain("background: var(--ink)");
  });
  test("motion is off for reduced motion and for the static page", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.dh-doc \.dh-pop, [^}]*animation: none/);
    expect(css).toContain('[data-dh-motion="off"] .dh-pop');
  });
});

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
let dir = "", page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-tip-"));
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>tip</title><style>${buildCss()}</style></head><body class="dh-doc" style="margin:0;padding:80px">
    <div class="dh-pop-host" style="position:relative;height:160px"><div class="dh-pop" id="above" data-side="above" style="left:20px;width:300px;bottom:40px;--tip-arrow-x:40px"><div class="dh-pop-title">A name</div><div class="dh-pop-meta">Self 12 ms</div><div class="dh-pop-text">${"words ".repeat(80)}</div></div>
    <div class="dh-pop" id="below" data-side="below" style="left:360px;width:300px;top:20px;--tip-arrow-x:30px"><div class="dh-pop-title">B</div></div></div></body></html>`);
  const { launch } = await import("../scripts/cdp");
  page = await launch();
}, 60000);
afterAll(async () => { await page?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

describe.skipIf(!withBrowser)("the card in a browser", () => {
  for (const dark of [false, true]) test(`radius, edge, shadow, arrow, motion and max width (${dark ? "dark" : "light"})`, async () => {
    const p = page!; await p.viewport(900, 600);
    await p.send("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
    await p.goto(`file://${join(dir, "index.html")}`); await p.sleep(400);
    const r = await p.eval<any>(`(() => { const out = {}; for (const id of ["above", "below"]) { const e = document.getElementById(id), c = getComputedStyle(e), a = getComputedStyle(e, "::after");
      out[id] = { radius: c.borderTopLeftRadius, shadow: c.boxShadow, bg: c.backgroundColor, w: e.getBoundingClientRect().width, anim: c.animationName, arrowContent: a.content, arrowTop: a.top, arrowBottom: a.bottom, arrowBg: a.backgroundColor }; } return out; })()`);
    for (const id of ["above", "below"]) { expect(r[id].radius).toBe("8px"); expect(r[id].shadow).not.toBe("none"); expect(r[id].anim).toBe("dh-tip-in"); expect(r[id].w).toBeLessThanOrEqual(300); expect(r[id].arrowContent).toBe('""'); expect(r[id].arrowBg).toBe(r[id].bg); }
    expect(parseFloat(r.above.arrowBottom)).toBeLessThan(0); expect(parseFloat(r.below.arrowTop)).toBeLessThan(0);
    // dark: the card is lifted off the page (surface-2), not the page's own colour
    const m = r.above.bg.match(/\d+/g).map(Number); expect(dark ? m[0] + m[1] + m[2] < 300 : m[0] + m[1] + m[2] > 600).toBe(true);
  });
});

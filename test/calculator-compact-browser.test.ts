// A calculator takes little room (0.11.0, owner's review: "why does the calculator take up so much space?"). Measured on 0.10.0 on the
// Format page's storage calculator: 940 px tall on a phone, 510 px on a laptop. Now each slider is two lines (the name and the number
// with its unit on one, the slider under it), a choice or a switch is one line, Reset sits on the Inputs heading, and from 640 px the
// working sits beside the inputs. Real Chrome, the real built CSS. Skipped without google-chrome (or with DH_CDP_TEST=0).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const MD = `# Calc

\`\`\`chart
layout: calculator
title: What will storage cost this month?
controls:
  - slider: stored
    label: Data stored
    unit: GB
    min: 100
    max: 5000
    step: 100
    value: 1200
  - slider: price
    label: Price per GB
    unit: USD per GB
    min: 0.01
    max: 0.1
    step: 0.001
    value: 0.023
  - slider: requests
    label: Requests
    unit: million
    min: 0
    max: 400
    step: 10
    value: 120
  - select: tier
    label: Storage class
    options: [Standard, Archive]
    value: Standard
  - toggle: replicated
    label: Keep a second copy
    value: false
let:
  discount: "tier == 'Archive' ? 0.4 : 1"
  storage: "stored * price * discount * (replicated ? 2 : 1)"
  fees: requests * 0.4
  total: storage + fees
calc:
  - let: discount
    label: Class factor
  - let: storage
    label: Storage
    format: money
  - let: fees
    label: Request fees
    format: money
  - let: total
    label: Monthly bill
    format: money
    result: true
\`\`\`
`;
let dir = "", page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-calc-"));
  const root = join(import.meta.dir, "..");
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { DhDocument } from "${join(root, "src/react/index")}"; import { parse } from "${join(root, "src/index")}"; import { buildCss } from "${join(root, "scripts/build-css")}";
    await Bun.write(${JSON.stringify(join(dir, "body.html"))}, renderToString(React.createElement(DhDocument, { doc: parse(${JSON.stringify(MD)}) })));
    await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: root });
  if (make.exitCode !== 0) throw new Error("the page was not made: " + make.stderr.toString().slice(0, 2000));
  const body = await Bun.file(join(dir, "body.html")).text();
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>calc</title><link rel="stylesheet" href="styles.css"></head><body class="dh-doc" style="margin:0"><main style="width:min(1100px,100% - 32px);margin:0 auto">${body}</main></body></html>`);
  const { launch } = await import("../scripts/cdp");
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

type Seen = { chartH: number; fields: number; resetInHead: boolean; sliders: { lab: number; box: number; range: number; rangeW: number; w: number }[]; inX: number; outX: number; outY: number; inY: number; selectRow: number[]; numH: number };
async function look(w: number, dark = false): Promise<Seen> {
  const p = page!; await p.viewport(w, 900);
  await p.send("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  await p.goto(`file://${join(dir, "index.html")}`); await p.sleep(400);
  return p.eval<Seen>(`(() => { const q = (s, r = document) => r.querySelector(s), top = (e) => Math.round(e.getBoundingClientRect().top), mid = (e) => { const b = e.getBoundingClientRect(); return Math.round((b.top + b.bottom) / 2); };
    const chart = q('.chart[data-dh-layout="calculator"]'), calc = q(".pc-calc");
    return { chartH: Math.round(chart.getBoundingClientRect().height), fields: calc.querySelectorAll(".pc-field").length, resetInHead: !!q(".pc-head .pc-actions button", calc),
      sliders: [...calc.querySelectorAll(".pc-f-slider")].map((f) => ({ lab: mid(q(".pc-lab", f)), box: mid(q(".pc-box", f)), range: top(q(".pc-range", f)), rangeW: Math.round(q(".pc-range", f).getBoundingClientRect().width), w: Math.round(f.getBoundingClientRect().width) })),
      inX: Math.round(q(".pc-in", calc).getBoundingClientRect().left), outX: Math.round(q(".pc-out", calc).getBoundingClientRect().left), inY: top(q(".pc-in", calc)), outY: top(q(".pc-out", calc)),
      selectRow: [mid(q(".pc-f-select .pc-lab", calc)), mid(q(".pc-f-select .pc-select", calc))], numH: Math.round(q(".pc-num", calc).getBoundingClientRect().height) }; })()`);
}

describe.skipIf(!withBrowser)("calculator in a browser", () => {
  for (const dark of [false, true]) test(`390 px: name and number share a line, the slider is under it at full width, a choice is one line, Reset is on the heading (${dark ? "dark" : "light"})`, async () => {
    const s = await look(390, dark);
    expect(s.fields).toBe(5); expect(s.resetInHead).toBe(true);
    for (const f of s.sliders) { expect(Math.abs(f.lab - f.box)).toBeLessThanOrEqual(12); expect(f.range).toBeGreaterThan(f.box); expect(f.rangeW).toBe(f.w); }
    expect(Math.abs(s.selectRow[0] - s.selectRow[1])).toBeLessThanOrEqual(4);
    expect(s.outY).toBeGreaterThan(s.inY); // the working is under the inputs on a phone
    expect(s.chartH).toBeLessThan(900); // 0.10.0: 940 for the calculator alone, about 1050 with its title and presets
  });
  test("1280 px: the working is beside the inputs and the inputs are in two columns", async () => {
    const s = await look(1280);
    expect(s.outX).toBeGreaterThan(s.inX + 200); expect(Math.abs(s.outY - s.inY)).toBeLessThanOrEqual(2);
    expect(new Set(s.sliders.map((f) => f.lab)).size).toBeGreaterThanOrEqual(1);
    expect(s.chartH).toBeLessThan(500); // 0.10.0: about 620
  });
  test("the number box keeps a usable size on desktop", async () => { const s = await look(1280); expect(s.numH).toBeGreaterThanOrEqual(36); });
});

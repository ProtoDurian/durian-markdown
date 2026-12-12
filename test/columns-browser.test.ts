// :::columns in a real browser (0.9.0): side by side on a laptop, in the author's shares; stacked in order on a phone, the
// shares dropped; 3 or 4 columns go to 2 a row in a middle-sized box; print keeps the rule by the sheet's width. CSS only
// (base.css: the .columns box is a size container), so the page paints at its final layout and nothing moves on load.
// Real browser; skipped when google-chrome is not installed, or with DH_CDP_TEST=0.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const MD = `# Columns

Some words.

:::columns #two widths=2:1
### Before
A deploy waits for a person to press a button. Sometimes the person is at lunch, and the fix waits too.
---
### After
A deploy starts when the checks pass.
:::

:::columns #three
**Free**: one project.
---
**Team**: ten projects and a shared cache.
---
**Business**: every project, single sign-on and an audit log.
:::

:::columns #four
North
---
East
---
South
---
West
:::

:::columns #wrapmin min=14rem
One
---
Two
---
Three
---
Four
:::

:::columns #nowrap wrap=no gap=none
1
---
2
---
3
:::

:::columns #centred align=center gap=large
Short.
---
A much longer column that has several lines of words in it, so it is tall and the short one has room above and below it to be centred in.
:::

:::columns #capped min=8rem max=10rem justify=center
A
---
B
:::
`;
const COL = 800;

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-columns-"));
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { DhDocument } from "${join(import.meta.dir, "../src/react/index")}";
    import { parse } from "${join(import.meta.dir, "../src/index")}";
    import { buildCss } from "${join(import.meta.dir, "../scripts/build-css")}";
    await Bun.write(${JSON.stringify(join(dir, "body.html"))}, renderToString(React.createElement(DhDocument, { doc: parse(${JSON.stringify(MD)}) })));
    await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: join(import.meta.dir, "..") });
  if (make.exitCode !== 0) throw new Error("the page was not made: " + make.stderr.toString().slice(0, 2000));
  const body = await Bun.file(join(dir, "body.html")).text();
  writeFileSync(join(dir, "page.css"), `body { margin: 0; } main { width: min(${COL}px, 100% - 32px); margin: 0 auto; }`);
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>columns</title><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"></head><body><main>${body}</main></body></html>`);
  const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", css: "text/css" };
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const file = normalize(join(dir, decodeURIComponent(new URL(req.url).pathname).replace(/^\/$/, "/index.html")));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    return new Response(Bun.file(file), { headers: { "Content-Type": TYPES[file.split(".").pop()!] ?? "application/octet-stream" } });
  } });
  const { launch } = await import("../scripts/cdp");
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

type Box = { x: number; y: number; w: number; h: number };
type Seen = Record<"two" | "three" | "four", { box: Box; cols: Box[] }> & { pageScrollsX: boolean };
async function look(w: number, media: "screen" | "print" = "screen"): Promise<Seen> {
  const p = page!;
  await p.viewport(w, 900);
  await p.send("Emulation.setEmulatedMedia", { media, features: [] });
  await p.goto(`http://127.0.0.1:${server!.port}/index.html`);
  await p.sleep(300);
  return p.eval<Seen>(`(() => {
    const r = (e) => { const b = e.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
    const one = (id) => { const el = document.getElementById(id).querySelector(".columns"); return { box: r(el), cols: [...el.querySelectorAll(":scope > .cols > .column")].map(r) }; };
    return { two: one("dh-two"), three: one("dh-three"), four: one("dh-four"), pageScrollsX: document.documentElement.scrollWidth > document.documentElement.clientWidth }; })()`);
}
const rows = (cols: Box[]) => new Set(cols.map((c) => c.y)).size;
const sideBySide = (cols: Box[]) => rows(cols) === 1 && cols.every((c, k) => k === 0 || c.x > cols[k - 1].x + cols[k - 1].w);
const stacked = (box: Box, cols: Box[]) => cols.every((c, k) => c.x === box.x && c.w === box.w && (k === 0 || c.y >= cols[k - 1].y + cols[k - 1].h));

describe.skipIf(!withBrowser)(":::columns in a browser", () => {
  test("1280 px: every set side by side, in order; widths=2:1 gives the first column twice the second", async () => {
    const s = await look(1280);
    for (const k of ["two", "three", "four"] as const) expect(sideBySide(s[k].cols)).toBe(true);
    const [a, b] = s.two.cols;
    expect(Math.abs(a.w / b.w - 2)).toBeLessThan(0.05);
    expect(Math.abs(s.three.cols[0].w - s.three.cols[2].w)).toBeLessThanOrEqual(1);
    expect(s.pageScrollsX).toBe(false);
  });
  test("390 px (a phone): every set stacks in order, full width, the shares dropped; nothing scrolls sideways", async () => {
    const s = await look(390);
    for (const k of ["two", "three", "four"] as const) expect(stacked(s[k].box, s[k].cols)).toBe(true);
    expect(s.pageScrollsX).toBe(false);
  });
  test("700 px: 2 columns stay side by side; 3 and 4 go to 2 a row", async () => {
    const s = await look(700);
    expect(sideBySide(s.two.cols)).toBe(true);
    expect(rows(s.three.cols)).toBe(2);
    expect(rows(s.four.cols)).toBe(2);
    expect(s.four.cols[0].w).toBe(s.four.cols[1].w);
  });
  test("print at a laptop width keeps 2 columns side by side", async () => {
    const s = await look(1000, "print");
    expect(sideBySide(s.two.cols)).toBe(true);
  });

  // 0.11.0 layout words
  const lay = (id: string) => page!.eval<{ box: Box; cols: Box[]; gap: number }>(`(() => { const r = (e) => { const b = e.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
    const el = document.getElementById("dh-${id}").querySelector(".columns"); const g = getComputedStyle(el.querySelector(".cols"));
    return { box: r(el), cols: [...el.querySelectorAll(":scope > .cols > .column")].map(r), gap: parseFloat(g.columnGap) || 0 }; })()`);
  test("min=14rem wraps by itself: 3 a row on a laptop, 2 a row at 700 px, one at 390 px", async () => {
    await look(1280); const l = await lay("wrapmin"); expect(rows(l.cols)).toBe(2); expect(l.cols.filter((c) => c.y === l.cols[0].y).length).toBe(3);
    await look(700); const m = await lay("wrapmin"); expect(rows(m.cols)).toBe(2);
    await look(390); const p = await lay("wrapmin"); expect(stacked(p.box, p.cols)).toBe(true);
  });
  test("wrap=no keeps the columns on one row at 390 px, with no gap (gap=none), and the page does not scroll sideways", async () => {
    const s = await look(390); const n = await lay("nowrap");
    expect(rows(n.cols)).toBe(1); expect(n.cols.every((c, k) => k === 0 || Math.abs(c.x - (n.cols[k - 1].x + n.cols[k - 1].w)) <= 1)).toBe(true); expect(n.gap).toBe(0); expect(s.pageScrollsX).toBe(false);
  });
  test("align=center centres the short column against the tall one; gap=large is wider than the default gap", async () => {
    await look(1280); const c = await lay("centred"); const [a, b] = c.cols;
    expect(Math.abs((a.y + a.h / 2) - (b.y + b.h / 2))).toBeLessThanOrEqual(2);
    expect(c.gap).toBe(56); expect((await lay("two").catch(() => ({ gap: 0 }))).gap).toBeLessThan(56);
  });
  test("max= caps a column and justify=center centres the row", async () => {
    await look(1280); const k = await lay("capped");
    expect(k.cols.every((c) => c.w <= 161)).toBe(true);
    const left = k.cols[0].x - k.box.x, right = k.box.x + k.box.w - (k.cols[1].x + k.cols[1].w);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
  });
});

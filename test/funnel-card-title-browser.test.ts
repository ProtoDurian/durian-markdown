// pass 21g TYPE (mildred's review): the funnel card's title is the stage's name EXACTLY ("Opened the sign-up page", not "sign - up"): the text is the original, and no tabular-figure
// feature widens its hyphen (Inter's tabular set draws the hyphen, colon, comma and full stop wider). Chrome only (real layout through scripts/cdp), like the funnel browser test.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index"; // parsed here (the browser bundle has no Bun YAML); the document travels as data
import { inspectFunnel } from "./funnel-geometry";
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "..");
const ROWS = "data:\n  - [Visited the site, 48200]\n  - [Opened the sign-up page, 19600]\n  - [Created an account, 8700]\n  - [Paid, 1350]\nannotations:\n  - { kind: note, on: Created an account, label: Biggest drop, text: Most people leave at the sign-up form. }\n";
const MD = `# Funnels\n\n\`\`\`chart\nkind: funnel\ntitle: From visit to paid\n${ROWS}\`\`\`\n`;
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-funnel-style-"));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${JSON.stringify(join(root, "node_modules/react"))}; import {createRoot} from ${JSON.stringify(join(root, "node_modules/react-dom/client"))}; import {DhDocument} from ${JSON.stringify(join(root, "src/react/index"))}; createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:${JSON.stringify(parse(MD))}}));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", naming: "[name].[ext]" });
  if (!result.success) throw new Error(result.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}");
  writeFileSync(join(dir, "index.html"), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script src="fixture.js" type="module"></script>');
  writeFileSync(join(dir, "contrast.html"), '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="styles.css"><div class="dh-doc" id="d"><svg id="s" width="100" height="40"></svg></div>');
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) { const path = new URL(req.url).pathname; const name = path === "/" ? "index.html" : path.slice(1); if (!["index.html", "fixture.js", "styles.css", "contrast.html"].includes(name)) return new Response("", { status: 404 }); return new Response(Bun.file(join(dir, name)), { headers: { "Content-Type": name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "text/html" } }); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
const q = <T,>(expr: string) => page!.eval<T>(expr);
const chart = (n: number) => `document.querySelectorAll('.ck')[${n}]`;
async function load(w: number) {
  await page!.viewport(w, 900, w < 480);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 80; i++) { if (await q<boolean>(`document.querySelectorAll('.ck svg').length >= 2`)) break; await page!.sleep(50); }
  await page!.sleep(500);
}
const pressed = (n: number) => q<string>(`[...${chart(n)}.querySelectorAll('[data-dh-slot="funnel-style"] button')].map(b => b.textContent + ':' + b.getAttribute('aria-pressed')).join(' ')`);
const bar = (n: number) => q<string>(`${chart(n)}.querySelector('[data-key="stage:1"]').getAttribute('d')`);
const centred = (d: string) => { const v = d.match(/-?\d+\.?\d*/g)!.map(Number); return { mid: (v[0] + v[2]) / 2, left: v[0], top: v[1], h: v[4] - v[1] }; };

test.skipIf(!enabled)("the card title equals the stage name exactly, and its hyphen is the ordinary width", async () => {
  await load(1378);
  await q(`document.querySelector('[data-hit="stage:1"]').click()`); await page!.sleep(900);
  const r = await q<{ found: boolean; text: string; tab: string; w: number; ref: number; stage: string }>(`(() => {
    const pop = document.querySelector('.dh-pop:not(.dh-pop-ghost)'); const all = pop ? [...pop.querySelectorAll('*')] : [];
    const el = all.find((e) => e.children.length === 0 && (e.textContent || '').includes('sign-up'));
    if (!el) return { found: false, text: '', tab: '', w: 0, ref: 0, stage: '' };
    const cs = getComputedStyle(el), s = document.createElement('span');
    s.style.cssText = 'position:absolute;white-space:pre;visibility:hidden;font:' + cs.font + ';letter-spacing:' + cs.letterSpacing + ';font-variant-numeric:normal'; s.textContent = 'sign-up'; el.parentElement.appendChild(s);
    const range = document.createRange(), tn = el.firstChild, at = (el.textContent || '').indexOf('sign-up'); range.setStart(tn, at); range.setEnd(tn, at + 7);
    const out = { found: true, text: el.textContent || '', tab: cs.fontVariantNumeric, w: range.getBoundingClientRect().width, ref: s.getBoundingClientRect().width, stage: document.querySelector('[data-key="stage:1:name"]')?.textContent || '' }; s.remove(); return out; })()`);
  expect(r.found).toBe(true);
  expect(r.text.trim()).toBe("Opened the sign-up page"); // the original text, whole
  expect(r.tab).not.toContain("tabular"); // words are not tabular: the hyphen keeps its width
  expect(Math.abs(r.w - r.ref)).toBeLessThan(0.6); // "sign-up" in the card is as wide as in an ordinary run
  expect(r.stage === "Opened the sign-up page" || (r.stage.endsWith("…") && "Opened the sign-up page".startsWith(r.stage.slice(0, -1)))).toBe(true);
}, 60000);

// the note's popup (the ios390-dark "before" shot has it open) still opens on this build, with its text exactly as written
for (const w of [390, 1378]) test.skipIf(!enabled)(`at ${w}: the note pin opens its popup with the note's text exactly`, async () => {
  await load(w);
  await q(`document.querySelector('[data-hit="ann:0"]').click()`); await page!.sleep(900);
  const text = await q<string>(`(document.querySelector('.dh-pop:not(.dh-pop-ghost)') || {}).textContent || ''`);
  expect(text).toContain("Most people leave at the sign-up form.");
  expect(text).toContain("Biggest drop");
}, 60000);

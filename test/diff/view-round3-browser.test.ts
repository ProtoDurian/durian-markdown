// Pass 22 round 3 (picture reviews): (A) a stacked diagram in unified keeps its frame and accent and its caption whole on a phone;
// (B) the document diff's Raw view starts wrapped at every width; (C) front matter and code blocks in a narrow split column are
// never cut: they wrap or scroll inside their own box. Chromium Android emulation at 360, 375, 390, 412; WebKit iPhone emulation with DH_PLAYWRIGHT.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../../scripts/build-css";
import { launch, type Page } from "../../scripts/cdp";
import { diffDocuments } from "../../src/diff";
import { sample } from "./samples";
import { renderDiffHtml } from "../../src/diff/view-index";

// (D) a front matter edit that is only white space, with unchanged paragraphs around it so the view folds them
const para = (n: number) => Array.from({ length: n }, (_, i) => `Paragraph ${i + 1} stays the same.`).join("\n\n");
const WS_OLD = `---\ntitle: Notes\ntags:\n  - one\n  - two\n---\n\n${para(8)}\n\nOne  spaced line.\n\n${para(8)}\n`;
const WS_NEW = WS_OLD.replace("  - one\n  - two", "  * one\n  * two").replace("One  spaced line.", "One spaced line.");
// (I) a heading in a narrow split cell: "Team handbook" must not break inside a word
const HB_OLD = `# Team handbook\n\nWelcome to the team.\n\n## Documentation and onboarding\n\nRead the guide.\n`;
const HB_NEW = `# Team handbook\n\nWelcome to the whole team.\n\n## Documentation and onboarding\n\nRead the new guide.\n`;
// (H) two changes with exactly one hidden line between their contexts
const LINES = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`);
const G_OLD = LINES.join("\n") + "\n", G_NEW = LINES.map((l, i) => (i === 4 ? "line five" : i === 12 ? "line thirteen" : l)).join("\n") + "\n";

setDefaultTimeout(240000);
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "../..");
const PW = process.env.DH_PLAYWRIGHT ?? "";
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-diff-r3-"));
  const J = (p: string) => JSON.stringify(join(root, p));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import { createRoot } from ${J("node_modules/react-dom/client")};
import { renderDiff } from ${J("src/diff/view-index")};
const q = new URLSearchParams(location.search);
const model = await (await fetch("/m-" + q.get("s") + ".json")).json();
const o: any = { idPrefix: "t-", identifierPrefix: "t-", view: q.get("view") || undefined, modeToggle: true };
if (q.get("mode")) o.mode = q.get("mode");
createRoot(document.getElementById("app")!).render(renderDiff(model, o));`);
  const r = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", splitting: true, naming: "[name].[ext]" });
  if (!r.success) throw new Error(r.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody{margin:0;padding:8px 0} main{width:min(1240px,100% - 16px);margin:auto}");
  const shell = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app" class="dh-doc"></main><script src="fixture.js" type="module"></script>`;
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const p = new URL(req.url).pathname.slice(1);
    if (/^[\w.-]+\.(js|css)$/.test(p)) return new Response(Bun.file(join(dir, p)), { headers: { "Content-Type": p.endsWith(".js") ? "text/javascript" : "text/css" } });
    const m = /^m-([\w-]+)\.json$/.exec(p);
    if (m && m[1] === "hb") return Response.json(diffDocuments(HB_OLD, HB_NEW));
    if (m && m[1] === "ws") return Response.json(diffDocuments(WS_OLD, WS_NEW));
    if (m) { const s = sample(m[1]); return Response.json(diffDocuments(s.old, s.new)); }
    return new Response(shell, { headers: { "Content-Type": "text/html" } });
  } });
  page = await launch();
}, 120000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const url = (name: string, query: string) => `http://127.0.0.1:${server!.port}/x?s=${name}&${query}`;
const WIDTHS = [360, 375, 390, 412];
/** (A) every scene stays inside its cell; the stacked cell keeps its accent edge; the caption is whole (not clipped by an ancestor) */
const CHECK_A = `(() => {
  const bad = [], vis = (e) => e.getClientRects().length > 0;
  const stacked = [...document.querySelectorAll('.dh-diff .dh-cell')].filter((c) => vis(c) && c.querySelector('.scn'));
  if (!stacked.length) bad.push('no cell with a scene');
  for (const c of stacked) {
    const cr = c.getBoundingClientRect();
    for (const s of c.querySelectorAll('.scn')) { const r = s.getBoundingClientRect(); if (r.left < cr.left - 1 || r.right > cr.right + 1) bad.push('scene ' + Math.round(r.left - cr.left) + ' / ' + Math.round(r.right - cr.right) + ' px out of its cell'); }
    const row = c.closest('.dh-row'), cs = getComputedStyle(c);
    const edge = Math.max(parseFloat(cs.borderLeftWidth) || 0, parseFloat(getComputedStyle(row).borderLeftWidth) || 0);
    const shadow = cs.boxShadow !== 'none' || getComputedStyle(row).boxShadow !== 'none' || cs.backgroundImage !== 'none';
    if (edge < 2 && !shadow) bad.push('no accent edge on the stacked cell');
    for (const cap of c.querySelectorAll('figcaption, .scn-cap, .dh-caption')) { const r = cap.getBoundingClientRect(); if (vis(cap) && (r.left < cr.left - 1 || r.right > cr.right + 1)) bad.push('caption cut: ' + cap.textContent.slice(0, 20)); }
  }
  return [...new Set(bad)].join(' | ');
})()`;
/** (C) nothing in a cell is cut at its edge: an element with overflow hidden or clip must not hide content sideways */
const CHECK_C = `(() => {
  const bad = [], vis = (e) => e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0;
  for (const e of document.querySelectorAll('.dh-diff .dh-cell *')) {
    if (!vis(e) || e.classList.contains('dh-sr')) continue;   // dh-sr: the visually hidden added / removed words
    const ox = getComputedStyle(e).overflowX;
    if ((ox === 'hidden' || ox === 'clip') && e.scrollWidth > e.clientWidth + 1) bad.push(e.tagName.toLowerCase() + '.' + String(e.className).slice(0, 30) + ' ' + e.scrollWidth + ' vs ' + e.clientWidth + ' "' + (e.textContent || '').trim().slice(0, 24) + '"');
  }
  for (const pre of document.querySelectorAll('.dh-diff .dh-cell .ch-pre')) if (vis(pre) && pre.scrollWidth > pre.clientWidth + 1) bad.push('code box does not wrap: ' + (pre.textContent || '').trim().slice(0, 24) + ' ' + pre.scrollWidth + ' vs ' + pre.clientWidth);
  for (const pre of document.querySelectorAll('.dh-diff .dh-cell pre')) if (vis(pre)) { const ox = getComputedStyle(pre).overflowX; if (pre.scrollWidth > pre.clientWidth + 1 && ox !== 'auto' && ox !== 'scroll') bad.push('pre cut: ' + (pre.textContent || '').trim().slice(0, 24)); }
  return [...new Set(bad)].slice(0, 5).join(' | ');
})()`;
/** (B) Raw: wrapped from the start, nothing scrolls inside the diff body, the long changed line is whole */
const CHECK_B = `(() => {
  const d = document.querySelector('.dh-rawview .diff'), bad = [];
  if (!d) return 'no raw diff';
  if (d.dataset.wrap !== 'on') bad.push('wrap is ' + d.dataset.wrap);
  const b = d.querySelector('.diff-body') || d;
  if (b.scrollWidth > b.clientWidth + 1) bad.push('body scrolls sideways ' + b.scrollWidth + ' vs ' + b.clientWidth);
  return bad.join(' | ');
})()`;
async function open(w: number, name: string, query: string) {
  await page!.viewport(w, 844, true);
  await page!.goto(url(name, query));
  for (let i = 0; i < 100 && !(await page!.eval<boolean>(`!!document.querySelector('.dh-diff .dh-bar') && document.fonts.status === 'loaded'`)); i++) await page!.sleep(100);
  await page!.sleep(700);
}

describe.skipIf(!enabled)("round 3, Chromium Android emulation", () => {
  for (const w of WIDTHS) {
    test(`${w} px (A): the stacked diagram in Rendered unified keeps its frame, accent and caption`, async () => {
      await open(w, "diagram-change", "view=rendered&mode=unified");
      expect(await page!.eval<string>(CHECK_A)).toBe("");
      await open(w, "diagram-change", "view=rendered");   // automatic: unified on a phone
      expect(await page!.eval<string>(CHECK_A)).toBe("");
    });
    test(`${w} px (B): the document diff's Raw view starts wrapped, unified and split`, async () => {
      for (const name of ["prose-edit", "list-reorder"]) for (const mode of ["unified", "split", ""]) {
        await open(w, name, `view=raw${mode ? "&mode=" + mode : ""}`);
        expect(await page!.eval<string>(CHECK_B), `${name} ${mode || "auto"}`).toBe("");
      }
    });
    test(`${w} px (C): front matter and code in a narrow split column are not cut`, async () => {
      for (const name of ["prose-edit", "code-change", "table-row"]) for (const mode of ["split", "unified"]) {
        await open(w, name, `view=rendered&mode=${mode}`);
        expect(await page!.eval<string>(CHECK_C), `${name} ${mode}`).toBe("");
      }
    });
  }
});

/** a word of a heading that lies on two lines */
const CHECK_I = `(() => {
  const bad = [], seen = [];
  for (const h of document.querySelectorAll('.dh-diff .dh-cell :is(h1, h2, h3, h4)')) {
    if (h.getClientRects().length === 0) continue;
    const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) for (const m of n.textContent.matchAll(/\\S+/g)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const lines = new Set([...r.getClientRects()].map((q) => Math.round(q.top)));
      seen.push(m[0] + ':' + getComputedStyle(h).fontSize);
      if (lines.size > 1) bad.push('"' + m[0] + '" split across lines in ' + h.tagName);
    }
  }
  if (!seen.length) bad.push('no heading seen');
  return [...new Set(bad)].join(' | ');
})()`;
describe.skipIf(!enabled)("(I) headings in a narrow split cell keep their words whole", () => {
  for (const w of [...WIDTHS, 430, 640, 667]) test(`${w} px`, async () => {
    for (const name of ["hb", "moved-section"]) {
      await open(w, name, "view=rendered&mode=split");
      expect(await page!.eval<string>(CHECK_I), name).toBe("");
    }
  });
});

/** what the reader sees: is the pressed layout the one drawn, and is the note true */
const CHECK_J = `(() => {
  const d = document.querySelector('.dh-diff'), bad = [];
  const vis = (e) => !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0;
  const row = [...d.querySelectorAll('.dh-rendered .dh-row.dh-op-changed, .dh-rendered .dh-row')].find((r) => r.children.length === 2 && vis(r) && [...r.children].every(vis));
  if (!row) return 'no two-cell row: rows ' + d.querySelectorAll('.dh-rendered .dh-row').length + ' view ' + d.dataset.view + ' mode ' + d.dataset.mode + ' cells ' + [...d.querySelectorAll('.dh-rendered .dh-row')].slice(0, 4).map((r) => r.children.length + (vis(r) ? 'v' : 'h')).join(',');
  const [a, b] = [...row.children].map((c) => c.getBoundingClientRect());
  const two = b.left >= a.right - 1 && Math.abs(a.top - b.top) < 2;
  const pressedSplit = document.querySelector('[data-dh-act="mode:split"]').getAttribute('aria-pressed') === 'true';
  const note = vis(d.querySelector('.dh-narrow-note'));
  if (pressedSplit !== two) bad.push('Split ' + (pressedSplit ? 'pressed' : 'not pressed') + ' but ' + (two ? 'two columns' : 'one column') + ' (view ' + d.getBoundingClientRect().width + ' px, want ' + d.dataset.want + ', mode ' + d.dataset.mode + ')');
  if (note && two) bad.push('narrow note shown with two columns (' + d.getBoundingClientRect().width + ' px)');
  return bad.join(' | ');
})()`;
describe.skipIf(!enabled)("(J) the CSS fallback and the script agree at every width from 700 to 800 px", () => {
  test("automatic layout: what is pressed is what is drawn; a chosen Split is two columns", async () => {
    await open(1280, "prose-edit", "view=rendered");
    const fails: string[] = [];
    for (let w = 700; w <= 800; w++) {
      await page!.eval(`document.getElementById('app').style.width = '${w}px'`);
      await page!.sleep(80);
      const r = await page!.eval<string>(CHECK_J);
      if (r) fails.push(`${w}: ${r}`);
    }
    expect(fails.slice(0, 6)).toEqual([]);
    await open(1280, "prose-edit", "view=rendered&mode=split");
    for (let w = 700; w <= 800; w += 10) {
      await page!.eval(`document.getElementById('app').style.width = '${w}px'`);
      await page!.sleep(80);
      expect(await page!.eval<string>(CHECK_J), `chosen Split at ${w}`).toBe("");
      expect(await page!.eval<boolean>(`document.querySelector('.dh-diff').dataset.mode === 'split'`)).toBe(true);
    }
  });
});

describe("(H) the raw fold says one line, not 1 lines", () => {
  test("a gap of one hidden line is singular, more are plural", async () => {
    const html = await renderDiffHtml(diffDocuments(G_OLD, G_NEW), { view: "raw", idPrefix: "h-", identifierPrefix: "h-" });
    expect(html).toMatch(/… 1 line(?![s\w])/);
    expect(html).not.toContain("… 1 lines");
  });
});

describe.skipIf(!enabled)("(D) White space on: a fold's state, chevron, aria-expanded and what shows agree", () => {
  test("the fold that holds the white-space changes is open while the toggle is on, and closes when it is off", async () => {
    await open(390, "ws", "view=rendered&mode=unified");
    const state = () => page!.eval<{ open: string[]; expanded: string[]; shown: number[] }>(`(() => { const g = [...document.querySelectorAll('.dh-gap')]; return { open: g.map((x) => x.dataset.open), expanded: g.map((x) => x.querySelector('.dh-gap-btn').getAttribute('aria-expanded')), shown: g.map((x) => x.querySelector('.dh-gap-body').getClientRects().length > 0 ? x.querySelectorAll('.dh-gap-body > .dh-row').length : 0) }; })()`);
    const off = await state();
    expect(off.open.every((o) => o === "0"), "closed with White space off").toBe(true);
    expect(off.shown.every((n) => n === 0)).toBe(true);
    await page!.eval(`document.querySelector('[data-dh-act="ws"]').click()`); await page!.sleep(400);
    const on = await state();
    for (let i = 0; i < on.open.length; i++) {
      expect(on.shown[i] > 0, `fold ${i} shows rows`).toBe(on.open[i] === "1");   // what shows agrees with data-open
      expect(on.expanded[i], `fold ${i} aria-expanded`).toBe(on.open[i] === "1" ? "true" : "false");
    }
    expect(on.open.includes("1"), "the fold with the white-space rows is open").toBe(true);
    await page!.eval(`document.querySelector('[data-dh-act="ws"]').click()`); await page!.sleep(400);
    expect((await state()).open.every((o) => o === "0"), "closed again with White space off").toBe(true);
  });
});

describe.skipIf(!enabled || !PW)("round 3, WebKit iPhone emulation", () => {
  test("390 px: A, B and C", async () => {
    const { webkit, devices } = await import(join(PW, "node_modules/playwright"));
    const b = await webkit.launch();
    try {
      const p = await (await b.newContext({ ...devices["iPhone 15"], viewport: { width: 390, height: 844 } })).newPage();
      const go = async (name: string, query: string) => { await p.goto(url(name, query)); await p.waitForSelector(".dh-diff .dh-bar", { timeout: 60000 }); await p.waitForTimeout(800); };
      await go("diagram-change", "view=rendered&mode=unified"); expect(await p.evaluate(CHECK_A), "A").toBe("");
      for (const mode of ["unified", "split"]) { await go("prose-edit", `view=raw&mode=${mode}`); expect(await p.evaluate(CHECK_B), "B " + mode).toBe(""); }
      for (const mode of ["split", "unified"]) { await go("prose-edit", `view=rendered&mode=${mode}`); expect(await p.evaluate(CHECK_C), "C " + mode).toBe(""); }
    } finally { await b.close(); }
  });

  test("844x390 landscape: what is pressed is what is drawn at the widths around 768", async () => {
    const { webkit, devices } = await import(join(PW, "node_modules/playwright"));
    const b = await webkit.launch();
    try {
      const p = await (await b.newContext({ ...devices["iPhone 15"], viewport: { width: 844, height: 390 } })).newPage();
      await p.goto(url("prose-edit", "view=rendered")); await p.waitForSelector(".dh-diff .dh-bar", { timeout: 60000 }); await p.waitForTimeout(800);
      const fails: string[] = [];
      for (let w = 750; w <= 790; w++) { await p.evaluate(`document.getElementById('app').style.width = '${w}px'`); await p.waitForTimeout(250); const r = await p.evaluate(CHECK_J); if (r) fails.push(`${w}: ${r}`); }
      expect(fails.slice(0, 4)).toEqual([]);
    } finally { await b.close(); }
  });
});

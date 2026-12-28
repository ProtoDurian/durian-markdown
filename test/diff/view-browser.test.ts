// The diff view in Chromium (desktop 1280, Chromium Android emulation 390), light and dark, the three ways a host draws it:
// a: React (renderDiff, createRoot); b: static HTML + hydrate() with no React; c: static HTML + hydrateReact().
// The model is hand-built from the contract (view-fixtures.ts). Run: DH_CDP_TEST=0 skips it; it needs google-chrome.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../../scripts/build-css";
import { launch, type Page } from "../../scripts/cdp";
import { renderDiffHtml } from "../../src/diff/view-index";
import { buildModel, blocksOf, type PlanRow } from "./view-fixtures";
import { parse } from "../../src/index";
import { diffDocuments } from "../../src/diff";
import { sample, SAMPLE_NAMES } from "./samples";

setDefaultTimeout(90000);
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "../..");
const SHOTS = process.env.DH_VIEW_SHOTS ?? "";   // a folder: keep a few pictures there

const ANIM = (() => { const t = readFileSync(join(root, "fixtures/format/48-animation-binary-search-tree-insert.dh.md"), "utf8"); return t.match(/^```animation[^\n]*\n[\s\S]*?^```$/m)![0]; })();
const ANIM2 = ANIM.replace(/@step ([^\n]*)/, "@step $1 (revised)");
const paras = (n: number) => Array.from({ length: n }, (_, i) => `Unchanged paragraph number ${i}.`).join("\n\n");
const OLD = `# Release notes\n\nThe server starts on port 8080 and logs to the console.\n\n${paras(8)}\n\nA line with  two spaces.\n\n${ANIM}\n\n| name | value |\n| --- | --- |\n| port | 8080 |\n| host | localhost |\n\n\`\`\`ts\nconst port = 8080;\nconst host = "localhost";\n\`\`\`\n\nA paragraph that moves down.\n\nA paragraph written\nover two source lines\nfor the selection test.\n\n${paras(6)}\n\nThe end.\n`;
const NEW = `# Release notes\n\nThe server starts on port 9090 and logs to a file.\n\n${paras(8)}\n\nA line with two spaces.\n\n${ANIM2}\n\n| name | value |\n| --- | --- |\n| port | 9090 |\n| host | localhost |\n\n\`\`\`ts\nconst port = 9090;\nconst host = "0.0.0.0";\n\`\`\`\n\nA paragraph written\nover two source lines\nfor the selection test.\n\nA paragraph that moves down.\n\n${paras(6)}\n\nThe end.\n`;
function plan(): PlanRow[] {
  const o = blocksOf(parse(OLD), "old"), n = blocksOf(parse(NEW), "new");
  const p: PlanRow[] = [];
  const take = (kind: string, from: number) => o.findIndex((b, i) => i >= from && b.kind === kind);
  void take;
  // heading, changed paragraph, 8 same, ws paragraph, animation (stacked), table, code, then the moved pair and the rest
  let i = 0;
  p.push({ op: "same", o: i, n: i }); i++;
  p.push({ op: "changed", o: i, n: i }); i++;
  for (let k = 0; k < 8; k++, i++) p.push({ op: "same", o: i, n: i });
  p.push({ op: "changed", o: i, n: i, ws: true }); i++;
  p.push({ op: "stacked", o: i, n: i }); i++;
  p.push({ op: "changed", o: i, n: i }); i++;   // table
  p.push({ op: "changed", o: i, n: i }); i++;   // code
  // old: moves-down paragraph (i), two-line paragraph (i+1); new: two-line (i), moves-down (i+1)
  p.push({ op: "same", o: i + 1, n: i });
  p.push({ op: "moved", o: i, n: i + 1 });
  i += 2;
  for (let k = 0; k < 7; k++, i++) p.push({ op: "same", o: i, n: i });
  expect(o.length).toBe(n.length);
  return p;
}
const MODEL = buildModel(OLD, NEW, plan());
const OPTS = { mode: "split" as const, idPrefix: "t-", identifierPrefix: "t-" };

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-diff-view-"));
  const J = (p: string) => JSON.stringify(join(root, p));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${J("node_modules/react")}; import { createRoot } from ${J("node_modules/react-dom/client")};
import { renderDiff, hydrate, hydrateReact, lineForSelection } from ${J("src/diff/view-index")};
const model = ${JSON.stringify(MODEL)}; const opts = ${JSON.stringify(OPTS)};
const mode = location.pathname.slice(1, 2); const q = new URLSearchParams(location.search); const pth = location.pathname.slice(1);
const o: any = { ...opts, mode: q.get("mode") || opts.mode, ...(q.get("raw") ? { view: "raw" } : {}) }; if (q.get("mode") === "auto") delete o.mode;
(window as any).lineForSelection = lineForSelection;
if (pth.startsWith("sc-")) { (async () => { const mdl = await (await fetch("/m-" + pth.slice(3) + ".json")).json(); await hydrateReact(document.getElementById("app")!, mdl, o as any); (window as any).hydrated = true; })(); }
else if (mode === "a") createRoot(document.getElementById("app")!).render(renderDiff(model as any, o as any));
else if (mode === "b" || mode === "s") hydrate(document.getElementById("app")!);
else hydrateReact(document.getElementById("app")!, model as any, o as any).then(() => ((window as any).hydrated = true));`);
  const r = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", splitting: true, naming: "[name].[ext]" });   // splitting: the dynamic import of react-dom/client is its own chunk, as in a host's build
  if (!r.success) throw new Error(r.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody{margin:0;padding:8px 0;background:var(--bg,#fff)} main{width:min(1240px,100% - 16px);margin:auto}");
  const shell = (inner: string) => `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app" class="dh-doc">${inner}</main><script src="fixture.js" type="module"></script>`;
  const stat = async (mode: string, raw?: boolean) => await renderDiffHtml(MODEL, { ...OPTS, ...(mode === "auto" ? { mode: undefined } : { mode: mode as any }), ...(raw ? { view: "raw" as const } : {}) });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const u = new URL(req.url), p = u.pathname.slice(1);
    if (/^[\w.-]+\.(js|css)$/.test(p) && (await Bun.file(join(dir, p)).exists())) return new Response(Bun.file(join(dir, p)), { headers: { "Content-Type": p.endsWith(".js") ? "text/javascript" : "text/css" } });
    const m = u.searchParams.get("mode") || "split", raw = !!u.searchParams.get("raw"); const sm = (mm: string) => (mm === "auto" ? {} : { mode: mm as any });
    if (p === "a") return new Response(shell(""), { headers: { "Content-Type": "text/html" } });
    if (p.startsWith("m-")) { const s = sample(p.slice(2, -5)); return new Response(JSON.stringify(diffDocuments(s.old, s.new)), { headers: { "Content-Type": "application/json" } }); }
    if (p.startsWith("sc-")) { const s = sample(p.slice(3)); return new Response(shell(await renderDiffHtml(diffDocuments(s.old, s.new), { ...OPTS, mode: undefined, ...sm(m) })), { headers: { "Content-Type": "text/html" } }); }
    if (p.startsWith("s-")) { const s = sample(p.slice(2)); return new Response(shell(await renderDiffHtml(diffDocuments(s.old, s.new), { ...OPTS, mode: undefined, ...sm(m) })), { headers: { "Content-Type": "text/html" } }); }
    if (p === "b" || p === "c") return new Response(shell(await stat(m, raw)), { headers: { "Content-Type": "text/html" } });
    return new Response("", { status: 404 });
  } });
  page = await launch();
}, 120000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

async function open(path: string, w: number, mobile = false, dark = false, query = "") {
  await page!.viewport(w, mobile ? 844 : 900, mobile);
  await page!.dark(dark);
  await page!.goto(`http://127.0.0.1:${server!.port}/${path}${query}`);
  for (let i = 0; i < 100; i++) {
    const ok = await page!.eval<boolean>(path === "c" || path.startsWith("sc-") ? `!!window.hydrated && !!document.querySelector(".dh-diff[data-mode]")` : path === "b" || path.startsWith("s-") ? `!!document.querySelector(".dh-diff[data-hydrated]")` : `!!document.querySelector(".dh-diff")`);
    if (ok) { await page!.sleep(500); return; }
    await page!.sleep(100);
  }
  throw new Error("the diff did not draw: " + path);
}
const ev = <T>(s: string) => page!.eval<T>(s);
const rect = (sel: string, nth = 0) => ev<{ x: number; y: number; w: number; h: number; vis: boolean }>(`(()=>{const e=document.querySelectorAll(${JSON.stringify(sel)})[${nth}];if(!e)throw Error('missing '+${JSON.stringify(sel)});const r=e.getBoundingClientRect();const cs=getComputedStyle(e);return {x:r.x,y:r.y,w:r.width,h:r.height,vis:r.width>0&&r.height>0&&cs.display!=='none'&&cs.visibility!=='hidden'}})()`);
async function click(sel: string, nth = 0) { await ev(`document.querySelectorAll(${JSON.stringify(sel)})[${nth}].scrollIntoView({block:'center'})`); const r = await rect(sel, nth); await page!.mouse("mousePressed", r.x + r.w / 2, r.y + r.h / 2, "left", 1); await page!.mouse("mouseReleased", r.x + r.w / 2, r.y + r.h / 2, "left", 0); await page!.sleep(250); }
const noSideScroll = () => ev<boolean>(`document.documentElement.scrollWidth <= innerWidth + 1`);
const dupIds = () => ev<string[]>(`(()=>{const c={};for(const e of document.querySelectorAll('[id]'))c[e.id]=(c[e.id]||0)+1;return Object.keys(c).filter(k=>c[k]>1)})()`);

describe.skipIf(!enabled)("diff view in Chromium", () => {
  test("desktop 1280: split is one grid row of two cells, side by side with equal heights", async () => {
    for (const path of ["a", "b", "c"]) {
      await open(path, 1280);
      expect(await ev<string>(`document.querySelector('.dh-diff').dataset.mode`)).toBe("split");
      const pairs = await ev<{ same: boolean; side: boolean; n: number }[]>(`[...document.querySelectorAll('.dh-row')].filter(r=>!r.closest('.dh-gap[data-open="0"]')&&r.querySelectorAll(':scope > .dh-cell').length===2&&!r.classList.contains('dh-stacked')).map(r=>{const [a,b]=[...r.children].map(c=>c.getBoundingClientRect());return {same:Math.abs(a.top-b.top)<1&&Math.abs(a.height-b.height)<1,side:b.left>=a.right-1,n:1}})`);
      expect(pairs.length, path).toBeGreaterThan(3);
      for (const p of pairs) { expect(p.same, path).toBe(true); expect(p.side, path).toBe(true); }
      expect(await noSideScroll(), path).toBe(true);
    }
  });
  test("the changed words are marked inside the paragraph, and a changed part is old above new with two accents", async () => {
    await open("a", 1000);   // 21g: from 1024 px of the diff a changed part is side by side (view-pair-browser.test.ts); under it, old above new
    expect(await ev<string[]>(`[...document.querySelectorAll('del.dh-del')].map(e=>e.textContent.replace(/^removed: /,'')).slice(0,3)`)).toContain("8080");
    const st = await ev<{ old: number; neu: number; oldCol: string; newCol: string }>(`(()=>{const r=document.querySelector('.dh-op-stacked');const [a,b]=[...r.children];return {old:a.getBoundingClientRect().top,neu:b.getBoundingClientRect().top,oldCol:getComputedStyle(a).boxShadow,newCol:getComputedStyle(b).boxShadow}})()`);
    expect(st.old).toBeLessThan(st.neu);
    expect(st.oldCol).not.toBe(st.newCol);
    // two copies of the animation, each its own instance: no id repeats on the page
    expect(await ev<number>(`document.querySelectorAll('.dh-op-stacked [data-dh-part="animation"], .dh-op-stacked .part-animation').length`)).toBeGreaterThanOrEqual(2);
    expect(await dupIds()).toEqual([]);
  });
  test("unchanged runs are folded; the button opens them with a click and with the keyboard", async () => {
    for (const path of ["b", "a", "c"]) {
      await open(path, 1280);
      const n = await ev<number>(`document.querySelectorAll('.dh-gap-btn').length`);
      expect(n, path).toBeGreaterThanOrEqual(2);
      expect((await rect(".dh-gap-body")).vis, path).toBe(false);
      await click(".dh-gap-btn");
      expect(await ev<string>(`document.querySelector('.dh-gap-btn').getAttribute('aria-expanded')`), path).toBe("true");
      expect((await rect(".dh-gap-body")).vis, path).toBe(true);
      await ev(`document.querySelectorAll('.dh-gap-btn')[1].focus()`);
      await page!.key(" ", "Space", 32);
      await page!.sleep(250);
      expect(await ev<string>(`document.querySelectorAll('.dh-gap-btn')[1].getAttribute('aria-expanded')`), path).toBe("true");
      await click(".dh-gap-btn");   // and closes again
      expect((await rect(".dh-gap-body")).vis, path).toBe(false);
    }
  });
  test("the white space toggle shows the hidden change", async () => {
    for (const path of ["b", "a", "c"]) {
      await open(path, 1280);
      expect((await rect(".dh-ws-btn")).vis).toBe(true);
      const before = await ev<boolean>(`!!document.querySelector('.dh-row.dh-ws')&&getComputedStyle(document.querySelector('.dh-row.dh-ws')).boxShadow!=='none'`);
      expect(before, path).toBe(false);
      await click(".dh-ws-btn");
      expect(await ev<string>(`document.querySelector('.dh-diff').dataset.ws`), path).toBe("on");
      expect(await ev<string>(`document.querySelector('.dh-ws-btn').getAttribute('aria-pressed')`), path).toBe("true");
      expect(await ev<boolean>(`getComputedStyle(document.querySelector('.dh-row.dh-ws')).boxShadow!=='none'`), path).toBe(true);
    }
  });
  test("Raw shows the ordinary line diff with the source line of every row, Rendered brings it back", async () => {
    for (const path of ["b", "a", "c"]) {
      await open(path, 1280);
      expect((await rect(".dh-rawview")).vis, path).toBe(false);
      await click('[data-dh-act="view:raw"]');
      expect((await rect(".dh-rawview")).vis, path).toBe(true);
      expect((await rect(".dh-rendered")).vis, path).toBe(false);
      expect(await ev<number>(`document.querySelectorAll('.dh-rawview tr[data-src-new], .dh-rawview tr[data-src-old]').length`), path).toBeGreaterThan(5);
      await click('[data-dh-act="view:rendered"]');
      expect((await rect(".dh-rendered")).vis, path).toBe(true);
    }
  });
  test("React: the Split / Unified buttons switch the layout", async () => {
    await open("a", 1280);
    await click('[data-dh-act="mode:unified"]');
    expect(await ev<string>(`document.querySelector('.dh-diff').dataset.mode`)).toBe("unified");
    expect(await ev<number>(`document.querySelectorAll('.dh-op-added .dh-cell').length`)).toBe(0);
    await click('[data-dh-act="mode:split"]');
    expect(await ev<string>(`document.querySelector('.dh-diff').dataset.mode`)).toBe("split");
  });
  test("a moved block's badge links to the other place", async () => {
    await open("b", 1280);
    expect(await ev<string[]>(`[...document.querySelectorAll('.dh-badge')].map(a=>a.textContent)`)).toEqual([expect.stringMatching(/^Moved to/), expect.stringMatching(/^Moved from/)]);
    const target = await ev<string>(`document.querySelector('.dh-badge').getAttribute('href').slice(1)`);
    expect(await ev<boolean>(`!!document.getElementById(${JSON.stringify(target)})`)).toBe(true);
  });
  test("a selection in prose maps to a source line, narrowed to the exact line of a multi-line paragraph", async () => {
    await open("a", 1280);
    const got = await ev<any>(`(()=>{const cell=[...document.querySelectorAll('.dh-cell[data-side="new"]')].find(c=>c.textContent.includes('over two source lines'));const p=cell.querySelector('p');const txt=[...p.childNodes].find(n=>n.nodeType===3&&n.textContent.includes('over two'));const r=document.createRange();const at=txt.textContent.indexOf('over two')+2;r.setStart(txt,at);r.setEnd(txt,at+3);return {sel:window.lineForSelection(r),src:cell.dataset.srcNew}})()`);
    const [a] = got.src.split("-").map(Number);
    expect(got.sel.side).toBe("new");
    expect(got.sel.line).toBe(a + 1);
    const first = await ev<any>(`(()=>{const cell=[...document.querySelectorAll('.dh-cell[data-side="new"]')].find(c=>c.textContent.includes('A paragraph written'));const p=cell.querySelector('p');const t=p.firstChild;const r=document.createRange();r.setStart(t,3);r.setEnd(t,5);return window.lineForSelection(r)})()`);
    expect(first.line).toBe(a);
    // a selection inside a removed word is on the old side
    const del = await ev<any>(`(()=>{const d=document.querySelector('del.dh-del');const t=[...d.childNodes].pop();const r=document.createRange();r.setStart(t,0);r.setEnd(t,2);return window.lineForSelection(r)})()`);
    expect(del.side).toBe("old");
    // a code line carries its own line
    const code = await ev<any>(`(()=>{const tr=document.querySelector('tr.dh-cl[data-src-new]');const t=tr.querySelector('.dh-t');const r=document.createRange();r.selectNodeContents(t);return {sel:window.lineForSelection(r),want:tr.dataset.srcNew}})()`);
    expect(String(code.sel.line)).toBe(code.want.split("-")[0]);
  });
  test("phone, Chromium Android emulation 390: with no layout chosen split is one column, no side scroll, a note says so; light and dark", async () => {
    for (const dark of [false, true]) {
      for (const path of ["a", "b", "c"]) {
        await open(path, 390, true, dark, "?mode=auto");
        expect(await noSideScroll(), `${path} ${dark}`).toBe(true);
        const row = await ev<{ same: boolean; stacked: boolean }>(`(()=>{const r=document.querySelector('.dh-op-changed');const [a,b]=[...r.children].map(c=>c.getBoundingClientRect());return {same:Math.abs(a.left-b.left)<1,stacked:b.top>=a.bottom-1}})()`);
        expect(row.same && row.stacked, `${path} ${dark}`).toBe(true);
        expect((await rect(".dh-narrow-note")).vis, `${path} ${dark}`).toBe(true);
        for (const sel of [".dh-gap-btn", ".dh-seg button", ".dh-ws-btn"]) { const r = await rect(sel); expect(r.h, sel).toBeGreaterThanOrEqual(43); }
        // the marks stay readable in both themes: the changed word's colour differs from the page
        const c = await ev<{ ins: string; del: string; surface: string }>(`(()=>({ins:getComputedStyle(document.querySelector('ins.dh-ins')).backgroundColor,del:getComputedStyle(document.querySelector('del.dh-del')).backgroundColor,surface:getComputedStyle(document.querySelector('.dh-diff')).backgroundColor}))()`);
        expect(c.ins).not.toBe(c.surface); expect(c.del).not.toBe(c.surface); expect(c.ins).not.toBe(c.del);
        if (SHOTS && path === "a") { mkdirSync(SHOTS, { recursive: true }); await page!.shot(join(SHOTS, `view-android390-${dark ? "dark" : "light"}.png`)); }
      }
    }
  });
  test("the engine's sample pairs: desktop split rows line up, the phone is one column, nothing scrolls sideways", async () => {
    for (const name of SAMPLE_NAMES) {
      await open(`s-${name}`, 1280);
      expect(await noSideScroll(), name).toBe(true);
      const bad = await ev<number>(`[...document.querySelectorAll('.dh-row')].filter(r=>r.querySelectorAll(':scope > .dh-cell').length===2&&!r.classList.contains('dh-stacked')).filter(r=>{const [a,b]=[...r.children].map(c=>c.getBoundingClientRect());return !(Math.abs(a.top-b.top)<1&&Math.abs(a.height-b.height)<1&&b.left>=a.right-1)}).length`);
      expect(bad, name).toBe(0);
      await open(`s-${name}`, 390, true, false, "?mode=auto");
      expect(await noSideScroll(), name + " phone").toBe(true);
      expect(await ev<number>(`[...document.querySelectorAll('.dh-row')].filter(r=>{const k=[...r.children].map(c=>c.getBoundingClientRect()).filter(x=>x.width>0);return k.length>1&&Math.abs(k[0].left-k[1].left)>1}).length`), name + " phone").toBe(0);
      await open(`s-${name}`, 390, true, false, "?mode=split");
      expect(await noSideScroll(), name + " phone, split chosen").toBe(true);
    }
  });
  test("a changed animation: both copies are live (paused at the start) with their own controls; pressing one never moves the other", async () => {
    await open("sc-animation-change", 1000);   // 21g: under 1024 px each copy keeps its own controls; from 1024 one shared row (view-pair-browser.test.ts)
    const copies = `[...document.querySelectorAll('.dh-op-stacked .dh-cell')]`;
    expect(await ev<number>(`${copies}.length`)).toBe(2);
    for (const sel of [".btn-play", ".btn-go", ".btn-speed"]) expect(await ev<number>(`${copies}.filter(c=>c.querySelector('${sel}')).length`), sel).toBe(2);
    const cur = (i: number) => ev<string>(`${copies}[${i}].querySelector('.ctl-count .ctl-play-words > span').textContent.replace(/\\s+/g,'')`);
    const speed = (i: number) => ev<string>(`${copies}[${i}].querySelector('.btn-speed').getAttribute('aria-label')`);
    // both begin at the start, paused (Play not pressed)
    expect(await cur(0)).toBe("Start");
    expect(await cur(1)).toBe("Start");
    expect(await ev<string>(`${copies}[0].querySelector('.btn-play').getAttribute('aria-pressed')`)).toBe("false");
    const first = await cur(0);
    // Next on the OLD copy: it moves, the NEW copy does not
    await ev(`${copies}[0].querySelector('.btn-go').scrollIntoView({block:'center'})`);
    const r = await rect(".dh-op-stacked .dh-cell:first-child .btn-go");
    await page!.mouse("mousePressed", r.x + r.w / 2, r.y + r.h / 2, "left", 1); await page!.mouse("mouseReleased", r.x + r.w / 2, r.y + r.h / 2, "left", 0); await page!.sleep(600);
    expect(await cur(0)).not.toBe(first);
    expect(await cur(1)).toBe(first);
    // Speed on the NEW copy: only it changes
    const s0 = await speed(0);
    await ev(`${copies}[1].querySelector('.btn-speed').scrollIntoView({block:'center'})`);
    const r2 = await rect(".dh-op-stacked .dh-cell:last-child .btn-speed");
    await page!.mouse("mousePressed", r2.x + r2.w / 2, r2.y + r2.h / 2, "left", 1); await page!.mouse("mouseReleased", r2.x + r2.w / 2, r2.y + r2.h / 2, "left", 0); await page!.sleep(300);
    expect(await speed(1)).not.toBe(s0);
    expect(await speed(0)).toBe(s0);
    expect(await dupIds()).toEqual([]);
  });
  test("a changed diagram: two instances, no id shared", async () => {
    await open("sc-diagram-change", 1280);
    expect(await ev<number>(`document.querySelectorAll('.dh-op-stacked .dh-cell').length`)).toBe(2);
    expect(await dupIds()).toEqual([]);
  });
  test("pictures: desktop split and unified, light and dark", async () => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    for (const dark of [false, true]) for (const mode of ["split", "unified"]) {
      await open("a", 1280, false, dark, `?mode=${mode}`);
      await click(".dh-gap-btn");
      await page!.shot(join(SHOTS, `view-desktop1280-${mode}-${dark ? "dark" : "light"}.png`));
    }
  });
  test("reduced motion and the strict page: no script error on any of the three ways", async () => {
    for (const path of ["a", "b", "c"]) { await open(path, 1280); expect(await ev<number>(`document.querySelectorAll('.dh-diff').length`)).toBe(1); }
  });
});

// WebKit iPhone emulation (Playwright's WebKit): not in CI. DH_PLAYWRIGHT=<folder holding node_modules/playwright> and
// PLAYWRIGHT_BROWSERS_PATH turn it on.
const PW = process.env.DH_PLAYWRIGHT ?? "";
describe.skipIf(!enabled || !PW)("diff view in WebKit iPhone emulation", () => {
  test("390 px, light and dark: one column, no side scroll, folds, white space and Raw work on the static HTML (hydrate) and on React", async () => {
    const { webkit, devices } = await import(join(PW, "node_modules/playwright"));
    const b = await webkit.launch();
    try {
      for (const scheme of ["light", "dark"]) {
        const ctx = await b.newContext({ ...devices["iPhone 15"], viewport: { width: 390, height: 844 }, colorScheme: scheme });
        for (const path of ["a", "b", "c"]) {
          const p = await ctx.newPage();
          const errors: string[] = [];
          p.on("pageerror", (e: Error) => errors.push(String(e)));
          await p.goto(`http://127.0.0.1:${server!.port}/${path}?mode=auto`);
          await p.waitForSelector(path === "b" ? ".dh-diff[data-hydrated]" : ".dh-diff", { state: "attached", timeout: 90000 });
          if (path === "c") await p.waitForFunction("window.hydrated === true", null, { timeout: 90000 });
          await p.waitForTimeout(800);
          const tag = `${path} ${scheme}`;
          expect(await p.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), tag).toBe(true);
          expect(await p.evaluate(`(()=>{const r=document.querySelector('.dh-op-changed');const [a,c]=[...r.children].map(x=>x.getBoundingClientRect());return Math.abs(a.left-c.left)<1&&c.top>=a.bottom-1})()`), tag).toBe(true);
          expect(await p.evaluate(`getComputedStyle(document.querySelector('.dh-narrow-note')).display`), tag).toBe("block");
          for (const sel of [".dh-gap-btn", ".dh-seg button", ".dh-ws-btn"]) expect(await p.evaluate(`document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().height`), tag + sel).toBeGreaterThanOrEqual(43);
          // a tap on a fold, the white space toggle and Raw
          await p.locator(".dh-gap-btn").first().tap();
          expect(await p.evaluate(`document.querySelector('.dh-gap-btn').getAttribute('aria-expanded')`), tag).toBe("true");
          await p.locator(".dh-ws-btn").tap();
          expect(await p.evaluate(`document.querySelector('.dh-diff').dataset.ws`), tag).toBe("on");
          await p.locator('[data-dh-act="view:raw"]').tap();
          expect(await p.evaluate(`getComputedStyle(document.querySelector('.dh-rawview')).display`), tag).not.toBe("none");
          expect(await p.evaluate(`document.querySelectorAll('.dh-rawview tr[data-src-new]').length`), tag).toBeGreaterThan(3);
          if (SHOTS && path === "a") { mkdirSync(SHOTS, { recursive: true }); await p.locator('[data-dh-act="view:rendered"]').tap(); await p.screenshot({ path: join(SHOTS, `view-webkit-iphone390-${scheme}.png`) }); }
          expect(errors, tag).toEqual([]);
          await p.close();
        }
        await ctx.close();
      }
    } finally { await b.close(); }
  }, 300000);
});

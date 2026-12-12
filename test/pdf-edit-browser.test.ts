// The PDF viewer in a real browser (0.11.0), under the example site's strict CSP and Trusted Types:
//  - the text layer has a width, so words can be hit, selected and copied (it was 0 px wide in 0.10.0: pdf.js 6.5 sizes it with
//    --scale-round-x, which the CSS did not define, so every word was clipped away and the canvas sat on top)
//  - highlight a selection, undo, tap a highlight to remove it; a text note; both kept in this browser, back after a reload
//  - a form: typed values and ticks are kept, "Download my copy" writes them into a PDF, Reset (an in-page question, not
//    window.confirm) drops everything
//  - zoom with Ctrl+wheel and with two fingers; the viewer fetches nothing until it is near the screen
// Real browser; skipped when google-chrome is not installed, or with DH_CDP_TEST=0.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import { buildCss } from "../scripts/build-css";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data:; connect-src 'self' blob:; worker-src 'self'; object-src 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types 'none'";
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
const requests: string[] = [];
const served = new Map<string, Uint8Array>();   // files a test makes up (the edited copy, a revised file)
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-pdf-edit-"));
  const make = Bun.spawnSync(["bun", "build", join(import.meta.dir, "pdf-edit-page.tsx"), "--outdir", dir, "--splitting", "--format=esm", "--target=browser", "--production"], { cwd: join(import.meta.dir, ".."), env: { ...process.env, NODE_ENV: "production" } });
  if (make.exitCode) throw new Error(make.stderr.toString());
  writeFileSync(join(dir, "styles.css"), buildCss());
  writeFileSync(join(dir, "page.css"), "body{margin:0}main{width:min(800px,100% - 32px);margin:auto}.far{height:3000px}");
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"><script type="module" src="pdf-edit-page.js"></script></head><body><main id="root"></main></body></html>`);
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const path = new URL(req.url).pathname; requests.push(path);
    const headers: Record<string, string> = { "Content-Security-Policy": CSP };
    if (served.has(path)) return new Response(served.get(path) as BodyInit, { headers: { ...headers, "Content-Type": "application/pdf" } });
    if (path === "/sample.pdf" || path === "/form.pdf") return new Response(Bun.file(join(import.meta.dir, "../src/parts/pdf/media", path.slice(1))), { headers: { ...headers, "Content-Type": "application/pdf" } });
    const file = normalize(join(dir, path === "/" ? "index.html" : path));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    headers["Content-Type"] = ({ html: "text/html", js: "text/javascript", css: "text/css" } as Record<string, string>)[file.split(".").pop()!] ?? "application/octet-stream";
    return new Response(Bun.file(file), { headers });
  } });
  const { launch } = await import("../scripts/cdp"); page = await launch();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__csp=[];window.__errors=[];document.addEventListener("securitypolicyviolation",e=>window.__csp.push(e.effectiveDirective));addEventListener("error",e=>window.__errors.push(e.message));
    window.__copy=null;const c=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{if(b&&b.type==="application/pdf"){b.text().then(t=>{window.__copy=t});b.arrayBuffer().then(a=>{let s="";const u=new Uint8Array(a);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));window.__copyB64=btoa(s)})}return c(b)};` });
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const q = (s: string) => JSON.stringify(s);
async function open(file: "sample" | "form", width = 1280, extra = "") {
  const p = page!; const mobile = width < 900;
  await p.viewport(width, mobile ? 844 : 900, mobile); await p.send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
  await p.goto(`http://127.0.0.1:${server!.port}/?file=${file}${extra}`);
  await p.eval(`localStorage.clear()`);
  await waitFor(`!!document.querySelector('.pv .textLayer span')`);
  if (file === "form") await waitFor(`document.querySelectorAll('.annotationLayer section').length > 5`);
  await p.sleep(300);
}
async function reload(file: string, extra = "") {
  await page!.goto(`http://127.0.0.1:${server!.port}/?file=${file}${extra}`);
  await waitFor(`!!document.querySelector('.pv .textLayer span')`); if (file === "form") await waitFor(`document.querySelectorAll('.annotationLayer section').length > 5`);
  await page!.sleep(300);
}
async function waitFor(expr: string, ms = 20000) { for (let t = 0; t < ms; t += 100) { if (await page!.eval<boolean>(expr)) return; await page!.sleep(100); } throw new Error("timed out waiting for " + expr); }
const rect = (sel: string) => page!.eval<{ x: number; y: number; w: number; h: number }>(`(() => { const e = document.querySelector(${q(sel)}); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
const wordRect = (text: string) => page!.eval<{ x: number; y: number; w: number; h: number }>(`(() => { const s = [...document.querySelectorAll('.textLayer span')].find(e => e.textContent.includes(${q(text)})); s.scrollIntoView({ block: "center" }); const r = s.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
const click = async (sel: string) => { const r = await page!.eval<{ x: number; y: number }>(`(() => { const e = document.querySelector(${q(sel)}); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); await page!.mouse("mousePressed", r.x, r.y, "left", 1); await page!.mouse("mouseReleased", r.x, r.y, "left", 0); await page!.sleep(250); };
const clickText = async (text: string) => { await page!.eval(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${q(text)}).setAttribute('data-t', '1')`); await click(`[data-t="1"]`); await page!.eval(`document.querySelector('[data-t]')?.removeAttribute('data-t')`); };
const selectWord = async (text: string) => { const r = await wordRect(text); await page!.drag(r.x + 2, r.y + r.h / 2, r.x + r.w - 3, r.y + r.h / 2, { steps: 8 }); await page!.sleep(250); };

describe.skipIf(!withBrowser)("the PDF viewer: select, highlight, notes, forms, zoom", () => {
  test("the text layer has the page's size, and a word is hit and selectable (0.10.0: width 0, the canvas on top)", async () => {
    await open("sample");
    const seen = await page!.eval<{ layerW: number; canvasW: number; top: string }>(`(() => {
      const pg = document.querySelector('.pv-page'), tl = pg.querySelector('.textLayer'), s = tl.querySelector('span'); const r = s.getBoundingClientRect();
      return { layerW: tl.getBoundingClientRect().width, canvasW: pg.querySelector('canvas').getBoundingClientRect().width, top: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).tagName }; })()`);
    expect(seen.layerW).toBeGreaterThan(seen.canvasW * 0.9);
    expect(seen.top).toBe("SPAN");
    const r = await wordRect("");
    await selectWord(await page!.eval<string>(`[...document.querySelectorAll('.textLayer span')].map(s => s.textContent).find(t => t.trim().length > 8)`));
    expect((await page!.eval<string>(`getSelection().toString()`)).trim().length).toBeGreaterThan(5);
    expect(r.w).toBeGreaterThan(0);
    expect(await page!.eval<string[]>(`window.__csp`)).toEqual([]);
  }, 40000);

  test("search marks are visible now: the found word is drawn over the page, not clipped away", async () => {
    await open("form");
    await click('[aria-label="Find in the document"]');
    await page!.eval(`(() => { const i = document.querySelector('.pv-find input'); i.focus(); })()`);
    await page!.send("Input.insertText", { text: "check box" }); await page!.key("Enter", "Enter", 13); await waitFor(`document.querySelector('.textLayer span.is-hit')`);
    const r = await page!.eval<{ w: number; h: number; vis: boolean }>(`(() => { const s = document.querySelector('.textLayer span.is-hit'); const r = s.getBoundingClientRect(); return { w: r.width, h: r.height, vis: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === s }; })()`);
    expect(r.w).toBeGreaterThan(10); expect(r.vis).toBe(true);
  }, 40000);

  test("highlight a selection; it stays after a reload; undo; a tap on it offers Remove", async () => {
    await open("form");
    expect(await page!.eval<boolean>(`!!document.querySelector('.pv-edit')`)).toBe(true);     // a file with a form opens the edit row
    expect(await page!.eval<boolean>(`[...document.querySelectorAll('.pv-tool')].find(b => b.textContent === 'Highlight').disabled`)).toBe(true);
    await selectWord("Fill the boxes");
    expect(await page!.eval<boolean>(`[...document.querySelectorAll('.pv-tool')].find(b => b.textContent === 'Highlight').disabled`)).toBe(false);
    await clickText("Highlight");
    expect(await page!.eval<number>(`document.querySelectorAll('.pv-marks i').length`)).toBeGreaterThan(0);
    expect(await page!.eval<string>(`getSelection().toString()`)).toBe("");
    const stored = await page!.eval<string>(`Object.values(localStorage).join("")`);
    expect(stored).toContain('"kind":"hl"'); expect(stored).toContain("Fill the boxes");
    await reload("form");
    expect(await page!.eval<number>(`document.querySelectorAll('.pv-marks i').length`)).toBeGreaterThan(0);
    // tap on the highlight: Remove highlight
    const b = await page!.eval<{ x: number; y: number }>(`(() => { const e = document.querySelector('.pv-marks i'); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await page!.mouse("mousePressed", b.x, b.y, "left", 1); await page!.mouse("mouseReleased", b.x, b.y, "left", 0); await page!.sleep(300);
    expect(await page!.eval<boolean>(`!!document.querySelector('.pv-pop')`)).toBe(true);
    await click(".pv-pop");
    expect(await page!.eval<number>(`document.querySelectorAll('.pv-marks i').length`)).toBe(0);
    // undo
    await selectWord("Fill the boxes"); await clickText("Highlight"); expect(await page!.eval<number>(`document.querySelectorAll('.pv-marks i').length`)).toBeGreaterThan(0);
    await clickText("Undo"); expect(await page!.eval<number>(`document.querySelectorAll('.pv-marks i').length`)).toBe(0);
  }, 60000);

  test("a note: Note, then a click on the page; typing is kept; empty is dropped", async () => {
    await open("form");
    await clickText("Note");
    expect(await page!.eval<string>(`document.querySelector('.pv').dataset.tool`)).toBe("note");
    const r = await page!.eval<{ x: number; y: number }>(`(() => { const r = document.querySelector('.pv-page').getBoundingClientRect(); return { x: r.x + 300, y: Math.max(r.y, 0) + 160 }; })()`);
    await page!.mouse("mousePressed", r.x, r.y, "left", 1); await page!.mouse("mouseReleased", r.x, r.y, "left", 0); await page!.sleep(300);
    expect(await page!.eval<boolean>(`document.activeElement.classList.contains('pv-note')`)).toBe(true);
    await page!.send("Input.insertText", { text: "Bring ID" }); await page!.sleep(500);
    expect(await page!.eval<string>(`Object.values(localStorage).join("")`)).toContain("Bring ID");
    await reload("form");
    expect(await page!.eval<string>(`document.querySelector('textarea.pv-note').value`)).toBe("Bring ID");
    await page!.eval(`(() => { const t = document.querySelector('textarea.pv-note'); t.focus(); })()`);
    await page!.key("a", "KeyA", 65, 2); await page!.key("Backspace", "Backspace", 8); await page!.eval(`document.activeElement.blur()`); await page!.sleep(300);
    expect(await page!.eval<number>(`document.querySelectorAll('textarea.pv-note').length`)).toBe(0);
  }, 60000);

  test("a form: values are kept, the copy holds them, Reset asks in the page (no window.confirm) and drops them", async () => {
    await open("form");
    await page!.eval(`window.confirm = () => { window.__confirmed = true; return true; }`);
    await click(".annotationLayer .textWidgetAnnotation input"); await page!.send("Input.insertText", { text: "Ada Lovelace" });
    await click(".annotationLayer .buttonWidgetAnnotation.checkBox input"); await page!.sleep(700);
    expect(await page!.eval<string>(`Object.values(localStorage).join("")`)).toContain("Ada Lovelace");
    await reload("form");
    expect(await page!.eval<string>(`document.querySelector('.annotationLayer .textWidgetAnnotation input').value`)).toBe("Ada Lovelace");
    expect(await page!.eval<boolean>(`document.querySelector('.annotationLayer .buttonWidgetAnnotation.checkBox input').checked`)).toBe(true);
    // the copy
    await selectWord("Fill the boxes"); await clickText("Highlight");
    await clickText("Download my copy"); await waitFor(`window.__copy !== null`, 15000);
    const copy = await page!.eval<string>(`window.__copy`);
    expect(copy.startsWith("%PDF-")).toBe(true); expect(copy).toContain("/Highlight"); expect(copy).toContain("Ada Lovelace");
    // Reset: the button turns into a question with Yes and No
    await clickText("Reset");
    expect(await page!.eval<string>(`document.querySelector('.pv-ask').textContent`)).toContain("Reset all edits?");
    expect(await page!.eval<boolean>(`!!window.__confirmed`)).toBe(false);
    await clickText("No"); expect(await page!.eval<boolean>(`!!document.querySelector('.pv-ask')`)).toBe(false);
    // keyboard: Reset again, focus lands on No, Escape cancels
    await clickText("Reset"); expect(await page!.eval<string>(`document.activeElement.textContent`)).toBe("No");
    await page!.key("Escape", "Escape", 27); await page!.sleep(200); expect(await page!.eval<boolean>(`!!document.querySelector('.pv-ask')`)).toBe(false);
    expect(await page!.eval<string>(`document.querySelector('.annotationLayer .textWidgetAnnotation input').value`)).toBe("Ada Lovelace");
    await clickText("Reset"); await clickText("Yes");
    await waitFor(`document.querySelectorAll('.annotationLayer section').length > 5`);
    await page!.sleep(500);
    expect(await page!.eval<string>(`document.querySelector('.annotationLayer .textWidgetAnnotation input').value`)).toBe("");
    expect(await page!.eval<boolean>(`document.querySelector('.annotationLayer .buttonWidgetAnnotation.checkBox input').checked`)).toBe(false);
    expect(await page!.eval<number>(`document.querySelectorAll('.pv-marks i').length`)).toBe(0);
    expect(await page!.eval<number>(`localStorage.length`)).toBe(0);
    expect(await page!.eval<boolean>(`!!window.__confirmed`)).toBe(false);
    expect(await page!.eval<string[]>(`window.__csp`)).toEqual([]);
  }, 90000);


  // ---- pass 19 (S11, S12, S13): the real fence -> the viewer -> the browser's storage
  const marksN = (i = 0) => page!.eval<number>(`document.querySelectorAll('.pv')[${i}].querySelectorAll('.pv-marks i').length`);
  const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const keysOf = () => page!.eval<string[]>(`Object.keys(localStorage).filter(k => k.startsWith('dh-pdf-edits:1:'))`);

  test("S11: the copy this part wrote, and a revised file, do not get the old file's highlights", async () => {
    await open("sample");
    await clickText("Edit");
    await selectWord(await page!.eval<string>(`[...document.querySelectorAll('.textLayer span')].map(s => s.textContent).find(t => t.trim().length > 8)`));
    await clickText("Highlight");
    expect(await marksN()).toBeGreaterThan(0);
    await clickText("Download my copy"); await waitFor(`window.__copyB64 != null`, 15000);
    const copy = b64ToBytes(await page!.eval<string>(`window.__copyB64`));
    const orig = new Uint8Array(await Bun.file(join(import.meta.dir, "../src/parts/pdf/media/sample.pdf")).arrayBuffer());
    const revised = new Uint8Array(orig.length + 12); revised.set(orig); revised.set(new TextEncoder().encode("\n% revised\n"), orig.length);
    served.set("/edited.pdf", copy); served.set("/revised.pdf", revised);
    expect(copy.length).not.toBe(orig.length);
    // the same file again: its highlight is back (one key)
    await reload("sample"); expect(await marksN()).toBeGreaterThan(0);
    const first = await keysOf(); expect(first.length).toBe(1);
    // the edited copy: pdf.js draws the highlight it holds; this part adds none of its own, and starts an edit list of its own
    await reload("edited"); expect(await marksN()).toBe(0);
    // a revised file (same start, same permanent ID, other bytes) does not get the highlights placed on the old one
    await reload("revised"); expect(await marksN()).toBe(0);
    expect(await keysOf()).toEqual(first);
    expect(await page!.eval<string[]>(`window.__csp`)).toEqual([]);
  }, 90000);

  test("S12 + S13: two viewers of one file keep each other's highlights, and their edit rows have their own ids", async () => {
    await open("sample", 1280, "&two=1"); await page!.eval(`localStorage.clear()`); await reload("sample", "&two=1");     // a clean store before the viewers read it
    const word = async (i: number, nth: number) => page!.eval<{ x: number; y: number; w: number; h: number; t: string }>(`(() => { const pv = document.querySelectorAll('.pv')[${i}]; const s = [...pv.querySelectorAll('.textLayer span')].filter(e => e.textContent.trim().length > 8)[${nth}]; s.scrollIntoView({ block: "center" }); const r = s.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, t: s.textContent }; })()`);
    const pick = async (i: number, nth: number) => { const r = await word(i, nth); await page!.drag(r.x + 2, r.y + r.h / 2, r.x + r.w - 3, r.y + r.h / 2, { steps: 8 }); await page!.sleep(250); return r.t; };
    const press = async (i: number, label: string) => { await page!.eval(`[...document.querySelectorAll('.pv')[${i}].querySelectorAll('button')].find(b => b.textContent.trim() === ${q(label)}).setAttribute('data-t', '1')`); await click(`[data-t="1"]`); await page!.eval(`document.querySelector('[data-t]')?.removeAttribute('data-t')`); };
    await waitFor(`document.querySelectorAll('.pv .textLayer span').length > 20 && [...document.querySelectorAll('.pv')].every(p => p.querySelector('.textLayer span'))`);
    // open both edit rows
    await press(0, "Edit"); await press(1, "Edit");
    const ids = await page!.eval<{ id: string; ctl: string; own: boolean }[]>(`[...document.querySelectorAll('.pv')].map(pv => { const row = pv.querySelector('.pv-edit'), btn = pv.querySelector('.pv-edit-btn'); return { id: row.id, ctl: btn.getAttribute('aria-controls'), own: pv.contains(document.getElementById(btn.getAttribute('aria-controls'))) }; })`);
    expect(ids[0].id).not.toBe(ids[1].id);
    for (const x of ids) { expect(x.ctl).toBe(x.id); expect(x.own).toBe(true); }
    expect(await page!.eval<number>(`new Set([...document.querySelectorAll('[id]')].map(e => e.id)).size - [...document.querySelectorAll('[id]')].length`)).toBe(0);
    // a highlight in each viewer
    const t0 = await pick(0, 0); await press(0, "Highlight");
    const t1 = await pick(1, 3); await press(1, "Highlight");
    await page!.sleep(600);
    const stored = JSON.parse(await page!.eval<string>(`localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('dh-pdf-edits:1:')))`));
    expect(stored.marks.length).toBe(2);
    expect(stored.marks.map((m: any) => m.text).join(" ")).toContain(t0.trim().slice(0, 6));
    expect(stored.marks.map((m: any) => m.text).join(" ")).toContain(t1.trim().slice(0, 6));
    // the second viewer shows the first one's highlight too, and the first one did not lose its own
    const boxes = stored.marks.reduce((n: number, m: any) => n + m.boxes.length, 0);
    expect(await marksN(1)).toBe(boxes);                  // the viewer that wrote last shows both
    expect(await marksN(0)).toBeGreaterThan(0);           // the first one shows its own until it writes again
    expect(await keysOf().then((k) => k.length)).toBe(1);
  }, 90000);

  test("the new tools have words and a 44 px touch area on a phone (a slim 32 px look with an invisible 44 px area); 32 px or more with a mouse", async () => {
    for (const w of [1280, 390]) {
      await open("form", w);
      const sizes = await page!.eval<{ t: string; w: number; h: number }[]>(`[...document.querySelectorAll(${q(w < 900 ? '.pv-edit button, .pv-edit-btn' : '.pv-edit button')})].map(b => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'), aw = a.content !== 'none' ? parseFloat(a.width) || 0 : 0, ah = a.content !== 'none' ? parseFloat(a.height) || 0 : 0; return { t: b.textContent.trim() || b.getAttribute('aria-label'), w: Math.max(r.width, aw), h: Math.max(r.height, ah) }; })`);
      expect(sizes.length).toBeGreaterThanOrEqual(9);   // Highlight, 4 colours, Note, Undo, Download my copy, Reset (+ the Edit button on a phone)
      // Touch (a phone) needs 44 px to tap; a mouse gets the slim 32 px look (pass 20: "keep it looking 32 px, 44 px tap area on touch").
      const min = (await page!.eval<boolean>(`matchMedia('(pointer: coarse)').matches`)) ? 43.5 : 31.5;
      expect(min).toBe(w < 900 ? 43.5 : 31.5);
      for (const s of sizes) { expect(s.t.length).toBeGreaterThan(0); expect(s.w, s.t).toBeGreaterThanOrEqual(min); expect(s.h, s.t).toBeGreaterThanOrEqual(min); }
      expect(await page!.eval<boolean>(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
    }
  }, 40000);

  test("zoom: Ctrl+wheel and a two-finger pinch change the size; the page does not zoom itself", async () => {
    await open("sample");
    const zoom = () => page!.eval<number>(`parseInt(document.querySelector('.pv-zoom').textContent)`);
    const z0 = await zoom();
    const r = await rect(".pv-pages");
    await page!.wheel(r.x + 300, r.y + 200, 0, -100, 2); await page!.sleep(50); await page!.wheel(r.x + 300, r.y + 200, 0, -100, 2); await page!.sleep(700);
    const z1 = await zoom(); expect(z1).toBeGreaterThan(z0);
    expect(await page!.eval<boolean>(`document.querySelector('.pv-sheet').style.transform === ''`)).toBe(true);
    expect(await page!.eval<number>(`document.querySelector('.textLayer').getBoundingClientRect().width`)).toBeGreaterThan(r.w);
    // phone: two fingers apart
    await open("sample", 390);
    const z2 = await zoom(); const rr = await rect(".pv-pages"); const cx = rr.x + rr.w / 2, cy = rr.y + Math.min(rr.h, 500) / 2;
    await page!.touch("touchStart", [{ x: cx - 30, y: cy }, { x: cx + 30, y: cy }]);
    for (let d = 40; d <= 110; d += 10) { await page!.touch("touchMove", [{ x: cx - d, y: cy }, { x: cx + d, y: cy }]); await page!.sleep(16); }
    expect(await page!.eval<string>(`document.querySelector('.pv-sheet').style.transform`)).toContain("scale(");     // while the fingers are down
    await page!.touch("touchEnd", []); await page!.sleep(900);
    expect(await zoom()).toBeGreaterThan(z2 * 1.5);
    expect(await page!.eval<number>(`visualViewport.scale`)).toBe(1);
    // the buttons still work
    await click('[aria-label="Fit width"]'); expect(await zoom()).toBeLessThan(z2 * 1.2);
  }, 60000);

  test("nothing is fetched until the viewer is near the screen", async () => {
    requests.length = 0;
    await page!.viewport(1280, 900);
    await page!.goto(`http://127.0.0.1:${server!.port}/?file=sample&far=1`);
    await page!.sleep(1500);
    expect(requests.some((r) => r.endsWith(".pdf"))).toBe(false);
    expect(requests.some((r) => /pdf\.(min|worker)/.test(r))).toBe(false);
    await page!.eval(`document.querySelector('.pv').scrollIntoView()`);
    await waitFor(`!!document.querySelector('.pv .textLayer span')`);
    expect(requests.some((r) => r === "/sample.pdf")).toBe(true);
  }, 40000);
});

// The diff part's views in a browser, drawn by the package's own renderer under a strict CSP and Trusted Types, then run by
// React in the page: unified and split by the part's own width (390 px, an article column of 700 px, and 900 px), the two buttons, view=split and
// view=unified fixed (no buttons), static (no buttons), and the raw view's DiffView with anchors (data-src-old / data-src-new
// on every line row, pass 22; the CSS is scoped under .dh-doc, so the raw view sits inside one). Real touch input at 390 px; a click at the wide width.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { which } from 'bun';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCss } from '../scripts/build-css';
import { launch, type Page } from '../scripts/cdp';
import { parse, check } from '../src/index';

const enabled = !!which('google-chrome') && process.env.DH_CDP_TEST !== '0';
const root = join(import.meta.dir, '..');
const CHANGE = `@@ -12,5 +12,5 @@ export function start(config: Config) {
   const port = config.port ?? 8080;
-  const host = "localhost";
+  const host = config.host ?? "0.0.0.0";
   const server = createServer(handler);
   register(server);`;
// the change of line 1 lies at its start, the change of line 2 far to the right
const FAR = `@@ -1,2 +1,2 @@\n-old(first, second, third, fourth, fifth, sixth, seventh, eighth, ninth, tenth);\n-call(first, second, third, fourth, fifth, sixth, seventh, eighth, ninth, tenth, old);\n+new(first, second, third, fourth, fifth, sixth, seventh, eighth, ninth, tenth);\n+call(first, second, third, fourth, fifth, sixth, seventh, eighth, ninth, tenth, new);`;
const fence = (info: string) => `\`\`\`diff ${info}\n${CHANGE}\n\`\`\`\n`;
// the diffs on the page, in order: 0 auto, 1 view=split, 2 view=unified, 3 static, 4 changes at both ends of a long line, 5 the raw view with anchors
const MD = `# Diff views\n\n${fence('')}\n${fence('view=split')}\n${fence('view=unified')}\n${fence('static')}
${fence('title=Far').replace(CHANGE, FAR)}`;
let dir = '', server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  const doc = parse(MD, { path: 'diff-views.dh.md' });
  const problems = check(doc);
  if (problems.length) throw new Error(problems.map((p) => `${p.line}: ${p.message}`).join('\n'));
  dir = mkdtempSync(join(tmpdir(), 'dh-diff-views-'));
  const entry = join(dir, 'fixture.ts');
  const J = (p: string) => JSON.stringify(join(root, p));
  writeFileSync(entry, `import React from ${J('node_modules/react')}; import { createRoot } from ${J('node_modules/react-dom/client')}; import { DhDocument } from ${J('src/react/index')}; import { parse } from ${J('src/index')}; import { DiffView } from ${J('src/parts/diff/view')}; import { rawDiffData } from ${J('src/parts/diff/raw')};
const old = ['# T', '', 'one', 'two three four', 'five', 'six', 'seven'].join('\\n'), cur = ['# T', '', 'one', 'two 3 four', 'five', 'six', 'seven', 'eight'].join('\\n');
createRoot(document.getElementById('app')).render(React.createElement(React.Fragment, null, React.createElement(DhDocument, { doc: parse(${JSON.stringify(MD)}, { path: 'diff-views.dh.md' }) }), React.createElement('div', { id: 'raw', className: 'dh-doc' }, React.createElement(DiffView, { data: rawDiffData(old, cur, { name: 'n.md', context: 1 }), anchors: true }))));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: 'browser', naming: '[name].[ext]' });
  if (!result.success) throw new Error(result.logs.join('\n'));
  writeFileSync(join(dir, 'styles.css'), buildCss() + '\nbody {margin:0;} main {width:min(900px,100% - 32px);margin:auto;}');
  writeFileSync(join(dir, 'index.html'), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script src="fixture.js" type="module"></script>');
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch(req) { const path = new URL(req.url).pathname; const name = path === '/' ? 'index.html' : path.slice(1); if (!['index.html', 'fixture.js', 'styles.css'].includes(name)) return new Response('', { status: 404 }); return new Response(Bun.file(join(dir, name)), { headers: { 'Content-Type': name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types 'none'" } }); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
async function load(width: number, mobile: boolean) {
  await page!.viewport(width, 900, mobile);
  if (mobile) await page!.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 60; i++) { if (await page!.eval<any>('document.querySelectorAll(".diff").length===6 && document.querySelector(".diff").dataset.view!=="auto"')) return; await page!.sleep(50); }
  throw Error('the diffs did not render');
}
/** a tap on the middle of the nth element a selector finds (scoped inside the nth diff) */
async function tap(diff: number, label: string) {
  const box = await page!.eval<{ x: number; y: number }>(`(()=>{const b=[...document.querySelectorAll('.diff')[${diff}].querySelectorAll('.diff-seg button')].find(e=>e.textContent===${JSON.stringify(label)});if(!b)throw Error('missing '+${JSON.stringify(label)});b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await page!.touch('touchStart', [box]); await page!.touch('touchEnd', []); await page!.sleep(150);
}
const click = async (diff: number, label: string) => { await page!.eval(`[...document.querySelectorAll('.diff')[${diff}].querySelectorAll('.diff-seg button')].find(e=>e.textContent===${JSON.stringify(label)}).click()`); await page!.sleep(150); };
/** which tables a diff draws, its data-view, its buttons (and which is pressed), and whether the page scrolls sideways */
const state = (i: number) => page!.eval<any>(`(()=>{const d=document.querySelectorAll('.diff')[${i}];const vis=s=>{const e=d.querySelector(s);return !!e&&getComputedStyle(e).display!=='none'};return {view:d.dataset.view,u:vis('.diff-u'),sp:vis('.diff-sp'),btns:[...d.querySelectorAll('.diff-seg button')].map(b=>b.textContent+':'+b.getAttribute('aria-pressed')),anyButton:!!d.querySelector('button.diff-wrap, .diff-seg button'),overflow:document.documentElement.scrollWidth>innerWidth}})()`);

describe.skipIf(!enabled)('diff views: hydrated, narrow and wide', () => {
  test('390 px (Chromium Android emulation): auto is unified, a tap on Split shows split and Unified goes back; fixed views have no buttons; static has none', async () => {
    await load(390, true);
    const a = await state(0);
    expect(a).toMatchObject({ view: 'unified', u: true, sp: false, btns: ['Unified:true', 'Split:false'], overflow: false });
    await tap(0, 'Split');
    expect(await state(0)).toMatchObject({ view: 'split', u: false, sp: true, btns: ['Unified:false', 'Split:true'] });
    await tap(0, 'Unified');
    expect(await state(0)).toMatchObject({ view: 'unified', u: true, sp: false });
    expect(await state(1)).toMatchObject({ view: 'split', u: false, sp: true, btns: [] });
    expect(await state(2)).toMatchObject({ view: 'unified', u: true, sp: false, btns: [] });
    expect((await state(3)).anyButton).toBe(false);
    expect((await state(3)).overflow).toBe(false);
  });
  test('700 px (an article column): auto is split in the server\'s CSS and once live, long lines run on, both halves scroll together and the signs are quiet', async () => {
    await load(732, false);
    expect(await state(0)).toMatchObject({ view: 'split', u: false, sp: true, btns: ['Unified:false', 'Split:true'], overflow: false });
    const read = () => page!.eval<any>(`(()=>{const d=document.querySelector('.diff'),body=d.querySelector('.diff-body');const r=[...d.querySelectorAll('.diff-sp tr.diff-l')].find(r=>r.children[0].classList.contains('is-del'));const c=[...r.children].map(e=>e.getBoundingClientRect());const b=body.getBoundingClientRect();const x=[...r.querySelectorAll('.diff-x')].map(e=>e.getBoundingClientRect());const sign=getComputedStyle(r.children[1]);return {width:d.getBoundingClientRect().width,wrap:d.dataset.wrap,texts:[c[2].width,c[5].width],inside:c[5].right-b.right,range:body.scrollWidth-body.clientWidth,at:body.scrollLeft,more:body.dataset.more??'',starts:x.map((r,i)=>r.left-c[i?5:2].left),end:x[1].right-c[5].right,numbers:[c[0].left-b.left,c[3].left-b.left],height:c[5].height,sign:r.children[1].textContent,weight:sign.fontWeight,mask:getComputedStyle(r.querySelector('.diff-clip')).maskImage,page:document.documentElement.scrollWidth>innerWidth}})()`);
    const m = await read();
    expect(m.width).toBe(700); expect(m.wrap).toBe('off'); expect(m.page).toBe(false);
    expect(Math.abs(m.texts[0] - m.texts[1])).toBeLessThan(2); expect(m.texts[0]).toBeGreaterThan(280); expect(m.inside).toBeLessThanOrEqual(0.5);
    expect(m.height).toBeLessThan(24);                    // one row
    expect(m.sign).toBe('−'); expect(m.weight).toBe('400');
    expect(m.range).toBeGreaterThan(30); expect(m.more).toBe('r'); expect(m.mask).toContain('linear-gradient');
    await page!.eval(`document.querySelector('.diff-body').scrollLeft=30`); await page!.sleep(150);
    const s = await read();
    expect(s.more).toBe('lr'); expect(s.numbers).toEqual(m.numbers); expect(s.page).toBe(false);
    for (const i of [0, 1]) expect(Math.abs(s.starts[i] - (m.starts[i] - 30))).toBeLessThan(0.6);   // both halves, as far
    await page!.eval(`document.querySelector('.diff-body').scrollLeft=9999`); await page!.sleep(150);
    const e = await read();
    expect(e.more).toBe('l'); expect(e.end).toBeLessThan(0);   // the end of the longest line is in view
    // the first paint, before the part measures itself: both tables, and the CSS shows the split one
    expect(await page!.eval<any>(`(()=>{const d=document.querySelector('.diff');d.dataset.view='auto';const u=document.createElement('table');u.className='diff-u';d.querySelector('.diff-wide').append(u);const r=[getComputedStyle(u).display,getComputedStyle(d.querySelector('.diff-sp')).display];u.remove();d.dataset.view='split';return r})()`)).toEqual(['none', 'table']);
  });
  test('700 px: when all changed words of a line lie beside the view, the edge on that side has their colour', async () => {
    await load(732, false);
    /** [left, right] edge widths of the two new lines */
    const edges = () => page!.eval<any>(`[...document.querySelectorAll('.diff')[4].querySelectorAll('td.diff-t.is-add')].map(t=>['::before','::after'].map(p=>parseFloat(getComputedStyle(t,p).width)))`);
    const to = async (x: number) => { await page!.eval(`document.querySelectorAll('.diff')[4].querySelector('.diff-body').scrollLeft=${x}`); await page!.sleep(150); };
    expect(await edges()).toEqual([[0, 0], [0, 28]]);
    await to(9999);
    expect(await edges()).toEqual([[28, 0], [0, 0]]);
    await to(0);
    expect(await edges()).toEqual([[0, 0], [0, 28]]);
  });
  test('900 px: auto is split, Unified switches and Split goes back; the fixed views stay fixed', async () => {
    await load(1100, false);
    expect(await state(0)).toMatchObject({ view: 'split', u: false, sp: true, btns: ['Unified:false', 'Split:true'] });
    await click(0, 'Unified');
    expect(await state(0)).toMatchObject({ view: 'unified', u: true, sp: false, btns: ['Unified:true', 'Split:false'] });
    await click(0, 'Split');
    expect(await state(0)).toMatchObject({ view: 'split', sp: true, u: false });
    expect(await state(1)).toMatchObject({ view: 'split', sp: true, btns: [] });
    expect(await state(2)).toMatchObject({ view: 'unified', u: true, btns: [] });
    expect((await state(3)).anyButton).toBe(false);
  });
  test('the raw view (DiffView with anchors): the same view and buttons, and every line row carries its source lines', async () => {
    await load(1100, false);
    const rows = await page!.eval<any>(`[...document.querySelectorAll('#raw tr.diff-l')].map(r=>[r.dataset.srcOld??null,r.dataset.srcNew??null])`);
    expect(rows.length).toBeGreaterThan(3);
    for (const [o, n] of rows) expect(o !== null || n !== null).toBe(true);
    // the old text's line 4 became the new text's line 4 (a pair in split)
    expect(rows).toContainEqual(['4', '4']);
    expect(rows).toContainEqual([null, '8']);
    expect(await page!.eval<any>(`document.querySelectorAll('#raw .diff-seg button').length`)).toBe(2);
    // the part's own diffs have no anchors
    expect(await page!.eval<any>(`[...document.querySelectorAll('.diff')].slice(0,5).some(d=>!!d.querySelector('[data-src-old],[data-src-new]'))`)).toBe(false);
    await load(390, true);
    const narrow = await page!.eval<any>(`[...document.querySelectorAll('#raw tr.diff-l')].map(r=>[r.dataset.srcOld??null,r.dataset.srcNew??null])`);
    expect(narrow).toContainEqual(['4', null]);
    expect(narrow).toContainEqual([null, '4']);
  });
});

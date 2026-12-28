// Real touch input through Chrome's input pipeline at 390 px. No mouse clicks. Two parts of pass 19: the diff's Wrap
// button (a narrow diff that does not wrap until a reader asks) and the compact http part (the Format page sample with one
// long header name added: 44 px buttons, a header with
// its value beside its name, the Copy button, an edit and Reset). The parts are drawn by the package's own renderer
// under a strict CSP and Trusted Types.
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
const CHANGE = `@@ -12,9 +12,10 @@ export function start(config: Config) {
   const port = config.port ?? 8080;
-  const host = "localhost";
+  const host = config.host ?? "0.0.0.0";
   const server = createServer(handler);
-  server.listen(port, host);
+  server.listen(port, host, () => log.info("listening", { port, host }));
   register(server);
   watch(config);
   return server;`;
const MD = `# Diff and HTTP

\`\`\`diff #diff
${CHANGE}
\`\`\`

\`\`\`diff wrap=on
${CHANGE}
\`\`\`

\`\`\`diff static
${CHANGE}
\`\`\`

\`\`\`http
POST /v1/orders?dry_run=false&currency=usd HTTP/1.1
Host: api.example.com
Content-Type: application/json
Accept: application/json
Authorization: Bearer <token>
Idempotency-Key: 6f1c2d0e
User-Agent: shop-cli/2.4
X-Request-Id: req-7a91
X-Content-Type-Options: nosniff

{ "sku": "tea", "qty": 2, "ship": { "to": "198.51.100.7", "express": true }, "notes": ["gift", "no receipt"] }

HTTP/1.1 201 Created
Content-Type: application/json
Location: /v1/orders/o-7

{ "id": "o-7", "status": "open", "total": { "amount": 1840, "currency": "usd" } }
\`\`\`
`;
let dir = '', server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  const doc = parse(MD, { path: 'diff-http.dh.md' });
  const problems = check(doc);
  if (problems.length) throw new Error(problems.map((p) => `${p.line}: ${p.message}`).join('\n'));
  dir = mkdtempSync(join(tmpdir(), 'dh-diff-http-'));
  const entry = join(dir, 'fixture.ts');
  writeFileSync(entry, `import React from ${JSON.stringify(join(root, 'node_modules/react'))}; import { createRoot } from ${JSON.stringify(join(root, 'node_modules/react-dom/client'))}; import { DhDocument } from ${JSON.stringify(join(root, 'src/react/index'))}; import { parse } from ${JSON.stringify(join(root, 'src/index'))}; createRoot(document.getElementById('app')).render(React.createElement(DhDocument, { doc: parse(${JSON.stringify(MD)}, { path: 'diff-http.dh.md' }) }));`);
  const result = await Bun.build({ entrypoints: [entry], outdir: dir, target: 'browser', naming: '[name].[ext]' });
  if (!result.success) throw new Error(result.logs.join('\n'));
  writeFileSync(join(dir, 'styles.css'), buildCss() + '\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}');
  writeFileSync(join(dir, 'index.html'), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script src="fixture.js" type="module"></script>');
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch(req) { const path = new URL(req.url).pathname; const name = path === '/' ? 'index.html' : path.slice(1); if (!['index.html', 'fixture.js', 'styles.css'].includes(name)) return new Response('', { status: 404 }); return new Response(Bun.file(join(dir, name)), { headers: { 'Content-Type': name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types 'none'" } }); } });
  page = await launch(); await page.viewport(390, 844, true); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
async function load() { await page!.goto(`http://127.0.0.1:${server!.port}/`); for (let i = 0; i < 40; i++) { if (await page!.eval<any>('!!document.querySelector(".diff-wrap")')) return; await page!.sleep(50); } throw Error('the parts did not render'); }
/** a tap on the middle of the nth element a selector finds */
async function tap(selector: string, nth = 0) { const box = await page!.eval<{ x: number; y: number }>(`(()=>{const e=document.querySelectorAll(${JSON.stringify(selector)})[${nth}];if(!e)throw Error('missing '+${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`); await page!.touch('touchStart', [box]); await page!.touch('touchEnd', []); await page!.sleep(120); }
/** the state of one diff: its wrap, the button, whether the body scrolls, and whether every line keeps its cells at its top */
const diffState = (i: number) => page!.eval<any>(`(()=>{const root=document.querySelectorAll('.diff')[${i}];const body=root.querySelector('.diff-body');const btn=root.querySelector('.diff-wrap');const table=root.querySelector('.diff-u,.diff-sp');let top=0,rows=0,wrapped=0;for(const tr of table.querySelectorAll('tr.diff-l')){const tds=[...tr.children];const r=tr.getBoundingClientRect();rows++;const t=tds.find(td=>td.classList.contains('diff-t'));if(t.getBoundingClientRect().height>30)wrapped++;if(tds.every(td=>Math.abs(td.getBoundingClientRect().top-r.top)<1))top++;}return {wrap:root.dataset.wrap,label:btn?btn.textContent:null,pressed:btn?btn.getAttribute('aria-pressed'):null,scroll:body.scrollWidth>body.clientWidth+1,wrapped,rows,top,overflow:document.documentElement.scrollWidth>390};})()`);

describe.skipIf(!enabled)('diff wrap and compact http: 390 px browser touch', () => {
  test('a narrow diff does not wrap until the Wrap button is tapped; the numbers and the signs stay at the top of a wrapped line; 44 px targets', async () => {
    await load();
    const before = await diffState(0);
    expect(before.wrap).toBe('off'); expect(before.label).toBe('Wrap: off'); expect(before.scroll).toBe(true); expect(before.wrapped).toBe(0); expect(before.overflow).toBe(false);
    const sizes = await page!.eval<{drawn:number;hit:number;slim:boolean}[]>('[...document.querySelectorAll(".diff")[0].querySelectorAll(".diff-wrap, .diff-seg button")].map(e=>({drawn:e.getBoundingClientRect().height,hit:Math.max(e.getBoundingClientRect().height,parseFloat(getComputedStyle(e,"::after").height)||0),slim:e.matches(".diff-seg button")}))');
    expect(sizes.length).toBe(3);
    for (const size of sizes) { expect(size.hit).toBeGreaterThanOrEqual(44); if(size.slim)expect(size.drawn).toBe(44); }   // pass 21j: a switch button is itself 44 px on touch, the track and pill as tall
    await tap('.diff-wrap', 0);
    const on = await diffState(0);
    expect(on.wrap).toBe('on'); expect(on.label).toBe('Wrap: on'); expect(on.pressed).toBe('true');
    expect(on.scroll).toBe(false);                      // the table is one box wide: nothing to scroll sideways
    expect(on.wrapped).toBeGreaterThan(2);              // long lines wrap
    expect(on.top).toBe(on.rows); expect(on.rows).toBeGreaterThan(5);   // every line: its number and sign cells at its top
    expect(on.overflow).toBe(false);
    await tap('.diff-seg button', 1);    // split, still wrapped
    const split = await diffState(0);
    expect(split.scroll).toBe(false); expect(split.top).toBe(split.rows);
    await tap('.diff-wrap', 0);                     // back: never wrapped, also in split; the body scrolls
    const off = await diffState(0);
    expect(off.wrap).toBe('off'); expect(off.label).toBe('Wrap: off'); expect(off.wrapped).toBe(0); expect(off.scroll).toBe(true);
    // the author's wrap=on: wrapped from the start
    const fixed = await diffState(1);
    expect(fixed.wrap).toBe('on'); expect(fixed.pressed).toBe('true'); expect(fixed.scroll).toBe(false); expect(fixed.top).toBe(fixed.rows); expect(fixed.wrapped).toBeGreaterThan(2);
    await tap('.diff-wrap', 1);
    expect((await diffState(1)).wrap).toBe('off');
    // static: no button
    expect(await page!.eval<any>('!!document.querySelectorAll(".diff")[2].querySelector(".diff-wrap, button")')).toBe(false);
  });

  test('the http part is compact and keeps everything: Copy, the sections, the fields, the tree, the status chip, Reset', async () => {
    await load();
    const seen = await page!.eval<any>(`(()=>{const P=document.querySelector('.http');const H=s=>[...P.querySelectorAll(s)].map(e=>Math.round(e.getBoundingClientRect().height));const rows=[...P.querySelectorAll('.http-res .http-heads dl > div')].map(d=>{const dt=d.querySelector('dt').getBoundingClientRect(),dd=d.querySelector('dd').getBoundingClientRect();return dd.left>=dt.right&&Math.abs(dd.top-dt.top)<2;});const c=P.querySelector('.http-copy').getBoundingClientRect(),m=P.querySelector('.http-method').getBoundingClientRect(),u=P.querySelector('.http-url').getBoundingClientRect();return {h:Math.round(P.getBoundingClientRect().height),sec:H('.http-sec-h'),copy:H('.http-copy'),hint:Math.round(P.querySelector('.http-hint').getBoundingClientRect().height),cols:rows,arrow:!!P.querySelector('.http-arrow'),beside:Math.abs((c.top+c.bottom)/2-(m.top+m.bottom)/2)<3&&u.top>=c.bottom,overflow:document.documentElement.scrollWidth>390};})()`);
    expect(seen.sec.length).toBe(5);
    for (const h of seen.sec) expect(h).toBeGreaterThanOrEqual(44);
    expect(seen.copy[0]).toBeGreaterThanOrEqual(44);
    expect(seen.hint).toBeLessThanOrEqual(24);          // one line
    expect(seen.cols).toEqual([true, true]);            // a phone keeps each value beside its name
    expect(seen.arrow).toBe(false);
    expect(seen.beside).toBe(true);                     // the Copy button sits beside the method, the address under them
    expect(seen.overflow).toBe(false);
    expect(seen.h).toBeLessThanOrEqual(700);            // the sample as it starts (0.10.0 drew it about 800 px high)
    // the request headers: the fields, and a long name with its value under it
    await tap('.http-req .http-sec-h');
    expect(await page!.eval<any>(`document.querySelector('.http-req .http-sec-h').getAttribute('aria-expanded')`)).toBe('true');
    const heads = await page!.eval<any>(`(()=>{const fields=document.querySelectorAll('.http-req .http-heads input').length;const row=document.querySelector('.http-req .http-heads .is-long');const dt=row.querySelector('dt').getBoundingClientRect(),dd=row.querySelector('dd').getBoundingClientRect();return {fields,name:row.querySelector('dt').textContent,under:dd.top>=dt.bottom-1};})()`);
    expect(heads.fields).toBe(8); expect(heads.name).toBe('X-Content-Type-Options'); expect(heads.under).toBe(true);
    // Copy reacts to a tap (the clipboard may be refused in a headless browser: then it says so)
    await tap('.http-copy');
    expect(['Copied', 'Copy failed']).toContain(await page!.eval<string>(`document.querySelector('.http-copy').textContent`));
    // an edit: the curl follows and Reset comes, 44 px; Reset puts the author's request back
    await tap('.http-req .http-edit[aria-label="Value of dry_run"]');
    await page!.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
    await page!.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
    await page!.send('Input.insertText', { text: 'true' }); await page!.sleep(150);
    expect(await page!.eval<string>(`document.querySelector('.http-curl').textContent`)).toContain('dry_run=true');
    expect(await page!.eval<number>(`document.querySelector('.http-reset').getBoundingClientRect().height`)).toBeGreaterThanOrEqual(44);
    expect(await page!.eval<boolean>(`document.documentElement.scrollWidth>390`)).toBe(false);
    await tap('.http-reset');
    expect(await page!.eval<any>('!!document.querySelector(".http-reset")')).toBe(false);
    expect(await page!.eval<string>(`document.querySelector('.http-curl').textContent`)).toContain('dry_run=false');
  });
});

// Real touch input through Chrome's input pipeline. No mouse clicks.
import {afterAll,beforeAll,describe,expect,test} from 'bun:test';
import {which} from 'bun';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCss} from '../scripts/build-css';
import {launch,type Page} from '../scripts/cdp';
const enabled=!!which('google-chrome')&&process.env.DH_CDP_TEST!=='0';
const root=join(import.meta.dir,'..');
const MD=`# Data viewers

\`\`\`csv explore #csv columns=name,qty sort=-qty where="qty>1"
name,qty,region
tea,2,west
cup,1,east
blank,,east
pot,3,west
\`\`\`

\`\`\`json explore #json
{"items":[{"name":"tea","qty":2},{"name":"cup","qty":1}],"customer":{"name":"Ana"},"paid":true,".env":"config","file":".env",".[":[".[",".["]}
\`\`\`

\`\`\`log #log wrap=off fold=off
info ready
warn slow ${'a long message '.repeat(15)}
error timeout
error timeout again
@highlight line 2 [warn] "the first sign"
@highlight |= "timeout" [bad] "the request timed out"
\`\`\`

\`\`\`flame
0 120 request
  2 14 auth.check
  15 95 handler.order
\`\`\`
`;
let dir='',server:ReturnType<typeof Bun.serve>|null=null,page:Page|null=null;
beforeAll(async()=>{
 if(!enabled)return;
 dir=mkdtempSync(join(tmpdir(),'dh-data-viewers-'));
 const entry=join(dir,'fixture.ts');
 writeFileSync(entry,`import React from ${JSON.stringify(join(root,'node_modules/react'))}; import {createRoot} from ${JSON.stringify(join(root,'node_modules/react-dom/client'))}; import {DhDocument} from ${JSON.stringify(join(root,'src/react/index'))}; import {parse} from ${JSON.stringify(join(root,'src/index'))}; createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:parse(${JSON.stringify(MD)})}));`);
 const result=await Bun.build({entrypoints:[entry],outdir:dir,target:'browser',naming:'[name].[ext]'});
 if(!result.success)throw new Error(result.logs.join('\n'));
 writeFileSync(join(dir,'styles.css'),buildCss()+'\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}');
 writeFileSync(join(dir,'index.html'),'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script src="fixture.js" type="module"></script>');
 server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const path=new URL(req.url).pathname;const name=path==='/'?'index.html':path.slice(1);if(!['index.html','fixture.js','styles.css'].includes(name))return new Response('',{status:404});return new Response(Bun.file(join(dir,name)),{headers:{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types 'none'"}});}});
 page=await launch();await page.viewport(390,844,true);await page.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
},90000);
afterAll(async()=>{await page?.close();server?.stop(true);if(dir)rmSync(dir,{recursive:true,force:true});});
async function load(rich=true){await page!.goto(`http://127.0.0.1:${server!.port}/`);for(let i=0;i<40;i++){if(await page!.eval<any>('!!document.querySelector(".dh-menu-btn")')){if(rich){const count=await page!.eval<number>('[...document.querySelectorAll(".dx-switch")].map((e,i)=>{e.dataset.testView=String(i);return e;}).length');for(let n=0;n<count;n++)await tap(`.dx-switch[data-test-view="${n}"] button:nth-child(2)`);}return;}await page!.sleep(50);}throw Error('viewer did not render');}
async function tap(selector:string){const box=await page!.eval<{x:number;y:number}>(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('missing '+${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);await page!.touch('touchStart',[box]);await page!.touch('touchEnd',[]);await page!.sleep(80);}
async function input(selector:string,value:string){await tap(selector);await page!.send('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});await page!.send('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});await page!.send('Input.insertText',{text:value});await page!.sleep(80);}
const csv='.dx[data-lang="csv"]';
const toggleWrap=async()=>{await tap('.lg .dh-menu-btn');await tap('.dh-menu .lg-wrap');await tap('.dh-menu-x');};
const cells=()=>page!.eval<string[][]>(`[...document.querySelectorAll('${csv} tbody tr')].map(r=>[...r.cells].map(c=>c.textContent))`);
describe.skipIf(!enabled)('data viewers: 390px browser touch',()=>{
 test('data viewers open on Raw; a native tap selects Rich',async()=>{
  await load(false);expect(await page!.eval<string[]>(`[...document.querySelectorAll('.dx-switch [aria-pressed="true"]')].map(e=>e.textContent)`)).toEqual(['Raw','Raw']);
  await tap(`${csv} .dx-switch button:nth-child(2)`);expect(await cells()).toEqual([['pot','3'],['tea','2']]);
 });
 test('CSV has table controls; tap cycles sorting and picks columns; numeric and text filters work',async()=>{
  await load();expect(await cells()).toEqual([['pot','3'],['tea','2']]);
  expect(await page!.eval<any>(`document.querySelector('${csv} .dx-q')===null`)).toBe(true);
  await tap(`${csv} [aria-label="Sort by qty"]`);expect(await cells()).toEqual([['tea','2'],['pot','3']]); // descending -> off
  await tap(`${csv} [aria-label="Sort by qty"]`);expect(await page!.eval<any>(`document.querySelector('${csv} th:nth-child(2)').getAttribute('aria-sort')`)).toBe('ascending');
  await tap(`${csv} .dx-columns summary`);await tap(`${csv} .dx-column-options label:nth-child(1) input`);expect(await cells()).toEqual([['2'],['3']]);
  await tap(`${csv} .dx-filters summary`);await input(`${csv} [aria-label="Filter name"]`,'POT');expect(await cells()).toEqual([['3']]);
  await input(`${csv} [aria-label="Filter qty"]`,'4');expect(await cells()).toEqual([]);
 });
 test('changing contains to a number comparison clears text that cannot be a number',async()=>{
  await load();await tap(`${csv} .dx-filters summary`);
  const change=async(value:string)=>{await page!.eval<any>(`(()=>{const e=document.querySelector('${csv} [aria-label="Compare qty"]');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await page!.sleep(80);};
  await change('~');await input(`${csv} [aria-label="Filter qty"]`,'not a number');expect(await cells()).toEqual([]);
  await change('>');
  expect(await page!.eval<any>(`document.querySelector('${csv} [aria-label="Filter qty"]').value`)).toBe('');
  expect((await cells()).length).toBe(4);
 });
 test('one field searches keys and values, switches to jq, recovers from an error and starter chips run jq',async()=>{
  await load();const box='.dx[data-lang="json"]';expect(await page!.eval<any>(`document.querySelectorAll('${box} input').length`)).toBe(1);
  await input(`${box} input`,'Ana');expect(await page!.eval<any>(`document.querySelector('${box} .dx-count-hits').textContent`)).toContain('1 match');expect(await page!.eval<any>(`document.querySelector('${box} .is-hit').textContent`)).toContain('Ana');
  await input(`${box} input`,'.items | length');expect(await page!.eval<any>(`document.querySelector('${box} .dx-lab').textContent`)).toBe('jq');expect(await page!.eval<any>(`document.querySelector('${box} .dx-number').textContent`)).toBe('2');
  await input(`${box} input`,'.[');expect(await page!.eval<any>(`document.querySelector('${box} .dx-status').textContent`)).toContain('Not jq; 3 text matches');
  await tap(`${box} .dx-chip`);expect(await page!.eval<any>(`document.querySelector('${box} input').value`)).toBe('. | keys');expect(await page!.eval<any>(`!!document.querySelector('${box} .dx-err')`)).toBe(false);
 });
 test('leading quotes search dot names; invalid jq falls back to text, but runtime errors stay errors',async()=>{
  await load();const box='.dx[data-lang="json"]';
  for(const text of ['".env"','".env']){
   await input(`${box} input`,text);
   expect(await page!.eval<any>(`document.querySelector('${box} .dx-count-hits').textContent`)).toContain('2 matches');
   expect(await page!.eval<any>(`document.querySelector('${box} .is-hit').textContent`)).toContain('.env');
  }
  await input(`${box} input`,'.[');
  expect(await page!.eval<any>(`document.querySelector('${box} .dx-status').textContent`)).toContain('Not jq; 3 text matches');
  expect(await page!.eval<any>(`document.querySelectorAll('${box} .is-hit').length`)).toBe(3);
  await input(`${box} input`,'.items | tonumber');
  expect(await page!.eval<any>(`document.querySelector('${box} .dx-err').textContent`)).toContain('jq error');
 });
 test('new CSV and log controls have 44px touch targets',async()=>{
  await load();
  await tap(`${csv} .dx-columns summary`);await tap(`${csv} .dx-filters summary`);
  const sizes=async(selector:string)=>page!.eval<number[]>(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(e=>{const r=e.getBoundingClientRect(),p=getComputedStyle(e,'::after');return Math.max(r.height,p.content!=='none'?parseFloat(p.height)||0:0);})`);
  for(const selector of ['.dx-sort','.dx-filter select','.dx-columns summary','.dx-filters summary','.dx-column-options label','.dx-input','.dx-chip','.dh-menu-btn']){
   const values=await sizes(selector);expect(values.length).toBeGreaterThan(0);
   for(const h of values)expect(h).toBeGreaterThanOrEqual(44);
  }
  // the H tag is drawn small (24 px, so tagged lines are no taller than in 0.9.0); its ::after gives a 44 x 44 px hit area: a tap 20 px above or below its centre, or 20 px to either side, still lands on a tag (two tagged lines next to each other share the space between them)
  const hits=await page!.eval<string[]>(`[...document.querySelectorAll(".lg-why")].map((e)=>{e.scrollIntoView({block:"center",inline:"nearest"});const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return [[x,y-20],[x,y+20],[x-20,y],[x+20,y]].map(([px,py])=>{const h=document.elementFromPoint(px,py);return h?.closest(".lg-why")?"ok":(h?h.className:"none")}).join(",")})`);
  for(const h of hits)expect(h).toBe("ok,ok,ok,ok");
  await tap('.lg-why');
  for(const height of await sizes('.lg-note .lg-btn'))expect(height).toBeGreaterThanOrEqual(44);
  await tap('.lg-note .lg-btn');
  for(const height of await sizes('.lg-status + .lg-btn'))expect(height).toBeGreaterThanOrEqual(44);
 });
 test('coarse-pointer CSV, search, flame and log inputs use at least 16px text',async()=>{
  await load();await tap(`${csv} .dx-filters summary`);
  expect(await page!.eval<any>('matchMedia("(pointer: coarse)").matches')).toBe(true);
  for(const selector of ['.dx-input','.dx-filter select','.lg-bar input','.flame-search input']){
   const fonts=await page!.eval<number[]>(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(e=>parseFloat(getComputedStyle(e).fontSize))`);
   expect(fonts.length).toBeGreaterThan(0);
   for(const size of fonts)expect(size).toBeGreaterThanOrEqual(16);
  }
 });
 test('highlight cards move focus, restore it on close, and never add a log list item',async()=>{
  await load();
  const count=await page!.eval<number>('document.querySelector(".lg-lines").children.length');
  const line='.lg-line[data-n="2"]',tag=line+' .lg-why';
  expect(await page!.eval<any>(`(()=>{const line=document.querySelector('${line}'),tag=document.querySelector('${tag}');return !!tag.id&&line.getAttribute('aria-describedby').split(' ').includes(tag.id);})()`)).toBe(true);
  for(const origin of [tag,line]){
   await page!.send('Page.bringToFront');
   await page!.eval<any>(`document.querySelector('${origin}').focus()`);
   await page!.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
   await page!.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await page!.sleep(100);
   expect(await page!.eval<any>('document.activeElement===document.querySelector(".lg-note [role=heading]")'),origin).toBe(true);
   expect(await page!.eval<any>('document.getElementById(document.activeElement.getAttribute("aria-describedby")).textContent')).toContain('the first sign');
   expect(await page!.eval<any>('document.querySelector(".lg-note").closest(".lg-lines")===null')).toBe(true);
   expect(await page!.eval<number>('document.querySelector(".lg-lines").children.length')).toBe(count);
   await tap('.lg-note .lg-btn:last-child');
   expect(await page!.eval<any>(`document.activeElement===document.querySelector('${origin}')`)).toBe(true);
  }
  // the highlight options live in the options menu now: opening one closes the sheet and focus returns to the Options button when the card closes
  await tap('.lg .dh-menu-btn');await tap('.dh-menu .lg-hl');expect(await page!.eval<any>('document.activeElement===document.querySelector(".lg-note [role=heading]")')).toBe(true);
  await tap('.lg-note .lg-btn:last-child');expect(await page!.eval<any>('document.activeElement===document.querySelector(".lg .dh-menu-btn")')).toBe(true);
 });
 test('compact log markers open a reason card; show-only and wrap toggles work by touch',async()=>{
  await load();expect(await page!.eval<any>(`document.querySelector('.lg').dataset.wrap`)).toBe('off');expect(await page!.eval<any>(`document.querySelector('.lg-lines').scrollWidth>document.querySelector('.lg-lines').clientWidth`)).toBe(true);
  await toggleWrap();expect(await page!.eval<any>(`document.querySelector('.lg').dataset.wrap`)).toBe('on');expect(await page!.eval<any>(`document.querySelector('.lg-lines').scrollWidth<=document.querySelector('.lg-lines').clientWidth+1`)).toBe(true);
  expect(await page!.eval<any>(`document.querySelector('.lg-why').textContent`)).toBe('H1');
  await tap('.lg-line[data-n="2"] .lg-msg');expect(await page!.eval<any>(`document.querySelector('.lg-note').textContent`)).toContain('the first sign');
  await tap('.lg-note .lg-btn');expect(await page!.eval<any>(`document.querySelectorAll('.lg-line').length`)).toBe(1);
  await tap('.lg-status + .lg-btn');expect(await page!.eval<any>(`document.querySelectorAll('.lg-line').length`)).toBe(4);
  await toggleWrap();await tap('.lg-line[data-n="3"] .lg-why');
  const card=await page!.eval<{x:number;right:number;reason:string}>(`(()=>{const el=document.querySelector('.lg-card'),r=el.getBoundingClientRect();return {x:r.x,right:r.right,reason:el.textContent};})()`);
  expect(card.reason).toContain('the request timed out');expect(card.x).toBeGreaterThanOrEqual(0);expect(card.right).toBeLessThanOrEqual(390);
 });
 test('the starter chips stay on one scrolling row without page overflow (the log options, key and levels moved into the options menu)',async()=>{
  await load();const seen=await page!.eval<{rows:number[];overflow:boolean}>(`(()=>{const rows=['.dx-chips'].map(s=>new Set([...document.querySelector(s).children].map(e=>Math.round(e.getBoundingClientRect().top))).size);return {rows,overflow:document.documentElement.scrollWidth>390};})()`);
  expect(seen.rows).toEqual([1]);expect(seen.overflow).toBe(false);
 });
});

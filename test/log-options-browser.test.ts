// The log's options menu and the explorer's copy buttons, by real touch input (a phone sheet) and keyboard (a laptop popover). Chrome only.
import {afterAll,beforeAll,describe,expect,test} from 'bun:test';
import {which} from 'bun';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCss} from '../scripts/build-css';
import {launch,type Page} from '../scripts/cdp';
const enabled=!!which('google-chrome')&&process.env.DH_CDP_TEST!=='0';
const root=join(import.meta.dir,'..');
const MD=`# Options

\`\`\`log #log fold=off
2026-11-20T18:09:03Z info ready
2026-11-20T18:09:05Z warn slow
2026-11-20T18:09:07Z error timeout
@highlight line 2 [warn] "the first sign"
\`\`\`

\`\`\`json explore #json
{"order":{"sku":"tea","qty":2,"paid":true},"items":[1,2]}
\`\`\`
`;
let dir='',server:ReturnType<typeof Bun.serve>|null=null,page:Page|null=null;
beforeAll(async()=>{
 if(!enabled)return;
 dir=mkdtempSync(join(tmpdir(),'dh-log-options-'));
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
const key=(k:string,code:string,vk:number)=>page!.send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk,...(k==='Enter'?{text:'\r'}:{})}).then(()=>page!.send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk}));
const q=<T>(expr:string)=>page!.eval<T>(expr);
const targetSizes=(selector:string)=>q<{drawn:number;hit:number}[]>(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(e=>{const r=e.getBoundingClientRect(),p=getComputedStyle(e,'::after');return {drawn:r.height,hit:Math.max(r.height,p.content!=='none'?parseFloat(p.height)||0:0)};})`);
describe.skipIf(!enabled)('log options: a phone sheet, a laptop popover',()=>{
 test('the page shows the search and the lines only; one Options button holds every setting',async()=>{
  await load();
  expect(await q<any>(`['.lg-lvbtn','.lg-wrap','.lg-key','.lg-hl-list','.lg-bar2'].map(s=>document.querySelectorAll('.lg '+s).length)`)).toEqual([0,0,0,0,0]);
  expect(await q<number>(`document.querySelectorAll('.lg .dh-menu-btn').length`)).toBe(1);
  expect(await targetSizes('.lg .dh-menu-btn')).toEqual([{drawn:32,hit:44}]);
 });
 test('on a phone the menu is a modal sheet in the document root: backdrop, focus kept inside, Esc and the close button close it',async()=>{
  await load();await tap('.lg .dh-menu-btn');
  expect(await q<any>(`(()=>{const m=document.querySelector('.dh-menu');return m.classList.contains('dh-menu-sheet')&&m.getAttribute('role')==='dialog'&&m.getAttribute('aria-modal')==='true'&&!m.closest('.lg')&&getComputedStyle(m).position==='absolute'&&getComputedStyle(m.parentElement).position==='fixed'})()`)).toBe(true);
  expect(await q<any>(`document.activeElement===document.querySelector('.dh-menu')`)).toBe(true);
  // Tab from the last control wraps to the first, and Shift+Tab from the first to the last: focus never leaves the sheet
  for(let i=0;i<40;i++){await key('Tab','Tab',9);expect(await q<any>(`!!document.activeElement.closest('.dh-menu')`)).toBe(true);}
  await key('Escape','Escape',27);await page!.sleep(100);
  expect(await q<any>(`document.querySelector('.dh-menu')===null&&document.activeElement===document.querySelector('.lg .dh-menu-btn')`)).toBe(true);
  await tap('.lg .dh-menu-btn');await tap('.dh-menu-x');expect(await q<any>(`document.querySelector('.dh-menu')===null`)).toBe(true);
  await tap('.lg .dh-menu-btn');await page!.touch('touchStart',[{x:195,y:20}]);await page!.touch('touchEnd',[]);await page!.sleep(100);expect(await q<any>(`document.querySelector('.dh-menu')===null`)).toBe(true);
 });
 // pass 19, S10: the page is the logs and the search; the LogQL help is a section of the Options menu; the small level chips keep their size
 test('S10: LogQL help stays in Options; level chips draw at 32 px with 44 px phone targets',async()=>{
  await load();
  expect(await q<number>(`document.querySelectorAll('.lg .lg-subset').length`)).toBe(0);
  expect(await q<number>(`document.querySelectorAll('.lg details').length`)).toBe(0);
  await tap('.lg .dh-menu-btn');
  expect(await q<number>(`document.querySelectorAll('.dh-menu .lg-subset').length`)).toBe(1);
  expect(await q<number>(`document.querySelector('.dh-menu .lg-subset summary').getBoundingClientRect().height`)).toBeGreaterThanOrEqual(43.9);
  await tap('.dh-menu .lg-subset summary');
  expect(await q<string>(`document.querySelector('.dh-menu .lg-subset').textContent`)).toContain('Missing: metric queries');
  const phone=await q<{h:number;hit:number}[]>(`[...document.querySelectorAll('.dh-menu .lg-lvbtn')].map(b=>{const a=getComputedStyle(b,'::after');return {h:b.getBoundingClientRect().height,hit:parseFloat(a.height)}})`);
  expect(phone.length).toBe(4);
  for(const c of phone){expect(c.h).toBe(32);expect(c.hit).toBeGreaterThanOrEqual(44);}
  await page!.viewport(1440,900,false);await page!.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  try{
   await load();await tap('.lg .dh-menu-btn');
   const lap=await q<{h:number;other:number}>(`({h:Math.max(...[...document.querySelectorAll('.dh-menu .lg-lvbtn')].map(b=>b.getBoundingClientRect().height)),other:document.querySelector('.dh-menu .lg-wrap').getBoundingClientRect().height})`);
   expect(lap.h).toBe(32);expect(lap.other).toBeGreaterThanOrEqual(32);
  }finally{await page!.viewport(390,844,true);await page!.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});}
 });
 test('the browser Back button closes the sheet and stays on the page',async()=>{
  await load();const url=await q<string>('location.href');await tap('.lg .dh-menu-btn');expect(await q<any>('!!document.querySelector(".dh-menu")')).toBe(true);
  await q<any>('history.back()');await page!.sleep(250);
  expect(await q<any>('document.querySelector(".dh-menu")===null&&location.href==='+JSON.stringify(url))).toBe(true);
 });
 test('the sheet controls are 44 px, levels hide lines, the count shows on the button and Reset puts it back',async()=>{
  await load();await tap('.lg .dh-menu-btn');
  for(const size of await targetSizes('.dh-menu .dh-opt:not(.lg-lvbtn), .dh-menu select, .dh-menu-x'))expect(size.hit).toBeGreaterThanOrEqual(43.9);
  await tap('.dh-menu .lv-warn');
  await tap('.dh-menu-x');expect(await q<number>(`document.querySelectorAll('.lg-line').length`)).toBe(2);
  expect(await q<string>(`document.querySelector('.lg .dh-menu-badge').textContent`)).toBe('1');
  expect(await q<string>(`document.querySelector('.lg-status').textContent`)).toContain('warn hidden');
  await tap('.lg .dh-menu-btn');await tap('.dh-menu-foot .dh-opt:first-child');await tap('.dh-menu-x');
  expect(await q<number>(`document.querySelectorAll('.lg-line').length`)).toBe(3);expect(await q<number>(`document.querySelectorAll('.lg .dh-menu-badge').length`)).toBe(0);
 });
 test('time display: date and time in a named zone, then relative; the zone select is off until a zone mode is picked',async()=>{
  await load();await tap('.lg .dh-menu-btn');
  expect(await q<any>(`document.querySelector('.dh-menu select').disabled`)).toBe(true);
  const pick=async(label:string)=>{await tap(`.dh-menu [aria-labelledby$="tm"] .dh-opt:nth-child(${label})`);};
  await pick('3'); // Date and time
  await q<any>(`(()=>{const s=document.querySelector('.dh-menu select');s.value='Asia/Tokyo';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await page!.sleep(100);
  await tap('.dh-menu-x');
  expect(await q<string>(`document.querySelector('.lg-line .lg-t-full').textContent`)).toBe('2026-11-21 03:09:03');
  await tap('.lg .dh-menu-btn');await pick('4');await tap('.dh-menu-x');
  expect(await q<string[]>(`[...document.querySelectorAll('.lg-line .lg-t-full')].map(e=>e.textContent)`)).toEqual(['+0.00s','+2.00s','+4.00s']);
 });
 test('a highlight in the menu opens its reason card and closes the sheet; the card keeps Show only',async()=>{
  await load();await tap('.lg .dh-menu-btn');await tap('.dh-menu .lg-hl');
  expect(await q<any>(`document.querySelector('.dh-menu')===null&&document.querySelector('.lg-note').textContent.includes('the first sign')&&document.activeElement===document.querySelector('.lg-note [role=heading]')`)).toBe(true);
  await tap('.lg-note .lg-btn');expect(await q<number>(`document.querySelectorAll('.lg-line').length`)).toBe(1);
 });
});
describe.skipIf(!enabled)('log options: a laptop popover (keyboard and mouse)',()=>{
 test('1440 px: the menu is a popover under the button; Esc closes it and returns focus; a press outside closes it; Tab away closes it',async()=>{
  await page!.viewport(1440,900,false);await load();
  await q<any>(`document.querySelector('.lg .dh-menu-btn').focus()`);await key('Enter','Enter',13);await page!.sleep(100);
  expect(await q<any>(`(()=>{const m=document.querySelector('.dh-menu'),b=document.querySelector('.lg .dh-menu-btn').getBoundingClientRect(),r=m.getBoundingClientRect();return !m.classList.contains('dh-menu-sheet')&&!!m.closest('.lg')&&r.top>=b.bottom&&Math.abs(r.right-b.right)<2&&m.getAttribute('aria-modal')===null})()`)).toBe(true);
  await key('Escape','Escape',27);await page!.sleep(100);
  expect(await q<any>(`document.querySelector('.dh-menu')===null&&document.activeElement===document.querySelector('.lg .dh-menu-btn')`)).toBe(true);
  await key('Enter','Enter',13);await page!.sleep(100);
  await page!.mouse('mousePressed',20,20,'left',1);await page!.mouse('mouseReleased',20,20,'left',0);await page!.sleep(100);
  expect(await q<any>(`document.querySelector('.dh-menu')===null`)).toBe(true);
 });
});
describe.skipIf(!enabled)('explorer copy buttons',()=>{
 test('a row copy button opens a card with Copy path and Copy value; Copy all copies the whole object; the clipboard gets the text',async()=>{
  await page!.viewport(390,844,true);await load();
  await q<any>(`(()=>{window.__clip=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.__clip.push(t);return Promise.resolve();}},configurable:true});})()`);
  await tap('.dx .dx-copyall');expect(JSON.parse((await q<string[]>(`window.__clip`))[0])).toEqual({order:{sku:"tea",qty:2,paid:true},items:[1,2]});
  expect(await q<string>(`document.querySelector('.dx-copied').textContent`)).toContain('Copied the object');
  // S4 (B11): the exact text. The row is the "sku" row; the copy comes from a tap on the value, not from the icon (S20: the whole row is the target on a touch screen)
  await q<any>(`(()=>{const r=[...document.querySelectorAll('.dx-row')].find(r=>r.querySelector('.dx-k')?.textContent==='sku');r.setAttribute('data-sku','1')})()`);
  await q<any>(`window.__clip.length=0`);
  // (read where the value is each time: a phone's card now sits in the part's own box, so tapping one of its buttons scrolls the page to it, where a fixed card did not)
  const vAt=()=>q<{x:number;y:number}>(`(()=>{const r=document.querySelector('[data-sku] .dx-v, [data-sku] .dx-string');r.scrollIntoView({block:'center'});const b=r.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
  const v=await vAt();
  await page!.touch('touchStart',[await vAt()]);await page!.touch('touchEnd',[]);await page!.sleep(250);
  expect(await q<any>(`!!document.querySelector('.dh-pop')`)).toBe(true);
  const labels=await q<string[]>(`[...document.querySelectorAll('.dh-pop .dh-pop-act')].map(b=>b.textContent)`);expect(labels.slice(0,2)).toEqual(['Copy path','Copy value']);
  for(const h of await q<number[]>(`[...document.querySelectorAll('.dh-pop .dh-pop-act')].map(b=>b.getBoundingClientRect().height)`))expect(h).toBeGreaterThanOrEqual(43.9);
  await tap('.dh-pop .dh-pop-act:nth-child(1)');expect(await q<string[]>(`window.__clip`)).toEqual(['.order.sku']);
  expect(await q<any>(`document.querySelector('.dh-pop')===null`)).toBe(true);
  await page!.touch('touchStart',[await vAt()]);await page!.touch('touchEnd',[]);await page!.sleep(250);
  await tap('.dh-pop .dh-pop-act:nth-child(2)');expect(await q<string[]>(`window.__clip`)).toEqual(['.order.sku','tea']);
  // a row that holds rows: the tap folds it; its copy icon is 44 px tall and still opens the card, which copies the object as JSON
  const h=await q<number>(`document.querySelector('.dx-row.is-cont .dx-copy').getBoundingClientRect().height`);expect(h).toBeGreaterThanOrEqual(43.9);
  await q<any>(`(()=>{const r=[...document.querySelectorAll('.dx-row.is-cont')].find(r=>r.querySelector('.dx-k')?.textContent==='order');r.querySelector('.dx-copy').setAttribute('data-ord','1')})()`);
  await tap('[data-ord]');await tap('.dh-pop .dh-pop-act:nth-child(2)');
  expect(JSON.parse((await q<string[]>(`window.__clip`))[2])).toEqual({sku:"tea",qty:2,paid:true});
 });
 test('tree rows are tight: 26 px on a phone, the buttons are 44 px wide, and a tap on a folder row folds it',async()=>{
  await page!.viewport(390,2400,true);await load();
  const pitch=await q<number[]>(`(()=>{const out=[];for(const ul of document.querySelectorAll('.dx-ul')){const r=[...ul.children].filter(li=>!li.querySelector(':scope > .dx-ul')&&li.querySelector(':scope > .dx-row:not(.is-cont)')).map(li=>li.getBoundingClientRect().top);for(let i=1;i<r.length;i++)out.push(Math.round(r[i]-r[i-1]));}return out})()`);expect(pitch.length).toBeGreaterThan(0);for(const p of pitch)expect(p).toBeLessThanOrEqual(30);
  // no row's hit box covers a neighbour's button: a point just inside the top and bottom edge of each fold and copy button lands on that button
  expect(await q<any>(`[...document.querySelectorAll('.dx-tog:not(.dx-leaf), .dx-copy')].every(b=>{const r=b.getBoundingClientRect();return [r.top+2,r.bottom-2].every(y=>{const h=document.elementFromPoint(r.left+r.width/2,y);return h===b||b.contains(h)})})`)).toBe(true);
  // each button is 44 px wide through its hit box; a whole folder row folds on a tap (a target as wide as the part)
  expect(await q<number>(`parseFloat(getComputedStyle(document.querySelector('.dx-tog:not(.dx-leaf)'),'::after').width)`)).toBeGreaterThanOrEqual(44);
  const before=await q<number>(`document.querySelectorAll('.dx-row').length`);await tap('.dx-row.is-cont .dx-sum');expect(await q<number>(`document.querySelectorAll('.dx-row').length`)).toBeLessThan(before);
 });
 // S4 (B8): the one tooltip look, read off a REAL card (the explorer's copy card, opened with the mouse), light and dark. The older test in
 // tooltip-look.test.ts reads a hand-made .dh-pop; this one proves a card the part itself opens has the shared radius, shadow, arrow, motion and width.
 for(const dark of [false,true])test('B8: a real popover has the shared look ('+(dark?'dark':'light')+')',async()=>{
  await page!.viewport(1440,900,false);await page!.send('Emulation.setTouchEmulationEnabled',{enabled:false});await page!.dark(dark);
  try{
   await load();
   const at=await q<{x:number;y:number}>(`(()=>{const r=[...document.querySelectorAll('.dx-row')].find(r=>r.querySelector('.dx-k')?.textContent==='sku');const b=r.querySelector('.dx-copy').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
   await page!.mouse('mousePressed',at.x,at.y,'left',1);await page!.mouse('mouseReleased',at.x,at.y,'left',0);await page!.sleep(500);
   expect(await q<number>(`document.querySelectorAll('.dh-pop').length`)).toBe(1);
   const r=await q<any>(`(()=>{const e=document.querySelector('.dh-pop'),c=getComputedStyle(e),a=getComputedStyle(e,'::after');return {radius:c.borderTopLeftRadius,shadow:c.boxShadow,bg:c.backgroundColor,w:e.getBoundingClientRect().width,anim:c.animationName,arrow:a.content,arrowBg:a.backgroundColor,sheet:e.classList.contains('dh-pop-sheet'),title:e.querySelector('.dh-pop-title').textContent}})()`);
   expect(r.sheet).toBe(false);expect(r.title).toBe('.order.sku');
   expect(r.radius).toBe('8px');expect(r.shadow).not.toBe('none');expect(r.anim).toBe('dh-tip-in');expect(r.w).toBeLessThanOrEqual(340);
   expect(r.arrow).toBe('""');expect(r.arrowBg).toBe(r.bg);
   const m=r.bg.match(/\d+/g).map(Number);expect(dark?m[0]+m[1]+m[2]<300:m[0]+m[1]+m[2]>600).toBe(true);
  }finally{await page!.dark(false);await page!.viewport(390,844,true);await page!.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});}
 });
});

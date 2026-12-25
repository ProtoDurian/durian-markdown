// Pass 21e, Kirin on 0.12.0: "Arcs between places doesn't load the globe, it's just stuck." A map with arcs but no filled region and
// no `globe` line shows the Globe button (arcs may span the world), but the world's boundaries were decoded only for a map with
// regions or a globe from the start (needsLand). The globe got no land, its three.js start returned before it began, and the stage
// stayed an empty canvas (300 x 150, nothing painted, no error, no fallback) for ever. Here every kind of map that shows the
// Globe button is switched to the globe by a click, and its sphere must start (data-gl="ready"), paint, and show the land (data-land); back to the flat map and
// to the globe again must work too. Real Chrome (scripts/cdp, SwiftShader WebGL).
import {afterAll,beforeAll,describe,expect,test} from 'bun:test';
import {which} from 'bun';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCss} from '../scripts/build-css';
import {launch,type Page} from '../scripts/cdp';
const enabled=!!which('google-chrome')&&process.env.DH_CDP_TEST!=='0';
const root=join(import.meta.dir,'..');
const MD=['# Maps','',
 '```map title="Arcs only"','place sfo "San Francisco" 37.77, -122.42 [c1]','place nyc "New York" 40.71, -74.0 [c2]','place fra "Frankfurt" 50.11, 8.68 [c3]',
 'arc sfo -> nyc 180 id=a1','arc nyc -> fra 95 id=a2','```','',
 '```map title="Region arcs"','arc DE -> US 160 [c2]','arc DE -> FR 120 [c3]','```','',
 '```map title="Regions"','fill US 160','fill FR 120','arc DE -> US 160','```',''].join('\n');
let dir='',server:ReturnType<typeof Bun.serve>|null=null,page:Page|null=null;
beforeAll(async()=>{
 if(!enabled)return;
 dir=mkdtempSync(join(tmpdir(),'dh-map-globe-switch-'));
 const entry=join(dir,'fixture.ts');
 writeFileSync(entry,`import React from ${JSON.stringify(join(root,'node_modules/react'))}; import {createRoot} from ${JSON.stringify(join(root,'node_modules/react-dom/client'))}; import {DhDocument} from ${JSON.stringify(join(root,'src/react/index'))}; import {parse} from ${JSON.stringify(join(root,'src/index'))}; addEventListener('error',e=>(window as any).__errs.push(String(e.message))); createRoot(document.getElementById('app')!).render(React.createElement(DhDocument,{doc:parse(${JSON.stringify(MD)})}));`);
 const result=await Bun.build({entrypoints:[entry],outdir:dir,target:'browser',naming:'[name].[ext]',splitting:true});
 if(!result.success)throw new Error(result.logs.join('\n'));
 writeFileSync(join(dir,'styles.css'),buildCss()+'\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}');
 writeFileSync(join(dir,'index.html'),'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><script>window.__errs=[];</script><main id="app"></main><script type="module" src="fixture.js"></script>');
 server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const name=new URL(req.url).pathname.slice(1)||'index.html';
  if(name.includes('..')||name.includes('/'))return new Response('',{status:404});
  const f=Bun.file(join(dir,name));return f.exists().then(ok=>ok?new Response(f,{headers:{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html'}}):new Response('',{status:404}));}});
 page=await launch();
},90000);
afterAll(async()=>{await page?.close();server?.stop(true);if(dir)rmSync(dir,{recursive:true,force:true});});
const q=<T>(expr:string)=>page!.eval<T>(expr);
const map=(title:string)=>`[...document.querySelectorAll('.map[data-dh-part="map"]')].find(m=>m.querySelector('.map-title')?.textContent===${JSON.stringify(title)})`;
/** click the map's Globe / Flat map button, as a mouse does */
async function press(title:string){
 const b=await q<{x:number;y:number}>(`(()=>{const e=${map(title)}.querySelector('.map-mode');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
 await page!.mouse('mouseMoved',b.x,b.y);await page!.mouse('mousePressed',b.x,b.y,'left',1);await page!.mouse('mouseReleased',b.x,b.y,'left',0);
}
/** the globe's state: started (data-gl), its canvas size, and how many of its pixels are painted */
const globe=(title:string)=>q<{gl:string|null;land:string|null;w:number;h:number;painted:number;loading:boolean}>(`(()=>{const m=${map(title)};const s=m.querySelector('.map-stage.is-globe');const c=m.querySelector('.map-globe-wrap canvas');
 let painted=0;if(c&&c.width>0&&c.height>0){const t=document.createElement('canvas');t.width=c.width;t.height=c.height;const x=t.getContext('2d');x.drawImage(c,0,0);const d=x.getImageData(0,0,t.width,t.height).data;for(let i=3;i<d.length;i+=4)if(d[i]>0)painted++;}
 return {gl:s?.dataset.gl??null,land:s?.dataset.land??null,w:c?.width??0,h:c?.height??0,painted,loading:!!m.querySelector('.is-loading')};})()`);
async function started(title:string){
 for(let i=0;i<160;i++){const g=await globe(title);if(g.gl==='ready'&&g.painted>0)return g;await page!.sleep(50);}
 return globe(title);
}
describe('the Globe button starts the globe',()=>{
 for(const title of ['Arcs only','Region arcs','Regions'])
 test.skipIf(!enabled)(`${title}: the globe starts and paints, and again after the flat map`,async()=>{
  await page!.viewport(1280,900);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for(let i=0;i<100;i++){if(await q<boolean>(`!!(${map(title)})?.querySelector('.map-mode')`))break;await page!.sleep(50);}
  expect(await q<string>(`${map(title)}.querySelector('.map-mode').textContent`)).toBe('Globe');
  await press(title);
  const g=await started(title);
  expect(g.gl).toBe('ready');
  expect(g.land).toBe('world'); // the sphere shows the world's land, not the ocean alone
  expect(g.w).toBeGreaterThan(300);
  expect(g.painted).toBeGreaterThan(g.w*g.h*0.1);
  expect(g.loading).toBe(false);
  // back to the flat map and to the globe again
  await press(title);
  expect(await q<string>(`${map(title)}.getAttribute('data-based')`)).not.toBe('globe');
  await press(title);
  const again=await started(title);
  expect(again.gl).toBe('ready');
  expect(again.land).toBe('world');
  expect(again.painted).toBeGreaterThan(again.w*again.h*0.1);
  expect(await q<string[]>(`window.__errs`)).toEqual([]);
 },60000);
 // pass 21j: the globe's loop asked for 60 empty frames a second for as long as the page was open, wherever the reader was
 test.skipIf(!enabled)('away from the screen the globe asks for no frames; back on it, it turns again',async()=>{
  await page!.viewport(1280,900);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for(let i=0;i<100;i++){if(await q<boolean>(`!!(${map('Arcs only')})?.querySelector('.map-mode')`))break;await page!.sleep(50);}
  await press('Arcs only');expect((await started('Arcs only')).gl).toBe('ready');
  await page!.eval(`(()=>{const d=document.createElement('div');d.style.height='4000px';document.body.append(d);const raf=window.requestAnimationFrame.bind(window);window.__raf=0;window.requestAnimationFrame=f=>{window.__raf++;return raf(f);};})()`);
  const frames=(y:string)=>page!.eval<number>(`new Promise(r=>{scrollTo(0,${y});setTimeout(()=>{window.__raf=0;setTimeout(()=>r(window.__raf),1000);},800);})`);
  expect(await frames('document.documentElement.scrollHeight')).toBe(0);
  expect(await frames('0')).toBeGreaterThan(5);
 },60000);
});

// Pass 21d, lane MAP: the map zooms like Google Maps. During a gesture (Ctrl + wheel, a pinch, + / -, a drag, arrows, the eased
// camera) and a resize, the drawn layers move and scale with ONE css transform; React does not redraw the map and the base map
// (tiles) gets no new view until the gesture settles (about 150 ms idle), then one commit. Pins and labels keep their screen size.
// Real Chrome (scripts/cdp). The base is a fake provider that counts setView and resize calls; "React redrew" is read as any DOM
// change inside the stage other than the transform on the moving wrapper and the pin layer.
import {afterAll,beforeAll,describe,expect,test} from 'bun:test';
import {which} from 'bun';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCss} from '../scripts/build-css';
import {launch,type Page} from '../scripts/cdp';
const enabled=!!which('google-chrome')&&process.env.DH_CDP_TEST!=='0';
const root=join(import.meta.dir,'..');
const MD=['# Maps','','```map title="Lunch"','place office "Office" 37.7897, -122.3972','place cafe "Blue Cafe" 37.7880, -122.4010 [c3]','route walk "Walk" by=walk [acc]: office -> cafe','area zone "Zone" [warn]: 37.791, -122.401; 37.791, -122.394; 37.786, -122.394','```','',
 '```map title="Regions" unit="people"','fill DE 84','fill FR 68','fill PL 37','```',''].join('\n');
// each map's base counts its own calls (on its .map-base element)
const HOST=`({provider:'tiles',attribution:'test tiles',openBasemap:async(el)=>{const c=el.__c={setView:0,resize:0,last:null};const d=document.createElement('div');d.className='fake-tiles';d.style.cssText='position:absolute;inset:0;background:repeating-linear-gradient(45deg,#8a8 0 10px,#686 10px 20px)';el.append(d);return {setView(v){c.setView++;c.last=v;},resize(){c.resize++;},destroy(){}};}})`;
let dir='',server:ReturnType<typeof Bun.serve>|null=null,page:Page|null=null;
beforeAll(async()=>{
 if(!enabled)return;
 dir=mkdtempSync(join(tmpdir(),'dh-map-gesture-'));
 const entry=join(dir,'fixture.ts');
 writeFileSync(entry,`import React from ${JSON.stringify(join(root,'node_modules/react'))}; import {createRoot} from ${JSON.stringify(join(root,'node_modules/react-dom/client'))}; import {DhDocument} from ${JSON.stringify(join(root,'src/react/index'))}; import {parse} from ${JSON.stringify(join(root,'src/index'))}; createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:parse(${JSON.stringify(MD)}),map:${HOST}}));`);
 const result=await Bun.build({entrypoints:[entry],outdir:dir,target:'browser',naming:'[name].[ext]'});
 if(!result.success)throw new Error(result.logs.join('\n'));
 writeFileSync(join(dir,'styles.css'),buildCss()+'\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}');
 writeFileSync(join(dir,'index.html'),'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script type="module" src="fixture.js"></script>');
 server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const path=new URL(req.url).pathname;const name=path==='/'?'index.html':path.slice(1);if(!['index.html','fixture.js','styles.css'].includes(name))return new Response('',{status:404});return new Response(Bun.file(join(dir,name)),{headers:{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html'}});}});
 page=await launch();
},90000);
afterAll(async()=>{await page?.close();server?.stop(true);if(dir)rmSync(dir,{recursive:true,force:true});});
const q=<T>(expr:string)=>page!.eval<T>(expr);
type Box={x:number;y:number;w:number;h:number};
/** load, scroll map n into view, wait for its base; then watch its stage for DOM changes and reset the base's counters */
async function load(n:number,w=1280,mobile=false):Promise<Box>{
 await page!.viewport(w,900,mobile);
 await page!.goto(`http://127.0.0.1:${server!.port}/`);
 for(let i=0;i<80;i++){if(await q<number>('document.querySelectorAll(".map-stage").length')>=2)break;await page!.sleep(50);}
 await q(`document.querySelectorAll('.map-stage')[${n}].scrollIntoView({block:'center'})`);
 for(let i=0;i<80;i++){if(await q<number>(`document.querySelectorAll('.map-stage')[${n}].querySelector('.fake-tiles')?1:0`))break;await page!.sleep(50);}
 await page!.sleep(500);
 return watch(n);
}
async function watch(n:number):Promise<Box>{
 return q<Box>(`(()=>{const s=document.querySelectorAll('.map-stage')[${n}];window.__mut=0;window.__mo?.disconnect();
  window.__mo=new MutationObserver(ms=>{for(const m of ms){const t=m.target;if(m.type==='attributes'&&m.attributeName==='style'&&t.matches?.('.map-move,.map-pins,.map-scale span'))continue;if(m.type==='characterData'&&t.parentElement?.matches?.('.map-scale'))continue;window.__mut++;}});
  window.__mo.observe(s,{attributes:true,childList:true,subtree:true,characterData:true});
  window.__base=s.querySelector('.map-base').__c;window.__base.setView=0;window.__base.resize=0;const r=s.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height};})()`);
}
const state=(n:number)=>q<{mut:number;setView:number;resize:number;move:string;dot:{x:number;y:number;w:number}|null;label:number|null;last:any}>(`(()=>{const s=document.querySelectorAll('.map-stage')[${n}];const d=s.querySelector('.map-dot')?.getBoundingClientRect();const l=s.querySelector('.map-pin-label')?.getBoundingClientRect();
 return {mut:window.__mut,setView:window.__base.setView,resize:window.__base.resize,move:s.querySelector('.map-move')?.style.transform??'(no .map-move)',dot:d?{x:d.left+d.width/2,y:d.top+d.height/2,w:d.width}:null,label:l?l.height:null,last:window.__base.last};})()`);
const scaleOf=(t:string)=>{const m=/scale\(([\d.e-]+)\)/.exec(t);return m?Number(m[1]):1;};

describe('the map moves one transform during a gesture and commits once after',()=>{
 test.skipIf(!enabled)('Ctrl + wheel: no React redraw and no base setView during the zoom; pins keep their size and follow; one commit after',async()=>{
  const b=await load(0);const cx=b.x+b.w/2,cy=b.y+b.h/2;
  const s0=await state(0);
  for(let i=0;i<10;i++){await page!.wheel(cx,cy,0,-8,2);await page!.sleep(16);}
  const s1=await state(0);
  expect(s1.mut).toBe(0);
  expect(s1.setView).toBe(0);
  const k=scaleOf(s1.move);
  expect(k).toBeGreaterThan(1.2);
  expect(s1.dot!.w).toBeCloseTo(s0.dot!.w,1);
  expect(s1.label).toBeCloseTo(s0.label!,1);
  // the pin is where the scaled drawing puts it (the zoom is about the stage middle)
  expect(Math.abs(s1.dot!.x-(cx+(s0.dot!.x-cx)*k))).toBeLessThan(2);
  expect(Math.abs(s1.dot!.y-(cy+(s0.dot!.y-cy)*k))).toBeLessThan(2);
  await page!.sleep(450);
  const s2=await state(0);
  expect(s2.setView).toBe(1);
  expect(s2.mut).toBeGreaterThan(0);
  expect(scaleOf(s2.move)).toBe(1);
  // no jump at the commit
  expect(Math.abs(s2.dot!.x-s1.dot!.x)).toBeLessThan(1.5);
  expect(Math.abs(s2.dot!.y-s1.dot!.y)).toBeLessThan(1.5);
 },60000);
 test.skipIf(!enabled)('the scale bar follows the live zoom during the gesture (metres per pixel shrink with the transform)',async()=>{
  const b=await load(0);const cx=b.x+b.w/2,cy=b.y+b.h/2;
  const bar=()=>q<{m:number;w:number}>(`(()=>{const e=document.querySelectorAll('.map-stage')[0].querySelector('.map-scale');const t=e.textContent.trim();const n=parseFloat(t);return {m:/km/.test(t)?n*1000:n,w:e.querySelector('span').getBoundingClientRect().width};})()`);
  const b0=await bar();
  for(let i=0;i<10;i++){await page!.wheel(cx,cy,0,-8,2);await page!.sleep(16);}
  await page!.sleep(40);
  const s1=await state(0);const k=scaleOf(s1.move);
  expect(k).toBeGreaterThan(1.2);
  const b1=await bar();
  expect(s1.mut).toBe(0);
  expect(s1.setView).toBe(0);
  // metres per pixel of the bar = the committed ones over the live scale (3% for the bar's whole-pixel width)
  expect(Math.abs((b1.m/b1.w)/((b0.m/b0.w)/k)-1)).toBeLessThan(.03);
  await page!.sleep(450);
  const b2=await bar();
  expect(Math.abs((b2.m/b2.w)/(b1.m/b1.w)-1)).toBeLessThan(.03);
 },60000);
 test.skipIf(!enabled)('regions coloured by a value: the paths are not redrawn during the zoom',async()=>{
  const b=await load(1);const cx=b.x+b.w/2,cy=b.y+b.h/2;
  const g0=await q<string>(`document.querySelectorAll('.map-stage')[1].querySelector('.map-geo').getAttribute('transform')`);
  for(let i=0;i<8;i++){await page!.wheel(cx,cy,0,8,2);await page!.sleep(16);}
  const s1=await state(1);
  expect(s1.mut).toBe(0);
  expect(scaleOf(s1.move)).toBeLessThan(.85);
  expect(await q<string>(`document.querySelectorAll('.map-stage')[1].querySelector('.map-geo').getAttribute('transform')`)).toBe(g0);
  await page!.sleep(450);
  expect((await state(1)).setView).toBe(1);
  expect(await q<string>(`document.querySelectorAll('.map-stage')[1].querySelector('.map-geo').getAttribute('transform')`)).not.toBe(g0);
 },60000);
 test.skipIf(!enabled)('a two-finger pinch on a phone: no redraw and no setView until the fingers lift and the map settles',async()=>{
  const b=await load(0,390,true);const cx=b.x+b.w/2,cy=b.y+b.h/2;
  const s0=await state(0);
  const at=(d:number)=>[{x:cx-d/2,y:cy},{x:cx+d/2,y:cy}];
  await page!.touch('touchStart',at(80));
  for(let k=1;k<=10;k++){await page!.touch('touchMove',at(80+k*12));await page!.sleep(16);}
  const s1=await state(0);
  expect(s1.mut).toBe(0);
  expect(s1.setView).toBe(0);
  expect(scaleOf(s1.move)).toBeGreaterThan(1.3);
  expect(s1.dot!.w).toBeCloseTo(s0.dot!.w,1);
  await page!.sleep(300); // the fingers rest on the glass: still no commit
  expect((await state(0)).setView).toBe(0);
  await page!.touch('touchEnd',[]);
  await page!.sleep(450);
  const s2=await state(0);
  expect(s2.setView).toBe(1);
  expect(scaleOf(s2.move)).toBe(1);
 },60000);
 test.skipIf(!enabled)('+ eases with the transform and commits once, one level in',async()=>{
  await load(0);const z0=await q<number>(`window.__base.last.zoom`);
  await q(`document.querySelectorAll('.map-stage')[0].querySelector('button[aria-label="Zoom in"]').click()`);
  await page!.sleep(80);
  const s1=await state(0);
  expect(s1.setView).toBe(0);
  expect(s1.mut).toBe(0);
  await page!.sleep(700);
  const s2=await state(0);
  expect(s2.setView).toBe(1);
  expect(s2.last.zoom-z0).toBeCloseTo(1,3);
 },60000);
 test.skipIf(!enabled)('a window resize scales the drawing and commits once when it stops',async()=>{
  await load(0,1280);
  for(let w=1260;w>=700;w-=40){await page!.viewport(w,900);await page!.sleep(16);}
  const s1=await state(0);
  expect(s1.setView).toBe(0);
  expect(s1.resize).toBe(0);
  expect(s1.mut).toBe(0);
  await page!.sleep(450);
  const s2=await state(0);
  expect(s2.setView).toBe(1);
  expect(s2.resize).toBe(1);
  expect(scaleOf(s2.move)).toBe(1);
 },60000);
 test.skipIf(!enabled)('arrows still pan (one commit), Tab still walks the pins',async()=>{
  await load(0);const cx0=await q<number>(`window.__base.last.cx`);
  await q(`document.querySelectorAll('.map-stage')[0].focus()`);
  await page!.key('ArrowLeft','ArrowLeft',37);await page!.key('ArrowLeft','ArrowLeft',37);
  expect((await state(0)).setView).toBe(0);
  await page!.sleep(450);
  const s=await state(0);
  expect(s.setView).toBe(1);
  expect(s.last.cx).toBeLessThan(cx0);
  await page!.key('Tab','Tab',9);
  expect(await q<string>(`document.activeElement?.className??''`)).toContain('map-pin');
 },60000);
});

// Pass 21e, lane PIE (Kirin: "for pie charts, the clicking is broken"). In a real browser, for a pie, a two-ring doughnut and a polar area:
//  - a press anywhere inside a drawn slice opens THAT slice's card (it hit-tests to its own button, never a neighbour's box: the buttons were
//    the slices' bounding boxes, which overlap; an inner ring sat wholly under the outer ring's boxes);
//  - the card points at the slice that was pressed, at the spot pressed (it pointed at the top middle of the slice's box, up to 140 px away), and
//    is never over that spot, so a second press there closes it;
//  - on a phone, a tap on a legend item hides it and a second tap on the same spot shows it again: no legend item moves when one hides
//    (the items moved sideways, the words without the share are shorter, and a second tap fell on the next item).
// (A legend button's 44 px tap strip may reach over the foot of the drawing: there the legend wins, by the legend's own rule.)
// Hit-testing by document.elementFromPoint and real input (mouse at desktop, touch on a phone). Chrome only (scripts/cdp).
import {afterAll,beforeAll,describe,expect,test} from 'bun:test';
import {which} from 'bun';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCss} from '../scripts/build-css';
import {launch,type Page} from '../scripts/cdp';
const enabled=!!which('google-chrome')&&process.env.DH_CDP_TEST!=='0';
const root=join(import.meta.dir,'..');
const CHARTS={
 pie:{kind:'pie',title:'Time in one create',x:{values:['Ask','Validate','Generate','Write']},series:[{name:'seconds',data:[4,5,12,5]}]},
 doughnut:{kind:'doughnut',title:'Requests in two hours',x:{values:['hit','stale','miss']},series:[{name:'first hour',data:[7400,600,1200]},{name:'second hour',data:[8200,800,1800]}]},
 // review 21e: a slice too thin for a finger (0.4%) next to a big one: its helper shape must not take taps inside the big slice
 thin:{kind:'pie',title:'Errors in a day',x:{values:['ok','failed']},series:[{name:'requests',data:[996,4]}]},
 // review 21e: shares that grow when a slice hides (1, 8, 91: hide C and A reads 11%, B 89%)
 shares:{kind:'doughnut',title:'Small shares',x:{values:['Alpha','Beta','Gamma']},series:[{name:'n',data:[1,8,91]}]},
 polar:{kind:'polar',title:'Calls by hour of the day',x:{values:['Morning','Noon','Afternoon','Evening','Night']},series:[{name:'calls',data:[34,52,61,28,9]}]},
};
// the browser bundle has no Bun YAML: the fixture's parser answers by the fence's kind
const MD='# Round charts\n\n'+Object.keys(CHARTS).map(k=>'```chart\nkind: '+k+'\n```\n').join('\n');
let dir='',server:ReturnType<typeof Bun.serve>|null=null,page:Page|null=null;
beforeAll(async()=>{
 if(!enabled)return;
 dir=mkdtempSync(join(tmpdir(),'dh-pie-click-'));
 const entry=join(dir,'fixture.ts');
 writeFileSync(entry,`import React from ${JSON.stringify(join(root,'node_modules/react'))}; import {createRoot} from ${JSON.stringify(join(root,'node_modules/react-dom/client'))}; import {DhDocument} from ${JSON.stringify(join(root,'src/react/index'))}; import {parse,setYamlParser} from ${JSON.stringify(join(root,'src/index'))}; const C=${JSON.stringify(CHARTS)}; setYamlParser((t)=>C[String(t).split(':')[1].trim()]); createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:parse(${JSON.stringify(MD)})}));`);
 const result=await Bun.build({entrypoints:[entry],outdir:dir,target:'browser',naming:'[name].[ext]'});
 if(!result.success)throw new Error(result.logs.join('\n'));
 writeFileSync(join(dir,'styles.css'),buildCss()+'\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}');
 writeFileSync(join(dir,'index.html'),'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script type="module" src="fixture.js"></script>');
 server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const path=new URL(req.url).pathname;const name=path==='/'?'index.html':path.slice(1);if(!['index.html','fixture.js','styles.css'].includes(name))return new Response('',{status:404});return new Response(Bun.file(join(dir,name)),{headers:{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html'}});}});
 page=await launch();
},90000);
afterAll(async()=>{await page?.close();server?.stop(true);if(dir)rmSync(dir,{recursive:true,force:true});});
const q=<T>(expr:string)=>page!.eval<T>(expr);
async function load(w:number,mobile:boolean){
 await page!.viewport(w,900,mobile);
 await page!.goto(`http://127.0.0.1:${server!.port}/`);
 for(let i=0;i<100;i++){if(await q<number>('document.querySelectorAll(".chart-marks-group[aria-label=Legend]").length')>=Object.keys(CHARTS).length)break;await page!.sleep(50);}
 await page!.sleep(500);
}
/** chart n scrolled to the middle; each slice: its key and points well inside it (3 px from every edge), in page px */
const slices=(n:number)=>q<{key:string;pts:{x:number;y:number}[];mid:{x:number;y:number};low:{x:number;y:number}}[]>(`(()=>{const svg=document.querySelectorAll('svg.chart-svg')[${n}];svg.scrollIntoView({block:'center'});
 const sr=svg.getBoundingClientRect(),pt=svg.createSVGPoint(),out=[];
 const inside=(p,x,y)=>{for(const [dx,dy] of [[0,0],[3,0],[-3,0],[0,3],[0,-3]]){pt.x=x+dx;pt.y=y+dy;if(!p.isPointInFill(pt))return false;}return true;};
 for(const p of svg.querySelectorAll('path.ch-slice[data-key^="slice:"]')){const b=p.getBBox(),pts=[];
  for(let i=0;i<16;i++)for(let j=0;j<16;j++){const x=b.x+b.width*(i+.5)/16,y=b.y+b.height*(j+.5)/16;if(inside(p,x,y))pts.push({x:sr.left+x,y:sr.top+y});}
  if(!pts.length)continue;const mx=pts.reduce((a,q)=>a+q.x,0)/pts.length,my=pts.reduce((a,q)=>a+q.y,0)/pts.length;
  const mid=pts.reduce((a,q)=>((q.x-mx)**2+(q.y-my)**2<(a.x-mx)**2+(a.y-my)**2?q:a));out.push({key:p.getAttribute('data-key'),pts,mid,low:pts.filter(q=>{const e=document.elementFromPoint(q.x,q.y),m=e&&e.closest('[data-hit]');return !!m&&m.getAttribute('data-hit')===p.getAttribute('data-key');}).reduce((a,q)=>(q.y>a.y?q:a),mid)});}
 return out;})()`);
/** the key of the mark button the browser hits at (x, y) (a help shape counts for its button) */
const hitAt=(x:number,y:number)=>q<string|null>(`(()=>{const e=document.elementFromPoint(${x},${y});const m=e&&e.closest('[data-hit],[data-help]');return m?(m.getAttribute('data-hit')||m.getAttribute('data-help')):null;})()`);
const openCard=()=>q<{key:string|null;title:string;box:{x:number;y:number;w:number;h:number}|null}>(`(()=>{const m=document.querySelector('.chart-mark[aria-expanded="true"]'),c=document.querySelector('.dh-pop');const b=c&&c.getBoundingClientRect();return {key:m&&m.getAttribute('data-hit'),title:c?c.querySelector('.dh-pop-title').textContent:'',box:b&&{x:b.left,y:b.top,w:b.width,h:b.height}};})()`);
/** where the open card of slice `key` of chart n points: its mark's anchor, and whether that place is inside the drawn slice */
const anchorOf=(n:number,key:string)=>q<{x:number;y:number;inside:boolean}>(`(()=>{const svg=document.querySelectorAll('svg.chart-svg')[${n}],p=svg.querySelector('path[data-key="${key}"]'),m=svg.parentElement.querySelector('.chart-mark[data-hit="${key}"]'),at=m&&m.querySelector('.chart-mark-at');
 if(!at)return {x:-1,y:-1,inside:false};const r=at.getBoundingClientRect(),sr=svg.getBoundingClientRect(),pt=svg.createSVGPoint();pt.x=r.left-sr.left;pt.y=r.top-sr.top;return {x:r.left,y:r.top,inside:p.isPointInFill(pt)};})()`);
const click=async(x:number,y:number)=>{await page!.mouse('mouseMoved',x,y,'none',0);await page!.mouse('mousePressed',x,y,'left',1);await page!.mouse('mouseReleased',x,y,'left',0);await page!.sleep(250);};
const tap=async(x:number,y:number)=>{await page!.touch('touchStart',[{x,y}]);await page!.touch('touchEnd',[]);await page!.sleep(450);};
const keys=(n:number,scroll=false)=>q<{label:string;pressed:string|null;x:number;y:number;w:number}[]>(`(()=>{const g=document.querySelectorAll('.chart-marks-group[aria-label=Legend]')[${n}];if(${scroll})g.scrollIntoView({block:'center'});return [...g.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return {label:b.getAttribute('aria-label')||'',pressed:b.getAttribute('aria-pressed'),x:r.left,y:r.top,w:r.width};});})()`);
const NAMES=Object.keys(CHARTS);

describe('a press inside a slice is that slice',()=>{
 for(const [w,mobile] of [[1280,false],[390,true]] as const) test.skipIf(!enabled)(`${mobile?'phone':'laptop'} ${w}: every point inside every slice hit-tests to its own button`,async()=>{
  await load(w,mobile);
  const wrong:string[]=[];
  for(let n=0;n<NAMES.length;n++){const ss=await slices(n);
   for(const s of ss)for(const p of s.pts){const h=await hitAt(p.x,p.y);if(h!==s.key&&!(h??'').startsWith('key:'))wrong.push(`${NAMES[n]} ${s.key} at ${Math.round(p.x)},${Math.round(p.y)}: ${h}`);}
   expect(`${NAMES[n]} ${ss.length}`).toBe(`${NAMES[n]} ${NAMES[n]==='thin'?1:ss.length>1?ss.length:'more than 1'}`);} // the thin slice is too thin for a sample 3 px inside it
  expect(wrong.slice(0,12)).toEqual([]);
 },120000);
});

describe('the card is the pressed slice\'s and points at it',()=>{
 test.skipIf(!enabled)('laptop 1280: a click on each slice opens its own card, next to where it was pressed',async()=>{
  await load(1280,false);
  for(let n=0;n<NAMES.length;n++)for(const s of await slices(n)){
   await click(s.mid.x,s.mid.y);const c=await openCard();
   expect(`${NAMES[n]} ${c.key}`).toBe(`${NAMES[n]} ${s.key}`);
   // the card points at a place on that slice (its middle): the place is inside the drawn slice, the card is over or under it, 10 to 34 px off
   const a=await anchorOf(n,s.key),b=c.box!;
   expect(`${NAMES[n]} ${s.key} on slice ${a.inside}${a.inside?"":" "+JSON.stringify(a)}`).toBe(`${NAMES[n]} ${s.key} on slice true`);
   const gap=Math.max(b.y-a.y,a.y-(b.y+b.h));
   expect(`${NAMES[n]} ${s.key} over x ${a.x>=b.x&&a.x<=b.x+b.w} gap ${gap>=8&&gap<=36}`).toBe(`${NAMES[n]} ${s.key} over x true gap true`);
   // the card is not over the spot pressed: a second press there reaches the slice
   expect(`${NAMES[n]} ${s.key} under the pointer: ${await hitAt(s.mid.x,s.mid.y)}`).toBe(`${NAMES[n]} ${s.key} under the pointer: ${s.key}`);
   await page!.sleep(600); await click(s.mid.x,s.mid.y); // a second click (a moment later) closes it
   expect((await openCard()).key).toBeNull();
  }
 },120000);
 test.skipIf(!enabled)('phone 390: a tap on each slice opens its own card; a tap on another slice moves to it',async()=>{
  await load(390,true);
  for(let n=0;n<NAMES.length;n++){const ss=await slices(n);
   for(const s0 of ss)for(const at of ['mid','low'] as const){const s={...s0,mid:s0[at]};await tap(s.mid.x,s.mid.y);expect(`${NAMES[n]} ${(await openCard()).key}`).toBe(`${NAMES[n]} ${s.key}`);
    // the card (a sheet on a phone) is not over the spot tapped: a second tap there reaches the slice and closes it
    expect(`${NAMES[n]} ${s.key} under the finger: ${await hitAt(s.mid.x,s.mid.y)}`).toBe(`${NAMES[n]} ${s.key} under the finger: ${s.key}`);
    await page!.sleep(600); await tap(s.mid.x,s.mid.y);
    expect(`${NAMES[n]} ${s.key} after a second tap: ${(await openCard()).key}`).toBe(`${NAMES[n]} ${s.key} after a second tap: null`);}
  }
 },120000);
});

describe('the legend stays still when an item hides',()=>{
 for(const [w,mobile] of [[1280,false],[390,true],[360,true]] as const) test.skipIf(!enabled)(`${mobile?'phone':'laptop'} ${w}: a press on an item hides it, a second press on the same spot shows it again, and no item moves`,async()=>{
  await load(w,mobile);
  for(let n=0;n<NAMES.length;n++){
   await keys(n,true);await page!.sleep(300);const k0=await keys(n);
   for(let i=0;i<k0.length;i++){
    if(k0[i].pressed===null)continue;
    const x=k0[i].x+Math.min(30,k0[i].w/2),y=(await keys(n))[i].y+9;
    const under=await q<string>(`(()=>{const e=document.elementFromPoint(${x},${y});return e?(e.className&&e.className.baseVal!==undefined?e.tagName:e.className)+":"+(e.getAttribute("aria-label")||e.getAttribute("data-hit")||e.getAttribute("data-help")||""):"none";})()`);
    if(mobile)await tap(x,y);else await click(x,y);
    await page!.sleep(600);
    const k1=await keys(n);
    expect(`${NAMES[n]} ${i} under the press: ${under}`).toContain(`chart-mark-key`);
    expect(`${NAMES[n]} ${i} ${k1[i].pressed}`).toBe(`${NAMES[n]} ${i} ${k0[i].pressed==='true'?'false':'true'}`);
    // every item where it was (x and y to the pixel)
    expect(k1.slice(0,k0.length).map(k=>`${k.label.split('  ')[0]} ${Math.round(k.x)},${Math.round(k.y)} w${Math.round(k.w)}`)).toEqual(k0.map(k=>`${k.label.split('  ')[0]} ${Math.round(k.x)},${Math.round(k.y)} w${Math.round(k.w)}`));
    if(mobile)await tap(x,y);else await click(x,y);
    await page!.sleep(600);
    expect(`${NAMES[n]} ${i} ${(await keys(n))[i].pressed}`).toBe(`${NAMES[n]} ${i} ${k0[i].pressed}`);
   }
  }
 },180000);
});

// combined check of 21e (WebKit iPhone emulation): after a tap WebKit sends compatibility mouse events (pointerType "mouse", no mouse
// present) to whatever lies under the finger's path; the hover timer took one on the inner ring as a hover and swapped the card, so the
// second tap on the slice opened it again instead of closing it. A mouse "hover" just after a touch is not a hover.
describe('a touch is not followed by a hover',()=>{
 test.skipIf(!enabled)('phone 390: a mouse move right after a tap does not change the card; the second tap closes it',async()=>{
  await load(390,true);
  const ss=await slices(1), outer=ss.find(s=>s.key.startsWith('slice:0:'))!, inner=ss.find(s=>s.key.startsWith('slice:1:'))!;
  await tap(outer.mid.x,outer.mid.y);
  expect((await openCard()).key).toBe(outer.key);
  await page!.mouse('mouseMoved',inner.mid.x,inner.mid.y,'none',0); // what WebKit sends after the touch
  await page!.sleep(450);
  expect(`after the compatibility mouse move: ${(await openCard()).key}`).toBe(`after the compatibility mouse move: ${outer.key}`);
  await page!.sleep(600); await tap(outer.mid.x,outer.mid.y);
  expect(`after a second tap: ${(await openCard()).key}`).toBe('after a second tap: null');
 },120000);
});

// combined check of 21e (WebKit iPhone emulation 375 landscape): a tap on a numbered note pin (which opens its own tooltip, not the chart's
// card) was followed by WebKit's compatibility mouse events, and the hover timer opened the card of the slice under the pin as well.
// Any touch on the page, not only one on a thing that opens the card, starts the second in which a mouse "hover" is not one.
describe('a touch elsewhere is not followed by a hover either',()=>{
 test.skipIf(!enabled)('phone 390: a mouse move right after a tap outside any slice opens no card',async()=>{
  await load(390,true);
  const ss=await slices(0), s=ss[0];
  await tap(8,8); // a touch on the page, not on a slice (as on a note pin, which is no card's opener)
  await page!.mouse('mouseMoved',s.mid.x,s.mid.y,'none',0);
  await page!.sleep(450);
  expect(`after the compatibility mouse move: ${(await openCard()).key}`).toBe('after the compatibility mouse move: null');
 },120000);
});

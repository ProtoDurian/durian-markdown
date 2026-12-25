// Pass 21d, lane MAP round 2: the zoom-out backdrop, with the real image tile layer (react/map-tiles) on a local tile server.
// After the view settles and its tiles have loaded, the tiles two levels up (the view and one ring) load under it; during a
// Ctrl + wheel zoom out the stage corners, outside the old view, show that backdrop (scaled with the drawing), and the tile
// server gets no request while the wheel turns. Real Chrome (scripts/cdp).
import {afterAll,beforeAll,describe,expect,test} from 'bun:test';
import {which} from 'bun';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCss} from '../scripts/build-css';
import {launch,type Page} from '../scripts/cdp';
const enabled=!!which('google-chrome')&&process.env.DH_CDP_TEST!=='0';
const root=join(import.meta.dir,'..');
const MD=['# Map','','```map title="Lunch"','place office "Office" 37.7897, -122.3972','place cafe "Blue Cafe" 37.7880, -122.4010 [c3]','```',''].join('\n');
const SVG=(z:string)=>`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${['#9b9','#99b','#b99','#bb9'][+z%4]}"/></svg>`;
let dir='',server:ReturnType<typeof Bun.serve>|null=null,page:Page|null=null;
const hits:string[]=[];
beforeAll(async()=>{
 if(!enabled)return;
 dir=mkdtempSync(join(tmpdir(),'dh-map-backdrop-'));
 const entry=join(dir,'fixture.ts');
 writeFileSync(entry,`import React from ${JSON.stringify(join(root,'node_modules/react'))}; import {createRoot} from ${JSON.stringify(join(root,'node_modules/react-dom/client'))}; import {DhDocument} from ${JSON.stringify(join(root,'src/react/index'))}; import {tileProvider} from ${JSON.stringify(join(root,'src/react/map-tiles'))}; import {parse} from ${JSON.stringify(join(root,'src/index'))}; createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:parse(${JSON.stringify(MD)}),map:tileProvider({tiles:'/t/{z}/{x}/{y}.svg',attribution:'test tiles'})}));`);
 const result=await Bun.build({entrypoints:[entry],outdir:dir,target:'browser',naming:'[name].[ext]'});
 if(!result.success)throw new Error(result.logs.join('\n'));
 writeFileSync(join(dir,'styles.css'),buildCss()+'\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}');
 writeFileSync(join(dir,'index.html'),'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script type="module" src="fixture.js"></script>');
 server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const path=new URL(req.url).pathname;
  const t=/^\/t\/(\d+)\/(\d+)\/(\d+)\.svg$/.exec(path);
  if(t){hits.push(path);return new Response(SVG(t[1]),{headers:{'Content-Type':'image/svg+xml','Cache-Control':'no-store'}});}
  const name=path==='/'?'index.html':path.slice(1);if(!['index.html','fixture.js','styles.css'].includes(name))return new Response('',{status:404});return new Response(Bun.file(join(dir,name)),{headers:{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html'}});}});
 page=await launch();
},90000);
afterAll(async()=>{await page?.close();server?.stop(true);if(dir)rmSync(dir,{recursive:true,force:true});});
const q=<T>(expr:string)=>page!.eval<T>(expr);
/** is the stage point (fx, fy as fractions) covered by a loaded tile image (any layer) or the old-level picture? */
const covered=(fx:number,fy:number)=>q<boolean>(`(()=>{const s=document.querySelector('.map-stage');const r=s.getBoundingClientRect();const x=r.left+r.width*${fx},y=r.top+r.height*${fy};
 return [...s.querySelectorAll('.map-base img, .map-base canvas')].some(el=>(el.tagName==='CANVAS'||(el.complete&&el.naturalWidth>0&&el.style.visibility!=='hidden'))&&(()=>{const b=el.getBoundingClientRect();return x>=b.left&&x<b.right&&y>=b.top&&y<b.bottom;})());})()`);
describe('the zoom-out backdrop',()=>{
 test.skipIf(!enabled)('two levels up loads after the view; mid zoom-out the corners show it; no request during the wheel',async()=>{
  await page!.viewport(1280,900);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for(let i=0;i<100;i++){if(await q<number>(`document.querySelectorAll('.map-base img').length`))break;await page!.sleep(50);}
  await page!.sleep(1500);
  const z=await q<number>(`Math.max(...[...document.querySelectorAll('.map-base img')].map(i=>+(i.getAttribute('src')||'/t/0/').split('/')[2]))`);
  const levels=new Set(hits.map(h=>+h.split('/')[2]));
  expect(levels.has(z-2)).toBe(true);
  const back=hits.filter(h=>+h.split('/')[2]===z-2).length;
  expect(back).toBeGreaterThanOrEqual(4);
  expect(back).toBeLessThanOrEqual(25);
  const b=await q<{x:number;y:number;w:number;h:number}>(`(()=>{const r=document.querySelector('.map-stage').getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height};})()`);
  const before=hits.length;
  for(let i=0;i<14;i++){await page!.wheel(b.x+b.w/2,b.y+b.h/2,0,8,2);await page!.sleep(16);}
  expect(await q<string>(`document.querySelector('.map-move').style.transform`)).toContain('scale(0.');
  for(const [fx,fy] of [[.01,.01],[.99,.01],[.01,.99],[.99,.99]]) expect(await covered(fx,fy)).toBe(true);
  expect(hits.length).toBe(before);
  // words never scale: the only credit on show is the part's own, outside the moving drawing, at its size
  expect(await q<number>(`[...document.querySelectorAll('.map-stage .map-attr')].filter(a=>getComputedStyle(a).display!=='none').length`)).toBe(1);
  expect(await q<boolean>(`[...document.querySelectorAll('.map-stage .map-attr')].some(a=>getComputedStyle(a).display!=='none'&&a.closest('.map-move'))`)).toBe(false);
 },60000);
});

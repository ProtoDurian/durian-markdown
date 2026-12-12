// Pass 19, lane r2 (M6): every legend button takes a tap in a 44 px tall area in a real browser: a wrapped legend on a phone
// (rows in 44 px slots), a one-row legend over the data marks of a waterfall (the legend wins the strip they share), and a laptop's one-row legend.
// The area is found by hit-testing (document.elementFromPoint above and below the button's middle), not read from css. Chrome only (scripts/cdp).
import {afterAll,beforeAll,describe,expect,test} from 'bun:test';
import {which} from 'bun';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCss} from '../scripts/build-css';
import {launch,type Page} from '../scripts/cdp';
const enabled=!!which('google-chrome')&&process.env.DH_CDP_TEST!=='0';
const root=join(import.meta.dir,'..');
const NAMES=['North team','South team','East coast','West coast','Central hub','Overseas'];
const BAR={kind:'bar',title:'Six teams',x:['Mon','Tue','Wed'],series:NAMES.map((name,i)=>({name,data:[1+i%3,2,3-i%3]}))};
const WATERFALL={kind:'waterfall',title:'Profit',x:{values:['Start','Sales','Costs','Refunds','Total']},y:{format:'money'},data:[100,40,-30,25,'=']};
// the browser bundle has no Bun YAML: the fixture's parser answers by the first word of the fence
const MD=`# Charts\n\n\`\`\`chart\nkind: bar\n\`\`\`\n\n\`\`\`chart\nkind: waterfall\n\`\`\`\n`;
let dir='',server:ReturnType<typeof Bun.serve>|null=null,page:Page|null=null;
beforeAll(async()=>{
 if(!enabled)return;
 dir=mkdtempSync(join(tmpdir(),'dh-legend-tap-'));
 const entry=join(dir,'fixture.ts');
 writeFileSync(entry,`import React from ${JSON.stringify(join(root,'node_modules/react'))}; import {createRoot} from ${JSON.stringify(join(root,'node_modules/react-dom/client'))}; import {DhDocument} from ${JSON.stringify(join(root,'src/react/index'))}; import {parse,setYamlParser} from ${JSON.stringify(join(root,'src/index'))}; const BAR=${JSON.stringify(BAR)},W=${JSON.stringify(WATERFALL)}; setYamlParser((t)=>(String(t).includes('waterfall')?W:BAR)); createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:parse(${JSON.stringify(MD)})}));`);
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
 for(let i=0;i<80;i++){if(await q<number>('document.querySelectorAll(".chart-marks-group[aria-label=Legend]").length')>=2)break;await page!.sleep(50);}
 await page!.sleep(400);
}
/** for chart n: each legend button's tap height, found by hit-testing up and down from its middle */
const taps=(n:number)=>q<{label:string;tap:number;rows:number}[]>(`(()=>{const g=document.querySelectorAll('.chart-marks-group[aria-label=Legend]')[${n}];if(!g)return [];g.scrollIntoView({block:'center'});
 const bs=[...g.querySelectorAll('button')];const rows=new Set(bs.map(b=>Math.round(b.getBoundingClientRect().top))).size;
 return bs.map(b=>{const r=b.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let up=0,down=0;
  for(let d=0;d<80;d++){if(document.elementFromPoint(cx,cy-d)===b)up=d;else if(d>r.height/2)break;}
  for(let d=0;d<80;d++){if(document.elementFromPoint(cx,cy+d)===b)down=d;else if(d>r.height/2)break;}
  return {label:b.getAttribute('aria-label')||'',tap:up+down,rows};});})()`);
describe('legend buttons take a 44 px tap area',()=>{
 test.skipIf(!enabled)('phone 390: six series wrap into rows, every button is 44 px tall (hit-tested)',async()=>{
  await load(390,true); const t=await taps(0);
  expect(t.length).toBe(6); expect(t[0].rows).toBeGreaterThan(1);
  for(const b of t) expect(b.tap).toBeGreaterThanOrEqual(43); // hit-testing counts whole pixels: 44 px reads 43 or 44
 },60000);
 test.skipIf(!enabled)('phone 390: the waterfall has Rise, Fall and Total, each 44 px tall even over the bars',async()=>{
  await load(390,true); const t=await taps(1);
  expect(t.map(b=>b.label)).toEqual(['Rise','Fall','Total']);
  for(const b of t) expect(b.tap).toBeGreaterThanOrEqual(43);
 },60000);
 test.skipIf(!enabled)('laptop 1280: a one-row legend is 44 px tall too, and the rows stay close',async()=>{
  await load(1280,false); const t=await taps(0);
  expect(t.length).toBe(6); expect(t[0].rows).toBe(1);
  for(const b of t) expect(b.tap).toBeGreaterThanOrEqual(43);
 },60000);
});

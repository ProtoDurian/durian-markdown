// With "reduce motion" on, a chart-kinds chart (funnel, treemap) is drawn whole with no motion, but its legend buttons, popovers and
// keyboard still work (the reader asked for no motion, not for no chart). Printing and the part's own `static` stay non-interactive.
// Chrome only (real input through scripts/cdp).
import {afterAll,beforeAll,describe,expect,test} from 'bun:test';
import {which} from 'bun';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCss} from '../scripts/build-css';
import {launch,type Page} from '../scripts/cdp';
const enabled=!!which('google-chrome')&&process.env.DH_CDP_TEST!=='0';
const root=join(import.meta.dir,'..');
const DATA = { kind: "funnel", title: "Sign-ups", data: [["Visited", 1000], ["Started", 420], ["Paid", 90]] };
const FUNNEL = "kind: funnel\ntitle: Sign-ups\ndata: [[Visited, 1000], [Started, 420], [Paid, 90]]";
// the browser bundle has no Bun YAML: the fixture's parser answers with the one funnel every fence says
const MD = `# Charts\n\n\`\`\`chart\n${FUNNEL}\n\`\`\`\n\n\`\`\`chart static\n${FUNNEL}\n\`\`\`\n`;
let dir='',server:ReturnType<typeof Bun.serve>|null=null,page:Page|null=null;
beforeAll(async()=>{
 if(!enabled)return;
 dir=mkdtempSync(join(tmpdir(),'dh-ck-reduced-'));
 const entry=join(dir,'fixture.ts');
 writeFileSync(entry,`import React from ${JSON.stringify(join(root,'node_modules/react'))}; import {createRoot} from ${JSON.stringify(join(root,'node_modules/react-dom/client'))}; import {DhDocument} from ${JSON.stringify(join(root,'src/react/index'))}; import {parse,setYamlParser} from ${JSON.stringify(join(root,'src/index'))}; setYamlParser((_t)=>(${JSON.stringify(DATA)})); createRoot(document.getElementById('app')).render(React.createElement(DhDocument,{doc:parse(${JSON.stringify(MD)})}));`);
 const result=await Bun.build({entrypoints:[entry],outdir:dir,target:'browser',naming:'[name].[ext]'});
 if(!result.success)throw new Error(result.logs.join('\n'));
 writeFileSync(join(dir,'styles.css'),buildCss()+'\nbody {margin:0;} main {width:min(800px,100% - 32px);margin:auto;}');
 writeFileSync(join(dir,'index.html'),'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app"></main><script src="fixture.js" type="module"></script>');
 server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const path=new URL(req.url).pathname;const name=path==='/'?'index.html':path.slice(1);if(!['index.html','fixture.js','styles.css'].includes(name))return new Response('',{status:404});return new Response(Bun.file(join(dir,name)),{headers:{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html'}});}});
 page=await launch();await page.viewport(1000,900,false);
},90000);
afterAll(async()=>{await page?.close();server?.stop(true);if(dir)rmSync(dir,{recursive:true,force:true});});
const q=<T>(expr:string)=>page!.eval<T>(expr);
async function load(reduce:boolean){
 await page!.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduce?'reduce':'no-preference'}]});
 await page!.goto(`http://127.0.0.1:${server!.port}/`);
 for(let i=0;i<60;i++){if(await q<any>('!!document.querySelector(".ck")'))break;await page!.sleep(50);}
 await page!.sleep(300);
}
// a stage is its bar (stage:<i>); the funnel also draws a ghost or neck for each loss (stage:<i>:lost), which is not a stage
const stages=(n:number)=>q<number>(`[...document.querySelectorAll('.ck')[${n}].querySelectorAll('path[data-key^="stage:"]')].filter(p=>/^stage:\\d+$/.test(p.getAttribute('data-key'))).length`);
// the legend's buttons: the funnel's own Bars / Funnel style switch (data-dh-slot="funnel-style") is a separate control and is not a legend button
const LEGEND=`button[aria-pressed]:not([data-dh-slot="funnel-style"] button)`;
const buttons=(n:number)=>q<number>(`document.querySelectorAll('.ck')[${n}].querySelectorAll('${LEGEND}').length`);
async function press(n:number,i:number){
 const b=await q<{x:number;y:number}>(`(()=>{const e=document.querySelectorAll('.ck')[${n}].querySelectorAll('${LEGEND}')[${i}];e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 await page!.mouse('mouseMoved',b.x,b.y);await page!.mouse('mousePressed',b.x,b.y,'left',1);await page!.mouse('mouseReleased',b.x,b.y,'left',0);await page!.sleep(1500);
}
describe.skipIf(!enabled)('chart-kinds under reduced motion',()=>{
 test('live (no preference): the legend has a button per stage; pressing one hides that stage',async()=>{
  await load(false);
  expect(await buttons(0)).toBeGreaterThanOrEqual(3);
  expect(await stages(0)).toBe(3);
  await press(0,0);expect(await stages(0)).toBe(2);
 },30000);
 test('reduce motion: the same buttons are there and work; Show all brings the stage back; the keyboard works',async()=>{
  await load(true);
  expect(await q<any>('matchMedia("(prefers-reduced-motion: reduce)").matches')).toBe(true);
  expect(await buttons(0)).toBeGreaterThanOrEqual(3);
  await press(0,1);expect(await stages(0)).toBe(2);
  expect(await q<any>(`document.querySelectorAll('.ck')[0].querySelectorAll('button[aria-pressed="false"]:not([data-dh-slot="funnel-style"] button)').length`)).toBe(1);
  expect(await q<any>(`[...document.querySelectorAll('.ck')[0].querySelectorAll('button')].some(b=>b.textContent.trim()==='Show all'||/show all/i.test(b.getAttribute('aria-label')||''))`)).toBe(true);
  await q<any>(`(()=>{const b=[...document.querySelectorAll('.ck')[0].querySelectorAll('button')].find(b=>b.textContent.trim()==='Show all'||/show all/i.test(b.getAttribute('aria-label')||''));b.focus();})()`);
  await page!.key(' ','Space',32);await page!.sleep(1500);
  expect(await stages(0)).toBe(3);
 },30000);
 test('a chart that is `static` by its own fence stays non-interactive, even with motion on',async()=>{
  await load(false);
  expect(await buttons(1)).toBe(0);
  expect(await q<number>(`document.querySelectorAll('.ck')[1].querySelectorAll('[data-dh-slot="funnel-style"], [data-dh-slot="funnel-style"] button').length`)).toBe(0); // no style switch in a still either
  expect(await q<number>(`document.querySelectorAll('.ck')[0].querySelectorAll('[data-dh-slot="funnel-style"] button').length`)).toBe(2); // the live chart has it, as two buttons
  expect(await stages(1)).toBe(3);
 },30000);
});

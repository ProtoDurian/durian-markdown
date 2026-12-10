// With "reduce motion" on, an axis chart (bar, line) is drawn whole with no motion, but its legend buttons, popovers and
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
const DATA = { kind: "bar", title: "Sales", x: ["Q1", "Q2"], series: [{ name: "North", data: [3, 5] }, { name: "South", data: [4, 2] }] };
const FUNNEL = "kind: bar\ntitle: Sales\nx: [Q1, Q2]\nseries:\n  - { name: North, data: [3, 5] }\n  - { name: South, data: [4, 2] }";
// the browser bundle has no Bun YAML: the fixture's parser answers with the one funnel every fence says
const MD = `# Charts\n\n\`\`\`chart\n${FUNNEL}\n\`\`\`\n\n\`\`\`chart static\n${FUNNEL}\n\`\`\`\n`;
let dir='',server:ReturnType<typeof Bun.serve>|null=null,page:Page|null=null;
beforeAll(async()=>{
 if(!enabled)return;
 dir=mkdtempSync(join(tmpdir(),'dh-chart-reduced-'));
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
 for(let i=0;i<60;i++){if(await q<any>('!!document.querySelector(".chart svg")'))break;await page!.sleep(50);}
 await page!.sleep(300);
}
const buttons=(n:number)=>q<number>(`document.querySelectorAll('.chart')[${n}].querySelectorAll('button[aria-pressed]').length`);
describe('axis chart with reduce motion',()=>{
 test.skipIf(!enabled)('keeps its legend buttons; the static chart has none; no motion setting has them too',async()=>{
  await load(false); const normal=await buttons(0); expect(normal).toBeGreaterThan(0);
  await load(true); expect(await buttons(0)).toBe(normal); expect(await buttons(1)).toBe(0);
 },60000);
});

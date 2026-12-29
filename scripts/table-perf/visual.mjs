import {chromium} from 'playwright';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {parse} from '../../src/index';
import {taskBlock} from '../../example/host-block';
import {decodePng} from '../png';
const root=resolve(import.meta.dir,'../..'),out=resolve(process.env.TABLE_VISUAL_OUT??'table-perf-results/pictures');mkdirSync(out,{recursive:true});
const width=Number(process.env.TABLE_WIDTH??390),theme=process.env.TABLE_THEME??'light';
const source=resolve(process.env.TABLE_BUNDLES??'dist/table-perf'),scripts={before:readFileSync(join(source,'before-fixture.js')),after:readFileSync(join(source,'after-fixture.js'))},css=readFileSync(join(source,'styles.css'));
const hash=b=>createHash('sha256').update(b).digest('hex'),cases=[];
function collect(dir){for(const file of readdirSync(join(root,'fixtures',dir),{withFileTypes:true})){const name=join(dir,file.name);if(file.isDirectory())collect(name);else if(name.endsWith('.md'))cases.push({name,doc:parse(readFileSync(join(root,'fixtures',name),'utf8'),{blocks:[taskBlock]})});}}
collect('');cases.sort((a,b)=>a.name.localeCompare(b.name));const discovered=cases.length,only=process.argv.indexOf('--only');if(only>=0){const pattern=new RegExp(process.argv[only+1]);for(let i=cases.length-1;i>=0;i--)if(!pattern.test(cases[i].name))cases.splice(i,1);}
cases.unshift({name:'capture-control',doc:parse('# Picture control\n\nPlain **text**.\n\n| A | B |\n|---|---|\n| 1 | 2 |')});
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const u=new URL(req.url);if(u.pathname==='/style.css')return new Response(css,{headers:{'content-type':'text/css'}});if(u.pathname==='/before.js'||u.pathname==='/after.js')return new Response(scripts[u.pathname==='/before.js'?'before':'after'],{headers:{'content-type':'text/javascript'}});return new Response(`<!doctype html><html data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root" class="dh-doc-host" style="max-width:760px;margin:0 auto"></div></body></html>`,{headers:{'content-type':'text/html'}});}});
const origin=`http://127.0.0.1:${server.port}`,browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']}),rows=[];
const tick=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
function pixels(a,b){const x=decodePng(a),y=decodePng(b);if(x.w!==y.w||x.h!==y.h||x.ch!==y.ch)return-1;let changed=0;for(let i=0;i<x.px.length;i+=x.ch){for(let c=0;c<x.ch;c++)if(x.px[i+c]!==y.px[i+c]){changed++;break;}}return changed;}
async function stableShot(page){await page.evaluate(()=>document.fonts.ready);let previous=await page.screenshot({animations:'disabled',caret:'hide'});const until=Date.now()+5000;while(Date.now()<until){await tick(page);const current=await page.screenshot({animations:'disabled',caret:'hide'});if(hash(previous)===hash(current))return current;previous=current;}throw Error('picture did not settle');}
async function capture(page,lane,doc,print=false,plant=false){
 await page.emulateMedia({media:print?'print':'screen',reducedMotion:'reduce'});await page.evaluate(()=>scrollTo(0,0));
 await page.evaluate(async({lane,doc})=>{window.__dispose?.();const root=document.getElementById('root');root.replaceChildren();window.__dispose=window.__modules[lane].mount(root,doc);await document.fonts.ready;},{lane,doc});
 if(print)await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));
 for(let y=0;y<await page.evaluate(()=>document.documentElement.scrollHeight);y+=700){if(y>200000)throw Error('fixture exceeds capture limit');await page.evaluate(y=>scrollTo(0,y),y);await tick(page);}
 await page.evaluate(()=>scrollTo(0,0));await tick(page);await page.waitForTimeout(300);
 if(plant)await page.evaluate(()=>{const dot=document.createElement('i');dot.id='sentinel';dot.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;background:#ff00ff;z-index:2147483647';document.body.append(dot);});
 const structure=await page.evaluate(()=>({height:document.documentElement.scrollHeight,nodes:document.querySelectorAll('#root *').length})),positions=[],shots=[];
 const bottom=Math.max(0,structure.height-844),plan=[...new Set([...Array.from({length:Math.ceil(structure.height/800)},(_,i)=>Math.min(i*800,bottom)),bottom])];
 for(const y of plan){await page.evaluate(y=>scrollTo(0,y),y);await tick(page);positions.push(await page.evaluate(()=>scrollY));shots.push(await stableShot(page));}
 return{...structure,positions,shots};
}
function compare(name,control,a,b){const diffs=a.shots.map((shot,i)=>b.shots[i]?pixels(shot,b.shots[i]):-1),row={name,width,theme,control,before:{height:a.height,nodes:a.nodes,positions:a.positions},after:{height:b.height,nodes:b.nodes,positions:b.positions},diffs,beforeHashes:a.shots.map(hash),afterHashes:b.shots.map(hash)};rows.push(row);writeFileSync(join(out,'results.json'),JSON.stringify(rows,null,2));console.log(JSON.stringify(row));if(a.height!==b.height||a.nodes!==b.nodes||JSON.stringify(a.positions)!==JSON.stringify(b.positions)||a.shots.length!==b.shots.length||diffs.some(n=>n!==0)){const label=name.replace(/[^a-z0-9.-]/gi,'_');a.shots.forEach((shot,i)=>writeFileSync(join(out,`${label}-before-${i}.png`),shot));b.shots.forEach((shot,i)=>writeFileSync(join(out,`${label}-after-${i}.png`),shot));throw Error('picture difference: stop table candidate');}}
try{
 writeFileSync(join(out,'metadata.json'),JSON.stringify({browser:browser.version(),width,theme,fixtures:cases.length-1,discoveredFixtures:discovered,cssSha256:hash(css),beforeSha256:hash(scripts.before),afterSha256:hash(scripts.after),method:'fresh mounts on one page; identical persistent stylesheet and FontFace objects; two baseline controls; every visible tile, including bottom; exact pixels',scope:'static/off fixture appearance after visiting the page; first-visible-frame jump is a separate behavior regression test'},null,2));
 for(const fixture of cases){const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width<500,colorScheme:theme,reducedMotion:'reduce'});try{
  await context.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));await page.goto(origin);await page.evaluate(async urls=>{window.__modules={before:await import(urls.before),after:await import(urls.after)};},{before:'/before.js',after:'/after.js'});
  for(const print of fixture.name==='capture-control'?[false,true]:[false]){
   const base=await capture(page,'before',fixture.doc,print),name=fixture.name+(print?'-print':'');
   for(let repeat=1;repeat<=2;repeat++)compare(name+'-control-'+repeat,true,base,await capture(page,'before',fixture.doc,print));
   compare(name,false,base,await capture(page,'after',fixture.doc,print,process.argv.includes('--sentinel')));
  }
  if(errors.length)throw Error(errors.join('\n'));
 }finally{await context.close();}}
 console.log(JSON.stringify({pass:true,fixtures:cases.length-1,discoveredFixtures:discovered,comparisons:rows.length}));
}finally{await browser.close();await server.stop(true);}

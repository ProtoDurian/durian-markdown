// Same server-rendered HTML and fixture data, two CSS files. No hydration can hide a selector difference.
import React from 'react';
import {renderToString} from 'react-dom/server';
import {chromium} from 'playwright';
import {applySelectorEdits} from './selectors.mjs';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {decodePng} from '../png.ts';
import {parse} from '../../src/index';
import {DhDocument} from '../../src/react/index';
import {TurnContext} from '../../src/react/hydrate';
import {taskBlock} from '../../example/host-block';
const root=resolve(import.meta.dir,'../..'),out=resolve(process.env.CSS_VISUAL_OUT??'css-visual-results','hold');mkdirSync(out,{recursive:true});
const sheets={before:readFileSync(process.env.CSS_BASE,'utf8'),after:readFileSync(process.env.CSS_CANDIDATE,'utf8')},width=Number(process.env.CSS_WIDTH??1280),theme=process.env.CSS_THEME??'light';
const cases=[];function collect(dir){for(const f of readdirSync(join(root,'fixtures',dir),{withFileTypes:true})){const name=join(dir,f.name);if(f.isDirectory())collect(name);else if(name.endsWith('.md'))cases.push({name,text:readFileSync(join(root,'fixtures',name),'utf8')});}}collect('');cases.sort((a,b)=>a.name.localeCompare(b.name));
const discovered=cases.length,only=process.argv.indexOf('--only');if(only>=0){const re=new RegExp(process.argv[only+1]);for(let i=cases.length-1;i>=0;i--)if(!re.test(cases[i].name))cases.splice(i,1);}
for(const c of cases)c.html=renderToString(React.createElement(TurnContext.Provider,{value:null},React.createElement(DhDocument,{doc:parse(c.text,{blocks:[taskBlock]}),blocks:[taskBlock]})),{identifierPrefix:'fixture-'});
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const u=new URL(req.url);if(u.pathname==='/s.css')return new Response(sheets[u.searchParams.get('sheet')??'before'],{headers:{'content-type':'text/css'}});const positive='<div class="dh-doc"><figure class="part" data-dh-part="terminal"><span class="dh-turn" data-wait></span><div class="dh-hold" data-control-target>Pending drawing<div><span class="chart-mark-key" data-control-key>Key</span></div></div></figure></div>';
const c=u.pathname==='/positive'?{html:positive}:cases[Number(u.searchParams.get('case')??0)];return new Response(`<!doctype html><html data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link id="sheet" rel="stylesheet" href="/s.css?sheet=${u.searchParams.get('sheet')??'before'}"></head><body><main id="outer"><div id="root" style="max-width:760px;margin:0 auto">${c.html}</div></main></body></html>`,{headers:{'content-type':'text/html'}});}});
const origin=`http://127.0.0.1:${server.port}`,browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']}),rows=[],kinds=new Set();
const hash=x=>createHash('sha256').update(x).digest('hex');
function pixels(a,b){const x=decodePng(a),y=decodePng(b);if(x.w!==y.w||x.h!==y.h||x.ch!==y.ch)return-1;let n=0;for(let i=0;i<x.px.length;i+=x.ch){let changed=false;for(let c=0;c<x.ch;c++)if(x.px[i+c]!==y.px[i+c])changed=true;if(changed)n++;}return n;}
async function state(page,name){
 await page.bringToFront();
 await page.emulateMedia({media:name==='print'?'print':'screen',reducedMotion:name==='reduced'?'reduce':'no-preference'});
 return page.evaluate(async name=>{
  const outer=document.getElementById('outer');outer.className=name==='nested-static'||name==='outer-static-inner-live'?'dh-doc':'';outer.toggleAttribute('data-dh-page-static',name==='outer-static-inner-live');
  for(const d of document.querySelectorAll('#root .dh-doc')){d.toggleAttribute('data-dh-page-static',name==='static'||name==='nested-static');d.toggleAttribute('data-dh-live',name==='live'||name==='late'||name==='outer-static-inner-live');}
  for(const f of document.querySelectorAll('figure.part')){f.removeAttribute('data-dh-shown');if(name==='live'||name==='late')f.setAttribute('data-dh-shown',name);}
  for(const m of document.querySelectorAll('.dh-turn'))m.toggleAttribute('data-wait',name!=='live');
  await document.fonts.ready;void document.body.offsetHeight;
  const animations=document.getAnimations(),time=name==='late-net'?9000:name==='live'?1000:0;
  for(const a of animations){a.pause();a.currentTime=time;if(name==='live'&&a.animationName==='dh-show')a.finish();}
  await Promise.all(animations.map(a=>a.ready.catch(()=>{})));
  for(const a of animations){if(name==='live'&&a.animationName==='dh-show')a.finish();else a.currentTime=time;}
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const elements=[...document.querySelectorAll('#root *')];
  const target=document.querySelector('[data-control-target]'),key=document.querySelector('[data-control-key]'),targetStyle=target?getComputedStyle(target):null,keyStyle=key?getComputedStyle(key,'::after'):null;
  const positive=target?{visibility:targetStyle.visibility,fallback:targetStyle.animationName.includes('dh-late'),pendingKey:!!document.querySelector('.dh-turn[data-wait]')&&keyStyle?.top==='0px'&&keyStyle?.bottom==='0px'}:null;
  return{positive,nodes:elements.length,height:document.documentElement.scrollHeight,kinds:[...new Set([...document.querySelectorAll('figure.part')].map(f=>f.dataset.dhPart))],styles:elements.map(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect(),pseudo=e.classList.contains('chart-mark-key')?getComputedStyle(e,'::after'):null;return[e.tagName,e.className?.baseVal??e.className,s.visibility,s.display,s.opacity,s.animationName,s.animationDelay,s.animationDuration,r.x,r.y,r.width,r.height,pseudo?.top,pseudo?.bottom];})};
 },name);
}
async function stableShot(page,options){await page.evaluate(()=>document.fonts.ready);const deadline=Date.now()+5000;let previous=await page.screenshot(options);while(Date.now()<deadline){await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const current=await page.screenshot(options);if(hash(previous)===hash(current))return current;previous=current;}throw Error('held fixture picture did not settle within five seconds');}
async function shots(page,height){await page.bringToFront();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const result=[];for(let y=0;y<height;y+=8000)result.push(await stableShot(page,{fullPage:true,clip:{x:0,y,width,height:Math.min(8000,height-y)},animations:'allow',caret:'hide'}));return result;}
try{
 writeFileSync(join(out,'metadata.json'),JSON.stringify({browser:browser.version(),width,theme,fixtures:cases.length,discoveredFixtures:discovered,before:hash(sheets.before),after:hash(sheets.after),states:['held','live','late','static','nested-static','outer-static-inner-live','print','reduced','late-net'],pictures:'held and live for every fixture; all states for parts/samples; exact pixels, no tolerance',comparison:'cold before/after computed states plus same-page selector-only CSSOM pictures; identical no-op warm-up',externalRequests:'blocked'},null,2));
 const positiveRows=[];
 for(const sheet of['before','after']){const ctx=await browser.newContext({viewport:{width,height:844}});try{await ctx.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());const page=await ctx.newPage();await page.goto(`${origin}/positive?sheet=${sheet}`);for(const name of['held','live','late-net','outer-static-inner-live']){const snap=await state(page,name),p=snap.positive;positiveRows.push({sheet,state:name,...p});if(!p)throw Error('missing held positive control');if(name==='held'&&(p.visibility!=='hidden'||!p.fallback||!p.pendingKey))throw Error('hold/fallback/pending-legend control did not activate');if(name!=='held'&&p.visibility!=='visible')throw Error('held drawing did not become visible');}}finally{await ctx.close();}}
 writeFileSync(join(out,'positive-controls.json'),JSON.stringify(positiveRows,null,2));
 for(let i=0;i<cases.length;i++){
  const ctx=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,colorScheme:theme,isMobile:width<500});
  try{
   await ctx.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());const a=await ctx.newPage(),b=await ctx.newPage();await a.goto(`${origin}/?case=${i}&sheet=before`);await b.goto(`${origin}/?case=${i}&sheet=after`);
   await a.evaluate(applySelectorEdits,{css:sheets.after,control:true});
   for(const name of['held','live','late','static','nested-static','outer-static-inner-live','print','reduced','late-net']){
    await a.evaluate(applySelectorEdits,{css:sheets.before});
    const left=await state(a,name),right=await state(b,name);left.kinds.forEach(k=>kinds.add(k));const same=JSON.stringify(left)===JSON.stringify(right),picture=name==='held'||name==='live'||cases[i].name==='parts/samples.dh.md';let diffs=[];
    const x=picture?await shots(a,left.height):[];
    await a.evaluate(applySelectorEdits,{css:sheets.after});const painted=await state(a,name);
    if(JSON.stringify(painted)!==JSON.stringify(right))throw Error('edited CSSOM does not match cold candidate state');
    if(picture){const y=await shots(a,painted.height);diffs=x.map((p,k)=>y[k]?pixels(p,y[k]):-1);if(x.length!==y.length)diffs.push(-1);if(!same||diffs.some(n=>n!==0)){const label=`${i}-${name}`;x.forEach((p,k)=>writeFileSync(join(out,`${label}-before-${k}.png`),p));y.forEach((p,k)=>writeFileSync(join(out,`${label}-after-${k}.png`),p));}}
    const row={fixture:cases[i].name,state:name,width,theme,nodes:left.nodes,kinds:left.kinds,same,picture,diffs};rows.push(row);writeFileSync(join(out,'results.json'),JSON.stringify(rows,null,2));console.log(JSON.stringify(row));if(!same||diffs.some(n=>n!==0)){writeFileSync(join(out,'mismatch.json'),JSON.stringify({left,right},null,2));throw Error('hold state changed: stop candidate');}
   }
  }finally{await ctx.close();}
 }
 if(only<0&&kinds.size<25)throw Error('all-fixture gate did not exercise enough part kinds');console.log(JSON.stringify({pass:true,fixtures:cases.length,states:rows.length,kinds:[...kinds].sort()}));
}finally{await browser.close();await server.stop(true);}

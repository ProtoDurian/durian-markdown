import { chromium } from 'playwright';
import { splitSharedFonts } from './fonts.ts';
import { applySelectorEdits } from './selectors.mjs';
import { readFileSync,readdirSync,mkdirSync,writeFileSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { createHash } from 'node:crypto';
import { decodePng } from '../png.ts';
import { parse } from '../../src/index.ts';
import { diffDocuments } from '../../src/diff/index.ts';
import { taskBlock } from '../../example/host-block.tsx';
const root=resolve(import.meta.dir,'../..'),out=resolve(process.env.CSS_VISUAL_OUT??'css-visual-results');mkdirSync(out,{recursive:true});
if(!process.env.CSS_BASE||!process.env.CSS_CANDIDATE)throw Error('CSS_BASE and CSS_CANDIDATE must name built before/after stylesheets');
const rawBefore=readFileSync(process.env.CSS_BASE,'utf8'),rawAfter=readFileSync(process.env.CSS_CANDIDATE,'utf8');
// Replacing a sheet recreates its FontFace objects even when their declarations are identical. Keep those
// exact shared faces alive so a rule-only CSS swap does not introduce font/raster initialization noise.
const shared=splitSharedFonts(rawBefore,rawAfter),faces=shared.faces,planted=process.env.CSS_PLANT_PIXEL==='1';
const before=shared.before+(planted?'\n#css-gate-pixel-off{background:#ff00ff!important}':''),after=shared.after+(planted?'\n#css-gate-pixel{background:#ff00ff!important}':'');
const js=readFileSync(resolve(process.env.CSS_VISUAL_JS??'css-gate-out/entry.js'));
const widths=process.env.CSS_WIDTH?[Number(process.env.CSS_WIDTH)]:[1280,390],themes=process.env.CSS_THEME?[process.env.CSS_THEME]:['light','dark'];
// YAML parsing belongs on Bun, as in the package's other browser tests. The browser receives only document data.
const documentFixture=text=>({doc:parse(text,{blocks:[taskBlock]})});
const cases=[];function collect(dir){for(const file of readdirSync(join(root,'fixtures',dir),{withFileTypes:true})){const name=join(dir,file.name);if(file.isDirectory())collect(name);else if(name.endsWith('.md'))cases.push({name,text:readFileSync(join(root,'fixtures',name),'utf8')});}}
collect('');cases.sort((a,b)=>a.name.localeCompare(b.name));
const discovered=cases.length,onlyIndex=process.argv.indexOf('--only');
if(onlyIndex>=0){const filter=new RegExp(process.argv[onlyIndex+1]??'');for(let i=cases.length-1;i>=0;i--)if(!filter.test(cases[i].name))cases.splice(i,1);}
for(const fixture of cases)fixture.fixture=documentFixture(fixture.text);
const headingText=side=>Array.from({length:4},(_,i)=>`${'#'.repeat(i+1)} Heading level ${i+1}: ${side} words\n\nA short paragraph under heading ${i+1}.\n\n`).join('');
const headingModel=diffDocuments(headingText('previous'),headingText('revised'));
const diffs=[{name:'narrow-diff-split',fixture:{diffMode:'split',model:headingModel}},{name:'narrow-diff-unified',fixture:{diffMode:'unified',model:headingModel}}];
const rows=[];const hash=buf=>createHash('sha256').update(buf).digest('hex');
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const url=new URL(req.url),sheet=url.searchParams.get('sheet')??'before';if(url.pathname==='/e.js')return new Response(js,{headers:{'content-type':'text/javascript'}});if(url.pathname==='/s.css')return new Response(sheet==='after'?after:before,{headers:{'content-type':'text/css'}});return new Response(`<!doctype html><html data-theme="${url.searchParams.get('theme')??'light'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${faces.join('\n')}</style><link id="sheet" rel="stylesheet" href="/s.css?sheet=${sheet}"></head><body><div class="dh-doc-host" id="root" style="max-width:760px;margin:0 auto"></div><script type="module" src="/e.js"></script></body></html>`,{headers:{'content-type':'text/html'}});}});
const origin=`http://127.0.0.1:${server.port}`,browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']});
const tick=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
function compare(a,b){const x=decodePng(a),y=decodePng(b);if(x.w!==y.w||x.h!==y.h||x.ch!==y.ch)return{geometry:false,pixels:null,maxChannel:null};let pixels=0,maxChannel=0;for(let i=0;i<x.px.length;i+=x.ch){let changed=false;for(let c=0;c<x.ch;c++){const delta=Math.abs(x.px[i+c]-y.px[i+c]);if(delta){changed=true;maxChannel=Math.max(maxChannel,delta);}}if(changed)pixels++;}return{geometry:true,pixels,maxChannel};}
async function stableShot(page,options){
  await page.evaluate(()=>document.fonts.ready);
  const deadline=Date.now()+5000;let previous=await page.screenshot(options);
  while(Date.now()<deadline){await tick(page);const current=await page.screenshot(options);if(hash(previous)===hash(current))return current;previous=current;}
  throw Error('fixture picture did not settle within five seconds');
}
async function capture(page,fixture,width){
    let y=0;while(y<await page.evaluate(()=>document.documentElement.scrollHeight)){await page.evaluate(y=>scrollTo(0,y),y);await tick(page);y+=700;if(y>200000)throw Error('fixture page exceeds the visual runner limit');}
    await page.evaluate(()=>scrollTo(0,0));await tick(page);await page.waitForTimeout(300);
    const structure=await page.evaluate(()=>({height:document.documentElement.scrollHeight,nodes:document.querySelectorAll('#root *').length,diffMode:document.querySelector('.dh-diff')?.getAttribute('data-mode'),headings:[...document.querySelectorAll('.dh-diff .dh-cell :is(h1,h2,h3,h4)')].map(el=>({tag:el.tagName,fontSize:getComputedStyle(el).fontSize,width:el.getBoundingClientRect().width,containerWidth:el.closest('.dh-cell').getBoundingClientRect().width}))}));
    if('diffMode' in fixture){
      if(structure.diffMode!==fixture.diffMode)throw Error('narrow diff did not retain its requested layout');
      for(const tag of ['H1','H2','H3','H4'])if(!structure.headings.some(h=>h.tag===tag&&h.containerWidth<=340))throw Error(`narrow diff positive control missing${tag}`);
    }
    // Capture what a reader sees at each scroll position. Capturing beyond a mobile viewport can race
    // offscreen painting even after the DOM and geometry have settled; overlapping visible tiles cover
    // the complete page without asking Chrome to paint an unseen area during the screenshot itself.
    const shots=[],positions=[];
    for(const y of [...new Set([...Array.from({length:Math.ceil(structure.height/800)},(_,i)=>Math.min(i*800,Math.max(0,structure.height-844))),Math.max(0,structure.height-844)])]){
      await page.evaluate(y=>scrollTo(0,y),y);await tick(page);
      positions.push(await page.evaluate(()=>scrollY));
      shots.push(await stableShot(page,{animations:'disabled',caret:'hide'}));
    }
    structure.positions=positions;
    return{...structure,shots};
}
async function pair(name,fixture,width,theme,print,control=false){
  console.log(JSON.stringify({capture:name,width,theme,print,control}));
  const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width<500,colorScheme:theme,reducedMotion:'reduce'});
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
    await page.goto(`${origin}/?sheet=before&theme=${theme}`);await page.waitForFunction(()=>typeof window.__fixture==='function');await page.evaluate(fixture=>window.__fixture(fixture),fixture);
    if(print){await page.emulateMedia({media:'print'});await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));await tick(page);}
    if(planted)await page.evaluate(()=>{const dot=document.createElement('i');dot.id='css-gate-pixel';dot.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;z-index:2147483647;pointer-events:none';document.body.append(dot);});
    // The first CSSOM mutation can change raster caches even for unchanged selectors. Both pictures use the same settled phase.
    const warm=await page.evaluate(applySelectorEdits,{css:after,control:true});
    const a=await capture(page,fixture,width);
    const cssom=await page.evaluate(applySelectorEdits,{css:after,control:control&&!planted});
    const b=await capture(page,fixture,width);
    if(errors.length)throw Error(errors.join('\n'));
  const diffs=a.shots.map((shot,i)=>b.shots[i]?compare(shot,b.shots[i]):{geometry:false,pixels:null});
  const {shots:_a,...left}=a,{shots:_b,...right}=b;
  const row={name,width,theme,print,control,warm,cssom,before:left,after:right,beforeHashes:a.shots.map(hash),afterHashes:b.shots.map(hash),diffs};rows.push(row);writeFileSync(join(out,'results.json'),JSON.stringify(rows,null,2)+'\n');console.log(JSON.stringify(row));
  if(a.height!==b.height||a.nodes!==b.nodes||JSON.stringify(a.positions)!==JSON.stringify(b.positions)||a.shots.length!==b.shots.length||diffs.some(diff=>!diff.geometry||diff.pixels!==0)){
    const label=`${name}-${width}-${theme}-${print}`.replace(/[^a-z0-9.-]/gi,'_');a.shots.forEach((shot,i)=>writeFileSync(join(out,`${label}-before-${i}.png`),shot));b.shots.forEach((shot,i)=>writeFileSync(join(out,`${label}-after-${i}.png`),shot));throw Error('visual difference: stop the CSS candidate');
  }
  }finally{await context.close();}
}
try{
  writeFileSync(join(out,'metadata.json'),JSON.stringify({browser:browser.version(),fixtures:cases.length,discoveredFixtures:discovered,widths,themes,beforeCssSha256:hash(rawBefore),afterCssSha256:hash(rawAfter),swappedBeforeSha256:hash(before),swappedAfterSha256:hash(after),persistentFontFaces:faces.length,jsSha256:hash(js),motion:'static/off',comparison:'selector-only native CSSOM edits, complete candidate CSSOM equality; identical no-op selector warm-up before first picture; two controls and consecutive-image stability',negativeControl:planted,externalRequests:'blocked'},null,2)+'\n');
  for(const width of widths)for(const theme of themes){
    // The checker must also reproduce itself without a stylesheet change.
    await pair('same-css-control',documentFixture('# Control heading\n\nPlain **text** and `code`.\n'),width,theme,false,true);
    for(const fixture of diffs)for(const print of [false,true])await pair(fixture.name,fixture.fixture,width,theme,print);
  }
  for(const fixture of cases)for(const width of widths)for(const theme of themes){
    for(let repeat=1;repeat<=2;repeat++)await pair(`${fixture.name}-same-css-control-${repeat}`,fixture.fixture,width,theme,false,true);
    await pair(fixture.name,fixture.fixture,width,theme,false);
  }
  console.log(JSON.stringify({pass:true,fixtureComparisons:cases.length*widths.length*themes.length,diffComparisons:diffs.length*2*widths.length*themes.length}));
}finally{await browser.close();await server.stop(true);}

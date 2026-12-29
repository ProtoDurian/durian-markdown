import { chromium } from 'playwright';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { decodePng } from '../png.ts';

const root=resolve(import.meta.dir,'../..');
const widths=process.env.CODE_WIDTH?[Number(process.env.CODE_WIDTH)]:[1280,390];
const themes=process.env.CODE_THEME?[process.env.CODE_THEME]:['light','dark'];
const out=resolve(process.env.CODE_VISUAL_OUT??'code-visual-results');mkdirSync(out,{recursive:true});
const fixtures=[];
function collect(dir){for(const file of readdirSync(join(root,'fixtures',dir),{withFileTypes:true})){const path=join(dir,file.name);if(file.isDirectory())collect(path);else if(file.name.endsWith('.md'))fixtures.push(path);}}
collect('');fixtures.sort();
const js=readFileSync(join(root,'code-diagnostic-out/entry.js'));
const css=readFileSync(join(root,'dist/styles.css'),'utf8')+Array.from({length:8},(_,i)=>`.dh-doc .ch-pre::highlight(dmb-code-${i+1}){color:var(--ch-${i+1});}`).join('\n');
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const url=new URL(req.url);
  if(url.pathname==='/e.js')return new Response(js,{headers:{'content-type':'text/javascript'}});
  if(url.pathname==='/s.css')return new Response(css,{headers:{'content-type':'text/css'}});
  return new Response(`<!doctype html><html data-theme="${url.searchParams.get('theme')??'light'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/s.css"></head><body><div class="dh-doc-host" style="max-width:760px;margin:0 auto" id="root"></div><script type="module" src="/e.js"></script></body></html>`,{headers:{'content-type':'text/html'}});
}});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']});
const origin=`http://127.0.0.1:${server.port}`;
const rows=[];
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const tick=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
function compare(a,b){const left=decodePng(a),right=decodePng(b);if(left.w!==right.w||left.h!==right.h||left.ch!==right.ch)return{geometry:false,pixels:null,maxChannel:null};let pixels=0,maxChannel=0;for(let i=0;i<left.px.length;i+=left.ch){let different=false;for(let c=0;c<left.ch;c++){const delta=Math.abs(left.px[i+c]-right.px[i+c]);if(delta){different=true;maxChannel=Math.max(maxChannel,delta);}}if(different)pixels++;}return{geometry:true,pixels,maxChannel};}
async function render(mode,text,width,theme,print=false){
  const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width<500,colorScheme:theme,reducedMotion:'reduce'});
  try{
    // All external requests are blocked: this visual gate neither fetches media
    // nor depends on a remote service, font, map provider, or model.
    await context.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
    const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(String(error)));
    await page.goto(`${origin}/?mode=${mode}&theme=${theme}`);await page.waitForFunction(()=>typeof window.__fixture==='function');
    await page.evaluate(text=>window.__fixture(text),text);
    // Visit the whole page so both paths have awakened the same lazy parts.
    let y=0;while(y<await page.evaluate(()=>document.documentElement.scrollHeight)){await page.evaluate(y=>scrollTo(0,y),y);await tick(page);y+=700;if(y>200000)throw Error('fixture page exceeds the visual runner limit');}
    await page.evaluate(()=>scrollTo(0,0));await tick(page);await page.waitForTimeout(300);
    if(print){await page.emulateMedia({media:'print'});await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));await tick(page);}
    const height=await page.evaluate(()=>document.documentElement.scrollHeight);
    const shots=[];for(let y=0;y<height;y+=8000)shots.push(await page.screenshot({clip:{x:0,y,width,height:Math.min(8000,height-y)},animations:'disabled'}));
    const colour=await page.evaluate(()=>({spans:document.querySelectorAll('.code-block .ch-pre span').length,ranges:CSS.highlights?[...CSS.highlights.values()].reduce((n,h)=>n+h.size,0):0}));
    if(errors.length)throw Error(errors.join('\n'));
    return{height,shots,colour};
  }finally{await context.close();}
}
try{
  const metadata={browser:browser.version(),fixtures:fixtures.length,jsSha256:hash(js),cssSha256:hash(Buffer.from(css)),widths,themes,modes:['native','native-fallback'],motion:'off/static',externalRequests:'blocked'};
  writeFileSync(join(out,'metadata.json'),JSON.stringify(metadata,null,2)+'\n');
  // Lifecycle and forced-fallback controls precede the full fixture matrix.
  const source='```ts\nexport async function work() { return null; }\n```';
  for(const width of widths)for(const theme of themes)for(const mode of ['base-control','native','native-fallback'])for(const print of [false,true]){
    const a=await render('base',source,width,theme,print),b=await render(mode,source,width,theme,print);
    const diffs=a.shots.map((shot,i)=>b.shots[i]?compare(shot,b.shots[i]):{geometry:false,pixels:null});
    const row={control:true,width,theme,mode,print,height:a.height,candidateHeight:b.height,diffs,colour:b.colour};rows.push(row);writeFileSync(join(out,'results.json'),JSON.stringify(rows,null,2)+'\n');
    if(mode==='native'&&!(b.colour.ranges>0&&b.colour.spans===0))throw Error('native positive control did not use Highlight ranges');
    if(mode==='native-fallback'&&!(b.colour.ranges===0&&b.colour.spans>0))throw Error('forced fallback control did not retain syntax spans');
    if(a.height!==b.height||a.shots.length!==b.shots.length||diffs.some(diff=>!diff.geometry||diff.pixels!==0)){
      a.shots.forEach((shot,i)=>writeFileSync(join(out,`control-${width}-${theme}-${mode}-${print}-base-${i}.png`),shot));b.shots.forEach((shot,i)=>writeFileSync(join(out,`control-${width}-${theme}-${mode}-${print}-candidate-${i}.png`),shot));throw Error('visual control differs; stop this candidate');
    }
  }
  {
    const context=await browser.newContext();try{const page=await context.newPage();await page.goto(`${origin}/?mode=native`);await page.waitForFunction(()=>typeof window.__lifecycle==='function');const counts=await page.evaluate(()=>window.__lifecycle());writeFileSync(join(out,'lifecycle.json'),JSON.stringify(counts)+'\n');if(!(counts[0]>0&&counts[1]>0&&counts[2]===0))throw Error('native highlight lifecycle leaked or lost ranges');}finally{await context.close();}
  }
  for(const fixture of fixtures)for(const width of widths)for(const theme of themes){
    const text=readFileSync(join(root,'fixtures',fixture),'utf8');const a=await render('base',text,width,theme);
    for(const mode of ['native','native-fallback']){
    const b=await render(mode,text,width,theme);
    const diffs=a.shots.map((shot,i)=>b.shots[i]?compare(shot,b.shots[i]):{geometry:false,pixels:null});
    const row={fixture,width,theme,mode,height:a.height,candidateHeight:b.height,baseHashes:a.shots.map(hash),candidateHashes:b.shots.map(hash),diffs,base:a.colour,candidate:b.colour};rows.push(row);writeFileSync(join(out,'results.json'),JSON.stringify(rows,null,2)+'\n');console.log(JSON.stringify(row));
    if(a.height!==b.height||a.shots.length!==b.shots.length||diffs.some(diff=>!diff.geometry||diff.pixels!==0)){
      const name=fixture.replace(/[^a-z0-9.-]/gi,'_');a.shots.forEach((shot,i)=>writeFileSync(join(out,`${name}-${width}-${theme}-base-${i}.png`),shot));b.shots.forEach((shot,i)=>writeFileSync(join(out,`${name}-${width}-${theme}-${mode}-${i}.png`),shot));throw Error('fixture pixels differ; stop this candidate');
    }
    }
  }
  console.log(JSON.stringify({pass:true,fixtureComparisons:fixtures.length*widths.length*themes.length*2,controls:widths.length*themes.length*6}));
}finally{await browser.close();await server.stop(true);}

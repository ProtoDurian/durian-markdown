import{chromium}from'playwright';
import{readFileSync,writeFileSync,mkdirSync,appendFileSync}from'node:fs';
import{resolve,join}from'node:path';
import{createHash}from'node:crypto';
import{text}from'./text.ts';
import{mixed}from'../../test/text-gen.ts';
const out=resolve(process.env.RENDERER_HISTORY_OUT??'renderer-history-results');mkdirSync(out,{recursive:true});
const source=resolve(process.env.RENDERER_WORKTREES??'..');
const tags=['v0.6.2','v0.7.0','v0.8.0','v0.8.1','v0.9.0','v0.10.0','v0.12.0','v0.13.0'];
const lanes=['v0.6.2','v0.13.0','v0.8.1','v0.7.0','v0.8.0','v0.9.0','v0.10.0','v0.12.0','v0.13.0-control'];
const scripts=new Map(tags.map(tag=>[tag,readFileSync(join(source,`renderer-${tag}`,'out/entry.js'))]));
const css=readFileSync(join(source,'renderer-v0.13.0/dist/styles.css'));
const actual=Array.from({length:120},(_,n)=>text(n+1)),positive=Array.from({length:120},(_,i)=>mixed(2048+i%4*512));
const rounds=Number(process.env.REPS??10);if(!Number.isInteger(rounds)||rounds<1||rounds>20)throw Error('REPS must be1..20');
const rows=[],probes=[];
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const url=new URL(req.url),tag=url.searchParams.get('tag')??'v0.13.0';if(url.pathname==='/e.js')return new Response(scripts.get(tag),{headers:{'content-type':'text/javascript'}});if(url.pathname==='/s.css')return new Response(css,{headers:{'content-type':'text/css'}});return new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/s.css"></head><body><div id="root" class="dh-doc-host" style="max-width:760px;margin:0 auto"></div><script type="module" src="/e.js?tag=${tag}"></script></body></html>`,{headers:{'content-type':'text/html'}});}});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']});
const q=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];
async function pageFor(tag,width,probe=false){const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width<500});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));await page.goto(`http://127.0.0.1:${server.port}/?tag=${tag}${probe?'&probe=1':''}`);await page.waitForFunction(()=>typeof window.__bench==='function');return{context,page,errors};}
try{
  writeFileSync(join(out,'metadata.json'),JSON.stringify({browser:browser.version(),rounds,lanes,fixture:'actual made-up text(n),120 replies,no tabs,synthetic stable div/pre/code hostslot',constantCssSha256:hash(css),scripts:Object.fromEntries([...scripts].map(([tag,js])=>[tag,hash(js)])),timings:'untraced,un-instrumented; phone draw CPU6; independent probes CPU1'},null,2)+'\n');
  for(let round=0;round<rounds;round++)for(const width of[1280,390])for(const lane of round%2?[...lanes].reverse():lanes){
    const tag=lane.replace('-control',''),{context,page,errors}=await pageFor(tag,width);
    try{const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:width===390?6:1});const result=await page.evaluate(texts=>window.__bench(texts),actual);if(result.figures!==0)throw Error('actual fixture must have zero figures');if(errors.length)throw Error(errors.join('\n'));rows.push({round:round+1,width,lane,parseMs:result.parseMs,drawMs:result.mount.reduce((a,b)=>a+b,0),replyP50:q(result.mount,.5),replyP90:q(result.mount,.9),nodes:result.nodes,figures:result.figures});writeFileSync(join(out,'raw.json'),JSON.stringify(rows,null,2)+'\n');console.log(JSON.stringify(rows.at(-1)));}finally{await context.close();}
  }
  // Instrumentation is deliberately separate from every reported timing sample.
  for(const tag of['v0.7.0','v0.8.0','v0.12.0','v0.13.0'])for(const width of[1280,390])for(const fixture of['actual','tabs-positive']){
    const{context,page,errors}=await pageFor(tag,width,true);try{const mount=await page.evaluate(texts=>window.__bench(texts),fixture==='actual'?actual:positive);const observed=await page.evaluate(()=>window.__observe());if(errors.length)throw Error(errors.join('\n'));const probe={tag,width,fixture,mount,observed};probes.push(probe);writeFileSync(join(out,'probes.json'),JSON.stringify(probes,null,2)+'\n');console.log(JSON.stringify({probe}));}finally{await context.close();}
  }
  const summary=[];for(const width of[1280,390])for(const lane of lanes){const samples=rows.filter(row=>row.width===width&&row.lane===lane);summary.push({width,lane,runs:samples.length,nodes:[...new Set(samples.map(row=>row.nodes))],draw:{p50:q(samples.map(row=>row.drawMs),.5),p90:q(samples.map(row=>row.drawMs),.9)}});}
  writeFileSync(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,['| Width | Release/control | Runs | Element totals | Draw p50 / p90 ms |','| --- | --- | ---: | --- | ---: |',...summary.map(row=>`| ${row.width} | ${row.lane} | ${row.runs} | ${row.nodes.join(',')} | ${row.draw.p50.toFixed(2)} / ${row.draw.p90.toFixed(2)} |`)].join('\n')+'\n\nSee probes.json for separate getAnimations/figure-query/timer counts.\n');
}finally{await browser.close();await server.stop(true);}

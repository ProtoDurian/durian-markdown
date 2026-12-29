import{chromium}from'playwright';
import{readFileSync,writeFileSync,mkdirSync,appendFileSync}from'node:fs';
import{resolve,join}from'node:path';
import{createHash}from'node:crypto';
import{text}from'./text.ts';
const out=resolve('phone-effects-results');mkdirSync(out,{recursive:true});
const variants=JSON.parse(readFileSync(join(out,'variants.json'),'utf8'));
const lanes=[...variants.map(v=>v.name),'base013-control'];
const scripts=new Map(variants.map(v=>[v.name,readFileSync(join(out,'bundles',v.name,'entry.js'))]));
const css=readFileSync(resolve(process.env.PHONE_WORKTREES??'..','effects-v0.13.0/dist/styles.css'));
const rounds=10,texts=Array.from({length:120},(_,i)=>text(i+1)),rows=[];
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const url=new URL(req.url),lane=(url.searchParams.get('lane')??'base013').replace('-control','');if(url.pathname==='/e.js')return new Response(scripts.get(lane),{headers:{'content-type':'text/javascript'}});if(url.pathname==='/s.css')return new Response(css,{headers:{'content-type':'text/css'}});return new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/s.css"></head><body><div id="root" class="dh-doc-host" style="max-width:760px;margin:auto"></div><script type="module" src="/e.js?lane=${lane}"></script></body></html>`,{headers:{'content-type':'text/html'}});}});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']});
const q=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];
try{
  writeFileSync(join(out,'metadata.json'),JSON.stringify({browser:browser.version(),rounds,width:390,cpu:6,fixture:'120 ordinary text(n), no figures, fixed host div/pre/code, fixed0.13CSS',variants,cssSha256:createHash('sha256').update(css).digest('hex'),scripts:Object.fromEntries([...scripts].map(([name,js])=>[name,createHash('sha256').update(js).digest('hex')])),warning:'Ablations are diagnostic builds only, never a proposed behaviour-preserving production fix'},null,2)+'\n');
  for(let round=0;round<rounds;round++)for(const lane of round%2?[...lanes].reverse():lanes){
    const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true});
    try{
      const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));await page.goto(`http://127.0.0.1:${server.port}/?lane=${lane}`);await page.waitForFunction(()=>typeof window.__bench==='function');const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:6});await cdp.send('Performance.enable');
      const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));const a=await metrics(),mount=await page.evaluate(texts=>window.__bench(texts),texts),b=await metrics();if(errors.length)throw Error(errors.join('\n'));if(mount.figures!==0)throw Error('unexpectedfigures');
      const result={round:round+1,lane,drawMs:mount.mount.reduce((a,b)=>a+b,0),nodes:mount.nodes,figures:mount.figures,scriptMs:(b.ScriptDuration-a.ScriptDuration)*1000,styleMs:(b.RecalcStyleDuration-a.RecalcStyleDuration)*1000,layoutMs:(b.LayoutDuration-a.LayoutDuration)*1000};rows.push(result);writeFileSync(join(out,'raw.json'),JSON.stringify(rows,null,2)+'\n');console.log(JSON.stringify(result));
    }finally{await context.close();}
  }
  const summary=lanes.map(lane=>{const samples=rows.filter(row=>row.lane===lane);return{lane,runs:samples.length,nodes:[...new Set(samples.map(s=>s.nodes))],...Object.fromEntries(['drawMs','scriptMs','styleMs','layoutMs'].map(key=>[key,{p50:q(samples.map(s=>s[key]),.5),p90:q(samples.map(s=>s[key]),.9)}]))};});
  writeFileSync(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,['| Diagnostic build | Runs | Elements | Draw p50/p90 ms | Total script p50/p90 ms | Total style p50/p90 ms |','| --- | ---: | --- | ---: | ---: | ---: |',...summary.map(r=>`| ${r.lane} | ${r.runs} | ${r.nodes.join(',')} | ${r.drawMs.p50.toFixed(1)}/${r.drawMs.p90.toFixed(1)} | ${r.scriptMs.p50.toFixed(1)}/${r.scriptMs.p90.toFixed(1)} | ${r.styleMs.p50.toFixed(1)}/${r.styleMs.p90.toFixed(1)} |`)].join('\n')+'\n');
}finally{await browser.close();await server.stop(true);}

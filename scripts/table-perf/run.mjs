import {chromium} from 'playwright';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const out=resolve(process.env.TABLE_OUT??'table-perf-results');mkdirSync(out,{recursive:true});
const before=readFileSync(process.env.TABLE_BEFORE??'dist/table-perf/before.js'),after=readFileSync(process.env.TABLE_AFTER??'dist/table-perf/after.js'),css=readFileSync(process.env.TABLE_CSS??'dist/table-perf/styles.css');
const countOnly=process.argv.includes('--counts'),rounds=countOnly?0:Number(process.env.TABLE_ROUNDS??10),rows=[],probes=[];
const lanes=['before','after','after-control'],hash=b=>createHash('sha256').update(b).digest('hex');
const probeLanes=(process.env.TABLE_PROBE_LANES??(countOnly?'before':lanes.join(','))).split(',');
if(probeLanes.some(lane=>!lanes.includes(lane)))throw Error('unknown probe lane');
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const u=new URL(req.url),lane=u.searchParams.get('lane')??'before';if(u.pathname==='/entry.js')return new Response(lane==='before'?before:after,{headers:{'content-type':'text/javascript'}});if(u.pathname==='/style.css')return new Response(css,{headers:{'content-type':'text/css'}});return new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root" style="max-width:760px;margin:auto"></div><script type="module" src="/entry.js?lane=${lane}"></script></body></html>`,{headers:{'content-type':'text/html'}});}});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']});
async function traceLayouts(cdp,run){
 const done=new Promise(r=>cdp.once('Tracing.tracingComplete',r));
 await cdp.send('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline.stack',transferMode:'ReturnAsStream'});
 const value=await run();await cdp.send('Tracing.end');const {stream}=await done;let json='';
 while(true){const part=await cdp.send('IO.read',{handle:stream});json+=part.base64Encoded?Buffer.from(part.data,'base64').toString():part.data;if(part.eof)break;}await cdp.send('IO.close',{handle:stream});
 const layouts=JSON.parse(json).traceEvents.filter(e=>e.name==='Layout'&&e.ph==='X');
 return{value,layouts,forced:layouts.filter(e=>e.args?.beginData?.stackTrace?.length).length};
}
try{
 writeFileSync(join(out,'metadata.json'),JSON.stringify({browser:browser.version(),rounds,beforeSha256:hash(before),afterSha256:hash(after),controlSha256:hash(after),cssSha256:hash(css),timing:'120 ordinary replies, fixed synthetic div/pre/code slot; synchronous mounts and forced layout; parse and settle excluded',counts:'separate instrumented probes, no timing claims'},null,2));
 async function sample(lane,width,kind,probe){const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width<500});try{const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));await page.goto(`http://127.0.0.1:${server.port}/?lane=${lane}`);await page.waitForFunction(()=>typeof window.__bench==='function');const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:width<500?6:1});await cdp.send('Performance.enable');const metric=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
 const a=await metric(),mount=()=>page.evaluate(options=>window.__bench(options),{kind,probe});let result,forcedLayouts,b;
 if(probe){const trace=await traceLayouts(cdp,mount);result=trace.value;forcedLayouts=trace.forced;b=await metric();writeFileSync(join(out,`layouts-${lane}-${width}-${kind}.json`),JSON.stringify(trace.layouts,null,2));
 const positive=await traceLayouts(cdp,()=>page.evaluate(function forceLayoutControl(){const node=document.createElement('div');document.body.append(node);for(let i=0;i<3;i++){node.style.width=(100+i)+'px';void node.offsetWidth;}node.remove();}));if(positive.forced<3)throw Error('forced-layout trace positive control failed');writeFileSync(join(out,`layout-positive-${lane}-${width}-${kind}.json`),JSON.stringify({forced:positive.forced,layouts:positive.layouts},null,2));
 }else{result=await mount();b=await metric();}if(errors.length)throw Error(errors.join('\n'));return{lane,width,kind,...result,forcedLayouts,layoutCount:b.LayoutCount-a.LayoutCount,styleCount:b.RecalcStyleCount-a.RecalcStyleCount,layoutMs:(b.LayoutDuration-a.LayoutDuration)*1000};}finally{await context.close();}}
 for(let round=0;round<rounds;round++)for(const width of [1280,390])for(const lane of round%2?[...lanes].reverse():lanes){const row={round:round+1,...await sample(lane,width,'ordinary',false)};rows.push(row);writeFileSync(join(out,'raw.json'),JSON.stringify(rows,null,2));console.log(JSON.stringify(row));}
 for(const width of [1280,390])for(const lane of probeLanes)for(const kind of ['ordinary','many']){const row=await sample(lane,width,kind,true);probes.push(row);writeFileSync(join(out,'counts.json'),JSON.stringify(probes,null,2));console.log(JSON.stringify({probe:true,...row}));}
 const q=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];
 const summary=[1280,390].flatMap(width=>lanes.map(lane=>{const samples=rows.filter(r=>r.width===width&&r.lane===lane);return{width,lane,runs:samples.length,...Object.fromEntries(['drawMs','layoutCount','styleCount','layoutMs'].map(k=>[k,samples.length?{p50:q(samples.map(s=>s[k]),.5),p90:q(samples.map(s=>s[k]),.9)}:null]))};}));
 writeFileSync(join(out,'summary.json'),JSON.stringify(summary,null,2));
}finally{await browser.close();await server.stop(true);}

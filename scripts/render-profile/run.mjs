import {chromium} from 'playwright';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const out=resolve(process.env.PROFILE_OUT??'render-profile-results'),bundles=resolve('dist/render-profile');mkdirSync(out,{recursive:true});
const old=readFileSync(join(bundles,'old.js')),current=readFileSync(join(bundles,'current.js')),css=readFileSync(join(bundles,'styles.css'));
const lanes=['old062','current0134','current-control'],rows=[],profiles=[],hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const u=new URL(req.url),lane=u.searchParams.get('lane')??'current0134';if(u.pathname==='/entry.js')return new Response(lane==='old062'?old:current,{headers:{'content-type':'text/javascript'}});if(u.pathname==='/style.css')return new Response(css,{headers:{'content-type':'text/css'}});return new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root" style="max-width:760px;margin:auto"></div><script type="module" src="/entry.js?lane=${lane}"></script></body></html>`,{headers:{'content-type':'text/html'}});}});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']});
async function sample(lane,profile,round){const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true});try{
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>{errors.push(String(e));console.log(JSON.stringify({lane,round,bootError:String(e)}));});await page.goto(`http://127.0.0.1:${server.port}/?lane=${lane}`);if(errors.length)throw Error(errors.join('\n'));await page.waitForFunction(()=>typeof window.__bench==='function');
 const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:6});await cdp.send('Performance.enable');
 const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
 let done;if(profile){await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});await cdp.send('Profiler.start');done=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));await cdp.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,v8',transferMode:'ReturnAsStream'});}
 const before=await metrics(),result=await page.evaluate(trace=>window.__bench(trace),profile),after=await metrics();
 if(errors.length)throw Error(errors.join('\n'));if(result.nodes!==620||result.tables!==9||result.figures!==0)throw Error('profile fixture changed');
 if(profile){const cpu=await cdp.send('Profiler.stop');
 await page.evaluate(times=>{for(const t of times){const phases={'draw.start':t.drawStart,'react.start':t.drawStart,'root.start':t.rootStart,'root.end':t.rootEnd,'react.end':t.reactEnd,'force.start':t.reactEnd,'force.end':t.drawEnd,'draw.end':t.drawEnd};for(const [phase,startTime]of Object.entries(phases))performance.mark(`dmperf.${t.reply}.${phase}`,{startTime});}},result.phaseTimes);
 await cdp.send('Tracing.end');const {stream}=await done;let trace='';while(true){const part=await cdp.send('IO.read',{handle:stream});trace+=part.base64Encoded?Buffer.from(part.data,'base64').toString():part.data;if(part.eof)break;}await cdp.send('IO.close',{handle:stream});
 const prefix=`${lane}-${round}`;writeFileSync(join(out,`${prefix}.trace.json`),trace);writeFileSync(join(out,`${prefix}.cpuprofile`),JSON.stringify(cpu.profile));
 profiles.push({lane,round,prefix,...result,metrics:{layoutMs:(after.LayoutDuration-before.LayoutDuration)*1000,styleMs:(after.RecalcStyleDuration-before.RecalcStyleDuration)*1000,scriptMs:(after.ScriptDuration-before.ScriptDuration)*1000}});writeFileSync(join(out,'profile-index.json'),JSON.stringify(profiles,null,2));
 }else{rows.push({lane,round,...result,layoutMs:(after.LayoutDuration-before.LayoutDuration)*1000,styleMs:(after.RecalcStyleDuration-before.RecalcStyleDuration)*1000,scriptMs:(after.ScriptDuration-before.ScriptDuration)*1000});writeFileSync(join(out,'raw.json'),JSON.stringify(rows,null,2));}
 console.log(JSON.stringify({lane,round,profile,drawMs:result.drawMs,nodes:result.nodes}));
}finally{await context.close();}}
try{
 writeFileSync(join(out,'metadata.json'),JSON.stringify({browser:browser.version(),width:390,height:844,cpuThrottle:6,isMobile:true,rounds:10,profileRounds:3,samplingIntervalUs:1000,marks:'posthoc from recorded performance.now boundaries, after CPU profiler stops; no performance.mark calls during drawing',oldRef:'v0.6.2',currentRef:'83c288f5fa8425bc36278492ffe01cca505f6056',oldSha256:hash(old),currentSha256:hash(current),controlSha256:hash(current),cssSha256:hash(css),fixture:'120 ordinary made-up replies; fixed synthetic div/pre/code slot; 620 elements,9 tables,0 figures',timing:'drawing only: flushSync including createRoot, then forced host.offsetHeight; parse, appended host box and settling excluded',profileWarning:'CPU sampling, timeline recording and boundary reads still add overhead; profile totals are not uninstrumented timing results; asynchronous work outside draw marks is retained separately'},null,2));
 for(let round=1;round<=10;round++)for(const lane of round%2?lanes:[...lanes].reverse())await sample(lane,false,round);
 for(let round=1;round<=3;round++)for(const lane of round%2?lanes:[...lanes].reverse())await sample(lane,true,round);
 const q=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];
 writeFileSync(join(out,'summary.json'),JSON.stringify(lanes.map(lane=>{const selected=rows.filter(r=>r.lane===lane);return{lane,runs:selected.length,...Object.fromEntries(['drawMs','scriptMs','styleMs','layoutMs'].map(k=>[k,{p50:q(selected.map(r=>r[k]),.5),p90:q(selected.map(r=>r[k]),.9)}]))};}),null,2));
}finally{await browser.close();await server.stop(true);}

import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
const directory=resolve(process.env.STYLE_HISTORY_OUT??'style-history-results');mkdirSync(directory,{recursive:true});
const versions=['v0.6.2','v0.7.0','v0.8.0','v0.8.1','v0.9.0','v0.10.0','v0.12.0'];
// Endpoints, midpoint, then the two halves. Complete both halves to avoid
// assuming that the cost grows monotonically between releases.
const order=['v0.6.2','v0.12.0','v0.8.1','v0.7.0','v0.8.0','v0.9.0','v0.10.0','v0.12.0-control'];
const rounds=Number(process.env.REPS??10);if(!Number.isInteger(rounds)||rounds<1||rounds>20)throw Error('REPS must be1..20');
const styles=new Map(versions.map(tag=>[tag,readFileSync(join(directory,'css',`${tag}.css`),'utf8')]));
const body=readFileSync(join(directory,'body.html'),'utf8'),row=readFileSync(join(directory,'row.html'),'utf8');
const samples=[];const traces=[];
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){const url=new URL(req.url);if(url.pathname==='/s.css')return new Response(styles.get(url.searchParams.get('tag'))??'',{headers:{'content-type':'text/css'}});return new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link id="sheet" rel="stylesheet" href="/s.css?tag=v0.12.0"></head><body><div class="dh-doc-host" id="root" style="max-width:760px;margin:0 auto">${body}</div></body></html>`,{headers:{'content-type':'text/html'}});}});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']});
const q=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];
try{
  const metadata={browser:browser.version(),rounds,versions,order,domSha256:createHash('sha256').update(body).digest('hex'),kind:'static current DocumentView, ordinary Markdown and plain part fallbacks; historical CSS is attribution, not a visual replacement',css:Object.fromEntries([...styles].map(([tag,css])=>[tag,{bytes:Buffer.byteLength(css),sha256:createHash('sha256').update(css).digest('hex')}]))};
  writeFileSync(join(directory,'metadata.json'),JSON.stringify(metadata,null,2)+'\n');
  for(const width of [1280,390]){
    const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:width<500});
    try{
      const page=await context.newPage();await page.goto(`http://127.0.0.1:${server.port}/`);const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');
      const nodes=await page.locator('#root *').count();if(nodes!==17010)throw Error(`expected17010 static elements, got${nodes}`);
      const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(metric=>[metric.name,metric.value]));
      for(let round=0;round<rounds;round++)for(const lane of round%2?[...order].reverse():order){
        const tag=lane.replace('-control','');
        await page.evaluate(async ({tag,nonce})=>{const link=document.getElementById('sheet');await new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=reject;link.href=`/s.css?tag=${tag}&trial=${nonce}`;});await document.fonts.ready;for(let i=0;i<3;i++){document.getElementById('root').style.setProperty('--history-warm',String(i));void document.body.offsetHeight;}},{tag,nonce:`${round}-${lane}`});
        const a=await metrics();await page.evaluate(()=>{for(let i=0;i<30;i++){document.getElementById('root').style.setProperty('--history-trial',String(i));void document.body.offsetHeight;}});const b=await metrics();
        const structure=await page.evaluate(()=>{const count=rules=>[...rules].reduce((n,rule)=>n+(rule.cssRules&&/^(CSSMediaRule|CSSSupportsRule|CSSContainerRule|CSSLayerBlockRule)$/.test(rule.constructor.name)?count(rule.cssRules):1),0);const style=getComputedStyle(document.querySelector('.dh-doc'));return{nodes:document.querySelectorAll('#root *').length,rootProperties:[...style].filter(name=>name.startsWith('--')).length,rules:[...document.styleSheets].reduce((n,sheet)=>n+count(sheet.cssRules),0)};});
        if(structure.nodes!==nodes)throw Error('historical CSS changed the supposedly static DOM');
        const appendStart=await metrics();await page.evaluate(html=>{const fragment=new DOMParser().parseFromString(html,'text/html').body.firstElementChild;document.getElementById('root').appendChild(document.importNode(fragment,true));void document.body.offsetHeight;},row);const appendEnd=await metrics();
        const appendedNodes=await page.locator('#root *').count();await page.evaluate(()=>{document.getElementById('root').lastElementChild.remove();void document.body.offsetHeight;});
        const result={width,round:round+1,lane,...structure,restyleMs:(b.RecalcStyleDuration-a.RecalcStyleDuration)*1000/30,recalculations:(b.RecalcStyleCount-a.RecalcStyleCount)/30,appendStyleMs:(appendEnd.RecalcStyleDuration-appendStart.RecalcStyleDuration)*1000,appendRecalculations:appendEnd.RecalcStyleCount-appendStart.RecalcStyleCount,appendedNodes:appendedNodes-nodes};
        samples.push(result);writeFileSync(join(directory,'raw.json'),JSON.stringify(samples,null,2)+'\n');console.log(JSON.stringify(result));
        if(round===rounds-1){
          await browser.startTracing(page,{categories:['devtools.timeline','disabled-by-default-devtools.timeline.invalidationTracking']});
          await page.evaluate(()=>{for(let i=0;i<3;i++){document.getElementById('root').style.setProperty('--history-trace',String(i));void document.body.offsetHeight;}});
          const events=JSON.parse((await browser.stopTracing()).toString()).traceEvents.filter(event=>event.name==='UpdateLayoutTree'&&event.ph==='X');const counts=events.map(event=>event.args?.elementCount??event.args?.beginData?.elementCount).filter(Number.isFinite);
          traces.push({width,lane,recalculations:events.length,countedRecalculations:counts.length,restyledElements:counts.length?counts.reduce((a,b)=>a+b,0):null});writeFileSync(join(directory,'traces.json'),JSON.stringify(traces,null,2)+'\n');
        }
      }
    }finally{await context.close();}
  }
  const summary=[];for(const width of[1280,390])for(const lane of order){const rows=samples.filter(row=>row.width===width&&row.lane===lane);summary.push({width,lane,runs:rows.length,nodes:rows[0].nodes,rootProperties:rows[0].rootProperties,rules:rows[0].rules,restyle:{p50:q(rows.map(row=>row.restyleMs),.5),p90:q(rows.map(row=>row.restyleMs),.9)},appendStyle:{p50:q(rows.map(row=>row.appendStyleMs),.5),p90:q(rows.map(row=>row.appendStyleMs),.9)}});}
  writeFileSync(join(directory,'summary.json'),JSON.stringify(summary,null,2)+'\n');
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,['| Width | Release/control | Runs | Elements | Rules | Root custom properties | Restyle p50 / p90 ms | Append style p50 / p90 ms |','| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',...summary.map(row=>`| ${row.width} | ${row.lane} | ${row.runs} | ${row.nodes} | ${row.rules} | ${row.rootProperties} | ${row.restyle.p50.toFixed(2)} / ${row.restyle.p90.toFixed(2)} | ${row.appendStyle.p50.toFixed(2)} / ${row.appendStyle.p90.toFixed(2)} |`)].join('\n')+'\n');
}finally{await browser.close();await server.stop(true);}

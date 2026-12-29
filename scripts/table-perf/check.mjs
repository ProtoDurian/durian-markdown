import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
const out=resolve(process.env.TABLE_OUT??'table-perf-results'),counts=JSON.parse(readFileSync(join(out,'counts.json'),'utf8')),results=[];
for(const width of [1280,390])for(const kind of ['ordinary','many']){
 const before=counts.find(r=>r.width===width&&r.kind===kind&&r.lane==='before');
 if(!before)throw Error('missing baseline count probe');
 for(const lane of ['after','after-control']){
  const after=counts.find(r=>r.width===width&&r.kind===kind&&r.lane===lane);
  if(!after||after.tables!==before.tables)throw Error('count probe changed its table fixture');
  const far=after.perTable.filter(t=>t.top>1844);
  if(!far.length||far.some(t=>t.reads!==0))throw Error('distant tables were sized before they came near');
  if(!(after.counters.resizeTargets<before.counters.resizeTargets))throw Error('distant table resize observers were not deferred');
  if(kind==='ordinary'&&!(after.counters.roomStyles<before.counters.roomStyles))throw Error('ordinary replies still do unnecessary room style walks');
  const bound=kind==='ordinary'?after.replies+2:4;
  if(!Number.isInteger(after.forcedLayouts)||after.forcedLayouts>bound)throw Error('synchronous layout count exceeded its batched bound');
  const positive=JSON.parse(readFileSync(join(out,`layout-positive-${lane}-${width}-${kind}.json`),'utf8'));
  if(positive.forced<3)throw Error('forced-layout counter did not recognize its positive control');
  results.push({width,kind,lane,tables:after.tables,farTables:far.length,farSizeReads:0,forcedLayouts:after.forcedLayouts,forcedLayoutBound:bound,resizeTargets:{before:before.counters.resizeTargets,after:after.counters.resizeTargets},roomStyles:{before:before.counters.roomStyles,after:after.counters.roomStyles}});
 }
}
writeFileSync(join(out,'regression-checks.json'),JSON.stringify(results,null,2));
console.log(JSON.stringify({pass:true,checks:results.length,results}));

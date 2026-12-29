import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
const source=resolve(process.env.PHONE_WORKTREES??'..'),out=resolve('phone-effects-results/bundles');mkdirSync(out,{recursive:true});
const variants=[
  {name:'old062',tag:'v0.6.2'},
  {name:'base070',tag:'v0.7.0'},
  {name:'no-table070',tag:'v0.7.0',table:true},
  {name:'base013',tag:'v0.13.0'},
  {name:'no-table013',tag:'v0.13.0',table:true},
  {name:'no-pause013',tag:'v0.13.0',pause:true},
  {name:'no-speed013',tag:'v0.13.0',speed:true},
  {name:'no-table-pause013',tag:'v0.13.0',table:true,pause:true},
];
for(const variant of variants){
  const dir=join(source,`effects-${variant.tag}`);
  let changed=false;
  const result=await Bun.build({entrypoints:[join(dir,'scripts/phone-effects/entry.tsx')],outdir:join(out,variant.name),target:'browser',minify:true,naming:'entry.js',
    plugins:[{name:'diagnostic-in-memory-effects',setup(build){build.onLoad({filter:/[/\\]src[/\\]react[/\\]document\.tsx$/},args=>{
      let contents=readFileSync(args.path,'utf8');
      const remove=(expression:RegExp,label:string)=>{if(!expression.test(contents))throw Error(`missing${label} in${variant.tag}`);contents=contents.replace(expression,`  // diagnostic build only: ${label} omitted`);changed=true;};
      if(variant.table)remove(/^  useTableMore\(root,.*$/m,'useTableMore');
      if(variant.pause)remove(/^  usePauseAway\(root\);.*$/m,'usePauseAway');
      if(variant.speed){if(!contents.includes('<SpeedScope>')||!contents.includes('</SpeedScope>'))throw Error('missingSpeedScope');contents=contents.replace('<SpeedScope>','<>').replace('</SpeedScope>','</>');changed=true;}
      return{contents,loader:'tsx'};
    });}}]});
  if(!result.success)throw Error(result.logs.join('\n'));
  if((variant.table||variant.pause||variant.speed)&&!changed)throw Error('ablation didnotrun');
  writeFileSync(join(out,variant.name,'variant.json'),JSON.stringify(variant,null,2)+'\n');
}
writeFileSync('phone-effects-results/variants.json',JSON.stringify(variants,null,2)+'\n');

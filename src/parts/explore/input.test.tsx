import {expect,test} from 'bun:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parse} from '../../index';
import View,{asQuery,inputMode,searchText} from './view';
import {runReaderQuery} from '../log/jq';
test('words search while a dot or pipe selects jq, including function starter chips',()=>{
 expect(inputMode('tea')).toBe('search');expect(inputMode('length')).toBe('search');expect(inputMode(' .items')).toBe('jq');expect(inputMode('| length')).toBe('jq');
 expect(asQuery('keys')).toBe('. | keys');expect(asQuery('.items')).toBe('.items');
});
test('a leading quote forces text, and only jq syntax errors allow text fallback',()=>{
 expect(inputMode('".env"')).toBe('search');expect(searchText('".env"')).toBe('.env');expect(searchText(' ".env')).toBe('.env');
 expect(runReaderQuery('.[',{})).toMatchObject({ok:false,syntax:true});
 const runtime=runReaderQuery('. | tonumber',{});
 expect(runtime.ok).toBe(false);expect('syntax' in runtime).toBe(false);
 const unsupported=runReaderQuery('. | walk(.)',{});
 expect(unsupported).toMatchObject({ok:false,kind:'unsupported'});expect('syntax' in unsupported).toBe(false);
 const depth=runReaderQuery('.'+'.a'.repeat(3000),{});
 expect(depth.ok).toBe(false);expect('syntax' in depth).toBe(false);
 const work=runReaderQuery('. | range(1e9)',{});
 expect(work).toMatchObject({ok:false,kind:'work'});expect('syntax' in work).toBe(false);
});
test('tree explorers render exactly one input; CSV renders a table without jq',()=>{
 for(const [lang,body]of [['json','{"a":1}'],['yaml','a: 1'],['toml','a=1'],['csv','a,b\n1,x']] as const){
  const block=parse('# Page\n\n```'+lang+' explore\n'+body+'\n```').blocks.find(x=>x.type==='explore')!;
  if(block.type!=='explore')throw Error('missing explorer');
  const html=renderToStaticMarkup(React.createElement(View as any,{data:block.data,static:false,initialView:"rich"}));
  if(lang==='csv'){expect(html).toContain('CSV table');expect(html).not.toContain('class="dx-q"');expect(html).not.toContain('Starter queries');}
  else {expect(html.match(/<input/g)?.length).toBe(1);expect(html).toContain('Search keys and values or run jq');}
 }
});
test('a legacy CSV query error stays visible after replacing its jq controls',()=>{
 const block=parse('# Page\n\n```csv explore query=".["\na,b\n1,x\n```').blocks.find(x=>x.type==='explore')!;
 if(block.type!=='explore')throw Error('missing explorer');
 expect(block.data.queryError).toBeTruthy();
 for(const initialView of ["raw","rich"]){
  const html=renderToStaticMarkup(React.createElement(View as any,{data:block.data,static:false,initialView}));
  expect(html).toContain('role="alert"');expect(html).toContain('query=:');expect(html).not.toContain('Legacy query result');
 }
});
test('CSV blanks keep numeric comparisons, and authored contains is shown on numeric columns',()=>{
 const render=(where:string)=>{
  const block=parse('# Page\n\n```csv explore where="'+where+'"\nregion,p95\nus,120\neu,\nap,90\n```').blocks.find(x=>x.type==='explore')!;
  if(block.type!=='explore')throw Error('missing explorer');
  return renderToStaticMarkup(React.createElement(View as any,{data:block.data,static:false,initialView:"rich"}));
 };
 const greater=render('p95>100');
 expect(greater).toMatch(/<select[^>]*aria-label="Compare p95"/);
 expect(greater).toContain('<option value="&gt;" selected="">');
 const contains=render('p95~2');
 expect(contains).toContain('<option value="~" selected="">contains</option>');
 expect(contains).toMatch(/type="search"[^>]*aria-label="Filter p95"/);
 // An authored numeric comparison on mixed text/number data must also stay honest.
 const block=parse('# Page\n\n```csv explore where="p95>100"\nregion,p95\nus,120\neu,unknown\nap,90\n```').blocks.find(x=>x.type==='explore')!;
 if(block.type!=='explore')throw Error('missing explorer');
 const mixed=renderToStaticMarkup(React.createElement(View as any,{data:block.data,static:false,initialView:"rich"}));
 expect(mixed).toContain('<option value="&gt;" selected="">');
});
test('contains on an all-number CSV column shows contains and accepts text',()=>{
 const block=parse('# Page\n\n```csv explore where="p95~2"\nregion,p95\nus,120\neu,25\nap,90\n```').blocks.find(x=>x.type==='explore')!;
 if(block.type!=='explore')throw Error('missing explorer');
 const html=renderToStaticMarkup(React.createElement(View as any,{data:block.data,static:false,initialView:"rich"}));
 expect(html).toContain('<option value="~" selected="">contains</option>');
 expect(html).toMatch(/type="search"[^>]*aria-label="Filter p95"/);
});
test('a column with numbers and blanks defaults to numeric controls without where',()=>{
 const block=parse('# Page\n\n```csv explore\nregion,p95\nus,120\neu,\nap,90\n```').blocks.find(x=>x.type==='explore')!;
 if(block.type!=='explore')throw Error('missing explorer');
 const html=renderToStaticMarkup(React.createElement(View as any,{data:block.data,static:false,initialView:"rich"}));
 expect(html).toMatch(/<select[^>]*aria-label="Compare p95"/);
 expect(html).toContain('<option value="=" selected="">');
 expect(html).toMatch(/type="number"[^>]*aria-label="Filter p95"/);
});

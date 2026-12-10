import {test,expect} from 'bun:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parse,check} from '../../index';
import View from './view';
const source=(attrs='')=>'# Page\n\n```log '+attrs+'\ninfo started\nerror timeout\n@highlight line 2 [bad] "the request timed out"\n```';
test('log wrap defaults on; off is accepted and explained to the LLM; other settings fail',()=>{
 const on=parse(source()).blocks.find(x=>x.type==='log')!,off=parse(source('wrap=off')).blocks.find(x=>x.type==='log')!;
 if(on.type!=='log'||off.type!=='log')throw Error('no log');expect(on.data.wrap).toBe(true);expect(off.data.wrap).toBe(false);
 expect(check(parse(source('wrap=off')))).toEqual([]);expect(parse(source('wrap=off')).llm).toContain('Line wrap: off');expect(parse(source()).llm).toContain('H1 line 2: the request timed out');
 expect(check(parse(source('wrap=maybe'))).some(p=>p.level==='error'&&p.message.includes('wrap='))).toBe(true);
});
test('each highlighted line uses a short marker; the key keeps its full reason',()=>{
 const block=parse(source()).blocks.find(x=>x.type==='log')!;if(block.type!=='log')throw Error('no log');
 const html=renderToStaticMarkup(React.createElement(View as any,{data:block.data,static:false}));
 expect(html).toMatch(/class="lg-why tone-bad"[^>]*>H1<\/button>/);expect(html).toContain('<b>H1</b> the request timed out');expect(html).toContain('Wrap: on');
 expect([...html.matchAll(/class="lg-why[^>]*>([^<]*)/g)].map(m=>m[1])).toEqual(['H1']);
});

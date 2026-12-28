import {describe,expect,test} from 'bun:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parse} from '../src/index';
import {highlight} from '../src/server';
import {SourceTokens,sourceLines,sourceTokens} from '../src/ui/source';
import ExploreView from '../src/parts/explore/view';
import {SelectorRow} from '../src/parts/kit/selector';
import {CodeBlock} from '../src/react/markdown';
import {Controls} from '../src/ui/parts';
import {UI} from '../src/ui/ui';
import {decodeHTML} from 'entities';
import {RawView} from '../src/parts/explore/view';

const textOf=(ts:ReturnType<typeof sourceTokens>)=>ts.map(t=>typeof t==='string'?t:t[0]).join('');
const shownText=(html:string)=>decodeHTML(html.replace(/<[^>]*>/g,''));
describe('source syntax colours',()=>{
 test('explorer annotation-looking comments remain visible on their original lines',async()=>{
  const body='# !mark Stock metadata\nname: tea\ncount: 42';
  const doc=await highlight(parse('# Page\n\n```yaml explore\n'+body+'\n```'));
  const b=doc.blocks.find(b=>b.type==='explore')!;if(b.type!=='explore')throw Error('missing explorer');
  const html=renderToStaticMarkup(<RawView text={b.data.raw} lang="yaml" hl={b.data.rawHl}/>);
  const lines=Array.from(html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g),m=>shownText(m[1]));
  expect(lines.join('\n')).toBe(b.data.raw);expect(lines[0]).toBe('# !mark Stock metadata');
 });
 test('diff annotation-looking comments display every source character',async()=>{
  const doc=await highlight(parse('# Page\n\n```diff\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-console.log(0); // !mark\n+console.log(1); // !mark\n```'));
  const b=doc.blocks.find(b=>b.type==='diff')!;if(b.type!=='diff')throw Error('missing diff');
  for(const l of b.data.files[0].hunks[0].lines){
   expect(shownText(renderToStaticMarkup(<SourceTokens text={l.text} lang="ts" tokens={l.hl}/>))).toBe(l.text);
  }
 });
 test('ordinary fenced code has syntax colours even before server highlighting',()=>{
  for(const [lang,text]of [['json','{"n":42}'],['yaml','n: 42'],['sql','SELECT * FROM data LIMIT 42']]){
   const h=renderToStaticMarkup(<CodeBlock lang={lang} text={text}/>);expect(h).toContain('color:var(--ch-');expect(h.replace(/<[^>]*>/g,'')).toContain('42');
  }
 });
 for(const [lang,text]of [
  ['json','{"tea":true,"qty":42,"value":"<script>"}'],
  ['yaml','items:\n  - name: tea\n    count: 42 # stock'],
  ['toml','[stock]\nname = "tea"\ncount = 42'],
  ['csv','name,count\n"tea, green",42\n"two\nlines","a""b"'],
  ['sql',"SELECT name, COUNT(*) FROM data WHERE qty > 42 AND name = 'tea'"],
  ['log','level=info duration=42 status="ready"'],
  ['bash',"curl -X POST 'https://example.test' -d '{\"a\":42}'"],
 ] as const)test(`${lang}: preserves every byte and colours meaningful tokens`,()=>{
  const tokens=sourceTokens(text,lang);expect(textOf(tokens)).toBe(text);expect(tokens.filter(t=>typeof t!=='string').length).toBeGreaterThan(1);
  expect(sourceLines({tokens})?.map(textOf).join('\n')).toBe(text);
 });
 test('hostile source is text, never markup; marks survive token boundaries',()=>{
  const h=renderToStaticMarkup(<SourceTokens lang="json" text={'"<img src=x onerror=alert(1)>"'} marks={[[0,8]]} markClass="hit"/>);
  expect(h).not.toContain('<img');expect(h).toContain('&lt;img');expect(h).toContain('class="hit"');expect(h).not.toContain('innerHTML');
 });
 test('Code Hike colours every explorer language that has a grammar; CSV uses its field scanner',async()=>{
  for(const [lang,body]of [['json','{"a":42}'],['yaml','a: 42'],['toml','a = 42'],['csv','name,n\ntea,42']]){
   const doc=await highlight(parse('# Page\n\n```'+lang+' explore\n'+body+'\n```'));
   const b=doc.blocks.find(b=>b.type==='explore')!;if(b.type!=='explore')throw Error('missing explorer');
   if(lang!=='csv')expect(sourceLines(b.data.rawHl)?.flat().some(t=>typeof t!=='string')).toBe(true);
   const h=renderToStaticMarkup(<ExploreView data={b.data} {...{static:false} as any}/>);
   expect(h).toContain('aria-pressed="true">Raw');expect(h).toMatch(/color:var\(--(?:ch|syntax)-/);expect(h).not.toContain('dx-tree');
  }
 });
 test('diff code gets the file grammar while retaining changed-word ranges',async()=>{
  const doc=await highlight(parse('# Page\n\n```diff\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-const n = 1;\n+const n = 2;\n```'));
  const b=doc.blocks.find(b=>b.type==='diff')!;if(b.type!=='diff')throw Error('missing diff');
  for(const line of b.data.files[0].hunks[0].lines){expect(textOf(line.hl!)).toBe(line.text);expect(line.hl!.some(t=>typeof t!=='string')).toBe(true);expect(line.marks?.length).toBeGreaterThan(0);}
 });
 test('a long malformed string stays lossless',()=>{
  const text='"'+String.raw`\\`.repeat(20_000)+'<script>';expect(textOf(sourceTokens(text,'json'))).toBe(text);
 });
});

test('each selector set has its own row and a keyboard-scrollable region, including list selectors',()=>{
 const h=renderToStaticMarkup(<div><SelectorRow aria-label="View"><button className="dh-control">Raw</button><button className="dh-control">Rich</button></SelectorRow><SelectorRow as="ol" aria-label="Options"><li className="dh-control"><button className="dh-control">One</button></li></SelectorRow></div>);
 expect(h.match(/class="dh-selector-line"/g)?.length).toBe(2);expect(h.match(/data-dh-selector="" tabindex="0"/g)?.length).toBe(2);expect(h).toContain('<ol aria-label="Options"');
});

test('step players keep the counter and every action in one scrollable row',()=>{
 const h=renderToStaticMarkup(<Controls ui={UI.en} i={98} n={100} onGo={()=>{}} onPlay={()=>{}} onSpeed={()=>{}}/>);
 expect(h).toContain('class="dh-selector-line"');expect(h).toMatch(/class="ctl"[^>]*data-dh-selector=""/);expect(h).toContain('99 / 100');expect(h).toContain('aria-label="Speed 1×"');
});

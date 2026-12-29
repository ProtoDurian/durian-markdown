import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Pre, type HighlightedCode, type AnnotationHandler } from 'codehike/code';
import { parse } from '../../src/index';
import { DocumentView } from '../../src/react/document';
import { DhDocument } from '../../src/react/strict';
import { taskBlock } from '../../example/host-block';
import { CodeBlock } from '../../src/react/markdown';
import { plainCode, type CodeSlotProps } from '../../src/react/context';
import { mark, add, del, lineTokens } from '../../src/ui/ch';

const mode = new URL(location.href).searchParams.get('mode') ?? 'base';
const tick = () => new Promise<void>(r => setTimeout(r, 0));
const handlers = [mark, add, del];
export function compact(code: HighlightedCode): HighlightedCode {
  const out: any[] = [];
  const tokens = code.tokens;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (Array.isArray(token) && token[1] && !token[2]) {
      let text = token[0];
      while (i + 1 < tokens.length) {
        const next = tokens[i + 1];
        if (Array.isArray(next) && next[1] === token[1] && !next[2]) { text += next[0]; i++; continue; }
        const after = tokens[i + 2];
        if (typeof next === 'string' && /^[ \t]+$/.test(next) && Array.isArray(after) && after[1] === token[1] && !after[2]) { text += next + after[0]; i += 2; continue; }
        break;
      }
      out.push([text, token[1]]);
    } else out.push(token);
  }
  return { ...code, tokens: out };
}
function Block({ code, lang, preRef, native = false }: {code:HighlightedCode;lang:string;preRef?:React.RefObject<HTMLPreElement>;native?:boolean}) {
  return <div className="code-block">{lang ? <span className="code-lang">{lang}</span> : null}<Pre ref={preRef} code={lineTokens(code)} handlers={native ? nativeHandlers : handlers} className="ch-pre" /></div>;
}
function Coalesced(p: CodeSlotProps) { return <Block code={compact((p.hl as HighlightedCode|undefined)??plainCode(p.text,p.lang||'text'))} lang={p.lang}/>; }
function Off(p: CodeSlotProps) {const code=(p.hl as HighlightedCode|undefined)??plainCode(p.text,'text');return <Block code={code} lang={p.lang}/>;}
function Near(p: CodeSlotProps) {
  const pre = React.useRef<HTMLPreElement>(null);
  const [ready,setReady] = React.useState(false);
  React.useLayoutEffect(()=>{
    const el=pre.current!;
    const rect=el.getBoundingClientRect();
    if(rect.bottom>=-800 && rect.top<=innerHeight+800) setReady(true);
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setReady(true);observer.disconnect();}},{rootMargin:'800px'});
    observer.observe(el);return()=>observer.disconnect();
  },[]);
  React.useLayoutEffect(()=>{pre.current!.dataset.coloured=String(ready);},[ready]);
  return <Block code={(p.hl as HighlightedCode|undefined)??plainCode(p.text,ready?p.lang||'text':'text')} lang={p.lang} preRef={pre}/>;
}
const nativeHandlers:AnnotationHandler[]=[...handlers,{name:'native-colours',Token:p=><>{p.value}</>}];
const supported=()=>mode!=='native-fallback'&&typeof CSS!=='undefined'&&'highlights' in CSS&&typeof (window as any).Highlight==='function';
const subscribe=()=>()=>{};
function Native(p: CodeSlotProps) {
  const can=React.useSyncExternalStore(subscribe,supported,()=>false);
  const ref=React.useRef<HTMLPreElement>(null);
  const code=React.useMemo(()=>plainCode(p.text,p.lang||'text'),[p.text,p.lang]);
  React.useLayoutEffect(()=>{
    if(!can||p.hl)return;
    const pre=ref.current!;
    if(pre.textContent!==code.code) throw Error('Code Hike text differs from source');
    const walker=pre.ownerDocument.createTreeWalker(pre,NodeFilter.SHOW_TEXT);
    const nodes:{node:Text;start:number;end:number}[]=[];let position=0;
    for(let node=walker.nextNode();node;node=walker.nextNode()){const end=position+(node.textContent?.length??0);nodes.push({node:node as Text,start:position,end});position=end;}
    const added:{highlight:any;range:Range;name:string}[]=[];
    let offset=0,index=0;
    for(const token of code.tokens){const value=typeof token==='string'?token:token[0];const end=offset+value.length;
      if(Array.isArray(token)&&value.length){
        const match=/^var\(--ch-(\d+)\)$/.exec(token[1]??'');
        if(!match)throw Error('unsupported highlight style');
        while(index<nodes.length-1&&nodes[index]!.end<=offset)index++;
        let last=index;while(last<nodes.length-1&&nodes[last]!.end<end)last++;
        const range=pre.ownerDocument.createRange();range.setStart(nodes[index]!.node,offset-nodes[index]!.start);range.setEnd(nodes[last]!.node,end-nodes[last]!.start);
        const name=`dmb-code-${match[1]}`;
        const registry=(CSS as any).highlights;
        let highlight=registry.get(name);if(!highlight){highlight=new (window as any).Highlight();registry.set(name,highlight);}
        highlight.add(range);added.push({highlight,range,name});
      }offset=end;
    }
    pre.dataset.coloured='true';
    return()=>{for(const item of added){item.highlight.delete(item.range);if(item.highlight.size===0)(CSS as any).highlights.delete(item.name);}};
  },[can,code,p.hl]);
  if(p.hl||!can)return <CodeBlock text={p.text} lang={p.lang} hl={p.hl}/>;
  return <Block code={code} lang={p.lang} preRef={ref} native/>;
}
function Candidate(p:CodeSlotProps) {
  if(mode==='coalesce')return <Coalesced {...p}/>;
  if(mode==='off')return <Off {...p}/>;
  if(mode==='near')return <Near {...p}/>;
  if(mode==='native'||mode==='native-fallback')return <Native {...p}/>;
  return <CodeBlock text={p.text} lang={p.lang} hl={p.hl}/>;
}
(window as any).__bench=async(texts:string[])=>{
  const longs:number[]=[];const po=new PerformanceObserver(list=>{for(const entry of list.getEntries())longs.push(entry.duration);});po.observe({entryTypes:['longtask']});
  const start=performance.now();const docs=texts.map(text=>parse(text,{frontMatter:false}));const parseMs=performance.now()-start;await tick();
  const host=document.getElementById('root')!;const mount:number[]=[];
  for(const doc of docs){const box=document.createElement('div');host.appendChild(box);const a=performance.now();flushSync(()=>createRoot(box).render(<DocumentView doc={doc} slots={{Code:Candidate}}/>));void host.offsetHeight;mount.push(performance.now()-a);await tick();}
  await new Promise(r=>setTimeout(r,300));po.disconnect();
  return{parseMs,mount,longs,nodes:host.querySelectorAll('*').length,spans:host.querySelectorAll('.ch-pre span').length,highlightRanges:supported()?[...(CSS as any).highlights.values()].reduce((n,h:any)=>n+h.size,0):0};
};
(window as any).__nearAudit=async()=>{
  const pre=[...document.querySelectorAll<HTMLElement>('.code-block .ch-pre')].at(-1)!;
  const before={height:pre.getBoundingClientRect().height,ready:pre.dataset.coloured};
  pre.scrollIntoView();
  const frames:any[]=[];
  for(let i=0;i<5;i++)await new Promise<void>(resolve=>requestAnimationFrame(()=>{frames.push({height:pre.getBoundingClientRect().height,ready:pre.dataset.coloured,top:pre.getBoundingClientRect().top});resolve();}));
  return{before,frames};
};
(window as any).__fixture=async(text:string)=>{
  const host=document.getElementById('root')!;
  const doc=parse(text,{blocks:[taskBlock]});
  flushSync(()=>createRoot(host).render(<DhDocument doc={doc} blocks={[taskBlock]} slots={{Code:Candidate}} motion="off" static=""/>));
  await document.fonts.ready;
  await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
  return{height:document.documentElement.scrollHeight,nodes:host.querySelectorAll('*').length};
};
(window as any).__lifecycle=async()=>{
  const host=document.getElementById('root')!,root=createRoot(host),counts:number[]=[];
  const count=()=>supported()?[...(CSS as any).highlights.values()].reduce((n,h:any)=>n+h.size,0):0;
  for(const text of ['```ts\nexport async function a() { return null; }\n```','```ts\nconst n = 1;\n```']){
    flushSync(()=>root.render(<DocumentView doc={parse(text)} slots={{Code:Candidate}}/>));counts.push(count());
  }
  flushSync(()=>root.unmount());counts.push(count());
  return counts;
};

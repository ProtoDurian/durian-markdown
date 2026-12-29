import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {parse} from '../../src/index';
import {DocumentView} from '../../src/react/document';
// One synthetic, fixed host slot in every release. It represents the integration
// point; no private host component, stylesheet, or application code is included.
function HostCode({text}:{text:string}){return <div className="host-code"><pre><code>{text}</code></pre></div>;}
const tick=()=>new Promise<void>(r=>setTimeout(r,0));
const counters={getAnimations:0,getAnimationsMs:0,returnedAnimations:0,figureQueries:0,figureQueryMs:0,intervals:0,intervals2000:0};
if(new URL(location.href).searchParams.has('probe')){
  const get=document.getAnimations.bind(document);document.getAnimations=(...args:Parameters<Document['getAnimations']>)=>{const start=performance.now();const result=get(...args);counters.getAnimations++;counters.getAnimationsMs+=performance.now()-start;counters.returnedAnimations+=result.length;return result;};
  const query=Element.prototype.querySelectorAll;Element.prototype.querySelectorAll=function(this:Element,selector:string){if(selector!=='figure')return query.call(this,selector);const start=performance.now();const result=query.call(this,selector);counters.figureQueries++;counters.figureQueryMs+=performance.now()-start;return result;} as typeof query;
  const interval=window.setInterval.bind(window);window.setInterval=((...args:Parameters<typeof window.setInterval>)=>{counters.intervals++;if(args[1]===2000)counters.intervals2000++;return interval(...args);}) as typeof window.setInterval;
}
(window as any).__bench=async(texts:string[])=>{
  const start=performance.now(),docs=texts.map(t=>parse(t,{frontMatter:false})),parseMs=performance.now()-start;await tick();
  const host=document.getElementById('root')!,mount:number[]=[];
  for(const doc of docs){const box=document.createElement('div');host.appendChild(box);const a=performance.now();flushSync(()=>createRoot(box).render(<DocumentView doc={doc} slots={{Code:HostCode}}/>));void host.offsetHeight;mount.push(performance.now()-a);await tick();}
  await new Promise(r=>setTimeout(r,300));return{parseMs,mount,nodes:host.querySelectorAll('*').length,figures:host.querySelectorAll('figure').length,counters:{...counters}};
};
(window as any).__observe=async()=>{
  const before={...counters};for(let i=0;i<12;i++){window.scrollTo(0,i%2?0:document.documentElement.scrollHeight);await new Promise<void>(r=>requestAnimationFrame(()=>r()));}
  await new Promise(r=>setTimeout(r,2300));return{before,after:{...counters},figures:document.querySelectorAll('#root figure').length,nodes:document.querySelectorAll('#root *').length};
};

import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCss} from '../../scripts/build-css';

export async function mediaSelectorFixture(){
 const dir=mkdtempSync(join(tmpdir(),'dh-media-selectors-')),root=join(import.meta.dir,'../..');
 const built=await Bun.build({entrypoints:[join(import.meta.dir,'media-selector-page.tsx')],outdir:dir,target:'browser',format:'esm',splitting:true,minify:true,define:{'process.env.NODE_ENV':'"production"'}});
 if(!built.success){rmSync(dir,{recursive:true,force:true});throw Error(built.logs.join('\n'));}
 writeFileSync(join(dir,'style.css'),buildCss()+'\nbody{margin:0}main{width:calc(100% - 32px);max-width:900px;margin:16px auto}');
 writeFileSync(join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><main id="root"></main><script src="/media-selector-page.js" type="module"></script>');
 const csp="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data:; connect-src 'self' blob:; worker-src 'self'; object-src 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types 'none'";
 const server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){const p=new URL(req.url).pathname;if(p==='/favicon.ico')return new Response(null,{status:204});if(p.includes('..'))return new Response('',{status:404});const file=p==='/form.pdf'?join(root,'src/parts/pdf/media/form.pdf'):p==='/talk.mp3'?join(root,'src/parts/audio/media/talk.mp3'):join(dir,p==='/'?'index.html':p.slice(1));if(!await Bun.file(file).exists())return new Response('not found',{status:404});return new Response(Bun.file(file),{headers:{'Content-Type':p.endsWith('.pdf')?'application/pdf':p.endsWith('.mp3')?'audio/mpeg':p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':'text/html','Content-Security-Policy':csp}});}});
 return {url:'http://127.0.0.1:'+server.port,close(){server.stop(true);rmSync(dir,{recursive:true,force:true});}};
}

export const mediaRowsJS=`(()=>{const selectors=['.pv-fit','.pv-tools[data-dh-selector]','.am-chapters'];return selectors.map(s=>{const e=document.querySelector(s)||document.querySelector(s==='.pv-fit'?'.pv-bar':'.pv-edit .pv-tools');if(!e)return {selector:s,missing:true};const r=e.getBoundingClientRect(),bs=[...e.querySelectorAll(s==='.pv-fit'?'button[aria-label="Fit width"],button[aria-label="Fit page"]':'button')],rects=bs.map(b=>b.getBoundingClientRect());return {selector:s,missing:false,rows:new Set(rects.map(b=>Math.round(b.top))).size,overflow:e.scrollWidth>e.clientWidth+2,overflowX:getComputedStyle(e).overflowX,wrap:getComputedStyle(e).flexWrap,more:e.dataset.more||'',mask:getComputedStyle(e).maskImage,ownRow:e.parentElement.classList.contains('dh-selector-line'),targets:bs.map((b,i)=>{const p=getComputedStyle(b,'::after'),h=Math.max(rects[i].height,parseFloat(p.height)||0);return {height:h,contained:rects[i].top+(rects[i].height-h)/2>=r.top-.1&&rects[i].bottom+(h-rects[i].height)/2<=r.bottom+.1};})};});})()`;

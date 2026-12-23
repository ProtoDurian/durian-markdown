import {tapFixture,tapBoxesJS} from "./helpers/slim-tap-fixture";
import {beforeAll,afterAll,describe,expect,test} from "bun:test";
import {which} from "bun";
import {launch,type Page} from "../scripts/cdp";

const withBrowser=!!which("google-chrome")&&process.env.DH_CDP_TEST!=="0";
let page:Page|null=null,server:ReturnType<typeof Bun.serve>|null=null;

beforeAll(async()=>{if(!withBrowser)return;const f=tapFixture();const bundle=await Bun.build({entrypoints:[new URL("./helpers/slim-tap-players-client.tsx",import.meta.url).pathname],target:"browser"});if(!bundle.success)throw Error(bundle.logs.join("\n"));const playersJS=await bundle.outputs[0].text();server=Bun.serve({hostname:"127.0.0.1",port:0,fetch(req){const p=new URL(req.url).pathname;if(p==="/style.css")return new Response(f.css,{headers:{"content-type":"text/css"}});if(p==="/players.js")return new Response(playersJS,{headers:{"content-type":"text/javascript"}});if(p==="/app.js")return new Response(f.js,{headers:{"content-type":"text/javascript"}});return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script>${p==='/players'?'<div id="players">'+f.players+'</div><script src="/players.js" type="module"></script>':f.body}`,{headers:{"content-type":"text/html"}});}});page=await launch();},120_000);
afterAll(async()=>{await page?.close();server?.stop(true);});


async function open(width:number,coarse=true){await page!.viewport(width,900,coarse);await page!.goto(`http://127.0.0.1:${server!.port}/`);}
describe.skipIf(!withBrowser)("slim controls have separate drawn and touch boxes",()=>{
 test('390: the real legacy footer is sticky with one steps/caption wrapper and no added frame height',async()=>{
  await page!.viewport(390,844,true);await page!.goto(`http://127.0.0.1:${server!.port}/players`);
  const f=await page!.eval<any>(`(()=>{const root=document.querySelector('[data-player="legacy"] .stg'),foot=root.querySelector('.stg-foot');root.querySelector('.stg-box-wrap').style.minHeight='1400px';const c=getComputedStyle(foot),before=root.getBoundingClientRect().height,frame=[c.paddingTop,c.paddingBottom,c.borderTopWidth,c.borderBottomWidth,c.marginTop,c.marginBottom];foot.style.position='static';const after=root.getBoundingClientRect().height;foot.style.removeProperty('position');scrollTo(0,scrollY+root.getBoundingClientRect().top+100);return {count:root.querySelectorAll('.stg-foot').length,steps:!!foot.querySelector(':scope > .dh-selector-line > ol.stg-steps'),caption:!!foot.querySelector(':scope > .stg-capbox'),position:c.position,bottom:c.bottom,frame,before,after,edge:foot.getBoundingClientRect().bottom,viewport:innerHeight};})()`);
  expect(f.count).toBe(1);expect(f.steps).toBe(true);expect(f.caption).toBe(true);expect(f.position).toBe('sticky');expect(f.bottom).toBe('0px');expect(f.frame).toEqual(['0px','0px','0px','0px','0px','0px']);expect(f.before).toBe(f.after);expect(Math.abs(f.edge-f.viewport)).toBeLessThanOrEqual(1);
 });
 for(const width of [360,375,390,412,430,844])test(`${width}: real engine footer and legacy header receive native edge taps`,async()=>{
  await page!.viewport(width,width===844?390:900,true);await page!.goto(`http://127.0.0.1:${server!.port}/players`);
  for(let i=0;i<40&&!await page!.eval<boolean>('document.documentElement.dataset.hydrated==="yes"');i++)await page!.sleep(25);
  const selectors=['[data-player="engine"] .stg-foot .ctl > button','[data-player="legacy"] .stg-ctl > button'];
  for(const selector of selectors){const n=await page!.eval<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);expect(n).toBe(4);
   const next=selector.includes('engine')?3:1;
   for(const [i,edge] of [[next,'top'],[0,'top'],[next,'bottom'],[0,'bottom'],[selector.includes('engine')?1:2,'top'],[selector.includes('engine')?1:2,'bottom'],[selector.includes('engine')?2:3,'top'],[selector.includes('engine')?2:3,'bottom']] as const){
    const p=await page!.eval<any>(`(()=>{const e=document.querySelectorAll(${JSON.stringify(selector)})[${i}];e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect(),ps=getComputedStyle(e,'::after'),row=e.closest('.ctl,.stg-ctl').getBoundingClientRect();e.dataset.case='player-${i}';return {x:r.x+r.width/2,y:${edge==='top'?'r.top-5':'r.bottom+5'},drawn:r.height,hit:parseFloat(ps.height),inside:r.top-6>=row.top&&r.bottom+6<=row.bottom,disabled:e.disabled};})()`);
    expect(p.drawn).toBe(32);expect(p.hit).toBeGreaterThanOrEqual(44);expect(p.inside).toBe(true);expect(p.disabled).toBe(false);
    await page!.eval(`delete document.documentElement.dataset.lastTap`);await page!.touch('touchStart',[{x:p.x,y:p.y}]);await page!.touch('touchEnd',[]);await page!.sleep(20);expect(await page!.eval<string>('document.documentElement.dataset.lastTap')).toBe(`player-${i}`);
    if(i===0||i===next)expect(await page!.eval<string>(`document.querySelector(${JSON.stringify(selector)}).closest('.stg').dataset.step`)).toBe(i===0?'1':'2');
   }
   if(selector.includes('engine')){
    const range=await page!.eval<any>(`(()=>{const row=document.querySelector('[data-player="engine"] .ctl'),c=getComputedStyle(row),mid=row.querySelector('.ctl-mid'),buttons=[...row.children].filter(e=>e.tagName==='BUTTON'),px=s=>parseFloat(s)||0,free=row.clientWidth-px(c.paddingLeft)-px(c.paddingRight)-buttons.reduce((w,b)=>w+b.getBoundingClientRect().width,0)-buttons.length*px(c.columnGap)-row.querySelector('.ctl-count').getBoundingClientRect().width-px(getComputedStyle(mid).columnGap);return {free,shown:getComputedStyle(row.querySelector('.ctl-range')).display!=='none'};})()`);
    expect(range.shown).toBe(range.free>=80);
   }
  }
 });
 test('1280: a 240 px log pane keeps its search inside the wrapper and clear of buttons',async()=>{
  await page!.viewport(1280,900,false);await page!.goto(`http://127.0.0.1:${server!.port}/players`);
  const b=await page!.eval<any>(`(()=>{const root=document.querySelector('[data-narrow-log]'),input=root.querySelector('.lg-input').getBoundingClientRect(),field=root.querySelector('.dh-tap-field').getBoundingClientRect();return {inside:input.left>=field.left&&input.right<=field.right+1,overlaps:[...root.querySelectorAll('.lg-bar button')].some(e=>{const r=e.getBoundingClientRect();return Math.min(input.right,r.right)>Math.max(input.left,r.left)+1&&Math.min(input.bottom,r.bottom)>Math.max(input.top,r.top)+1;})};})()`);expect(b.inside).toBe(true);expect(b.overlaps).toBe(false);
 });
 for(const width of [360,390]){
  test(`${width}: coarse targets are 44 px, controls stay 32 px, and neighbours/data do not overlap`,async()=>{
   await open(width);const rows=await page!.eval<any[]>(tapBoxesJS);expect(rows.length).toBeGreaterThan(25);
   for(const r of rows){expect(r.drawn,`${r.name} drawn`).toBe(r.pill?44:32);expect(r.height,`${r.name} tap`).toBeGreaterThanOrEqual(44);}
   const tracks=await page!.eval<number[]>(`[...document.querySelectorAll('.seg,.trace-seg,.gr-seg,.cmp-switch,.dx-switch')].map(e=>e.getBoundingClientRect().height)`);expect(tracks.length).toBeGreaterThan(4);expect(tracks.every(h=>h===52)).toBe(true); // pass 21j: the track is the switch itself (a 44 px button, 3 px of room and the 1 px edge), not a painted strip
   expect(await page!.eval<string>(`getComputedStyle(document.querySelector('.ctl-tick-mask')).overflow`)).toBe('hidden');
   const overlap=rows.flatMap((a,i)=>rows.slice(i+1).filter(b=>Math.min(a.right,b.right)>Math.max(a.x,b.x)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1).map(b=>[a.name,b.name]));expect(overlap).toEqual([]);
   const data=await page!.eval<any[]>(`[...document.querySelectorAll('[data-data-mark]')].map(e=>{const r=e.getBoundingClientRect();return {x:r.x,right:r.right,top:r.top,bottom:r.bottom};})`);
   expect(rows.some(a=>data.some(b=>Math.min(a.right,b.right)>Math.max(a.x,b.x)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1))).toBe(false);
  });
  for(const [name,selectors]of Object.entries({chips:['[data-case="choice-0"]','[data-case="view-b"]','[data-case="tab-b"]','[data-case="column"]'],player:['.ctl > button:nth-child(1)','.ctl > .btn-play','.ctl > .btn-speed','.ctl > .btn-go'],fields:['[data-case="search"]','[data-case="filter"]','[data-case="sql"]','[data-case="compare"]','[data-case="log"]','[data-case="graph"]'],actions:['[data-case="clear"]','[data-case="run"]','[data-case="sort"]','[data-case="more"]','[data-case="summary"]']})){
   test(`${width}: the top and bottom touch edges reach ${name}`,async()=>{await open(width);for(const selector of selectors){
    for(const edge of ['top','bottom']){
     const point=await page!.eval<any>(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center',behavior:'instant'});const k=e.closest('.dh-pill')?-1:1,r=e.getBoundingClientRect(),f=e.closest('.dh-tap-field'),paint=f?getComputedStyle(f,'::before'):null,h=paint&&paint.content!=='none'?parseFloat(paint.height):r.height,y=r.y+(r.height-h)/2;return {x:r.x+r.width/2,y:${edge==='top'?'y-5*k':'y+h+5*k'},case:e.dataset.case||e.textContent.trim(),field:e.matches('input,select'),select:e.matches('select')};})()`);
     await page!.touch("touchStart",[{x:point.x,y:point.y}]);await page!.touch("touchEnd",[]);
     if(point.field){await page!.sleep(30);const focused=await page!.eval<boolean>(`document.activeElement===document.querySelector(${JSON.stringify(selector)})`);expect(focused,selector+' '+edge).toBe(true);}
     else expect(await page!.eval("document.documentElement.dataset.lastTap")).toBe(point.case);if(point.select)await page!.key('Escape','Escape',27);
    }
   }});
  }
  test(`${width}: a touch starting above a chip still swipes its row`,async()=>{await open(width);const p=await page!.eval<any>(`(()=>{const r=document.querySelector('.cmp-tabs'),b=r.querySelector('button');r.scrollIntoView({block:'center',behavior:'instant'});return {x:r.getBoundingClientRect().right-20,y:b.getBoundingClientRect().top-4};})()`);await page!.touch("touchStart",[{x:p.x,y:p.y}]);for(let i=1;i<=6;i++)await page!.touch("touchMove",[{x:p.x-i*25,y:p.y}]);await page!.touch("touchEnd",[]);await page!.sleep(80);expect(await page!.eval("document.querySelector('.cmp-tabs').scrollLeft")).toBeGreaterThan(30);});
 }
 test("fine pointer controls keep their original 32 px boxes",async()=>{await open(390,false);const boxes=await page!.eval<any[]>(tapBoxesJS);for(const b of boxes){expect(b.drawn).toBe(32);expect(b.height).toBe(32);}});
 test("print does not paint touch-only field or segment surfaces",async()=>{
  await open(390);await page!.send('Emulation.setEmulatedMedia',{media:'print'});
  try{expect(await page!.eval<string>(`getComputedStyle(document.querySelector('.trace-seg'),'::before').display`)).toBe('none');expect(await page!.eval<string>(`getComputedStyle(document.querySelector('.dh-tap-field'),'::before').content`)).toBe('none');}
  finally{await page!.send('Emulation.setEmulatedMedia',{media:'screen'});}
 });
});

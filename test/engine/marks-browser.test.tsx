import { afterAll, beforeAll, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildCss } from "../../scripts/build-css";
import { launch, type Page } from "../../scripts/cdp";
import { parse } from "../../src/index";
import { MARKS_CAMERA, MARKS_REFERENCES } from "./marks-fixture";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
let dir = "", page: Page | undefined;
let server: ReturnType<typeof Bun.serve> | undefined;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-marks-"));
  const entry = join(dir,"entry.tsx"), repo = resolve(import.meta.dir,"../..");
  writeFileSync(entry, `import React from ${JSON.stringify(join(repo,"node_modules/react"))};import {createRoot} from ${JSON.stringify(join(repo,"node_modules/react-dom/client"))};import {MarksFixture} from ${JSON.stringify(join(import.meta.dir,"marks-fixture.tsx"))};createRoot(document.getElementById("root")).render(React.createElement(MarksFixture,{doc:${JSON.stringify(parse(MARKS_REFERENCES))},camera:${JSON.stringify(parse(MARKS_CAMERA))}}));`);
  const result = await Bun.build({entrypoints:[entry],outdir:dir,target:"browser"});
  if (!result.success) throw new Error(result.logs.map(String).join("\n"));
  writeFileSync(join(dir,"styles.css"),buildCss());
  writeFileSync(join(dir,"index.html"),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="styles.css"></head><body><div id="root"></div><script type="module" src="entry.js"></script></body></html>');
  server = Bun.serve({port:0,hostname:"127.0.0.1",async fetch(req){const name=new URL(req.url).pathname.slice(1)||"index.html",file=Bun.file(join(dir,name));return await file.exists()?new Response(file):new Response("not found",{status:404});}});
  page = await launch(); await page.viewport(390,844,true); await page.goto(`http://127.0.0.1:${server.port}/`);
  await page.send("Page.bringToFront");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled:true });
  await page.eval("new Promise((resolve,reject)=>{const start=Date.now();const poll=()=>document.querySelector('#first .chart-mark-ann')?resolve(true):Date.now()-start>10000?reject(new Error('marks did not render')):setTimeout(poll,30);poll()})");
},90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir,{recursive:true,force:true}); });

test.skipIf(!enabled)("numbered marks: hover, focus, tap, linked keys, dismissal and no reflow", async () => {
  const result = await page!.eval<any>(`(async()=>{
    const root=document.querySelector('#first'), mark=root.querySelector('.chart-mark-ann'), key=root.querySelector('.chart-note-key button');
    const tick=()=>new Promise(r=>setTimeout(r,60)), tip=()=>document.querySelector('[data-dh-slot="note-tooltip"]');
    const before=root.getBoundingClientRect().toJSON();
    const r=mark.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===mark;
    mark.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'})); await tick();
    const hover=tip()?.textContent, linked=key.classList.contains('is-note-active');
    const isolated=!document.querySelector('#second .is-note-active');
    const after=root.getBoundingClientRect().toJSON();
    mark.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); await tick(); const escape=!tip();
    key.focus(); await tick(); const focus=tip()?.textContent, back=mark.classList.contains('is-note-active');
    document.querySelector('#outside').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch'})); await tick(); const outside=!tip();
    mark.click(); await tick(); const tap=tip()?.textContent;
    const rect=tip()?.getBoundingClientRect(), inside=rect&&rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight;
    root.querySelector('.change-step').click(); await tick(); const reset=!tip();
    const label=root.querySelector('.eng-note-mark'); label.click(); await tick(); const labelWords=tip()?.textContent;
    return {hit,hover,linked,isolated,escape,focus,back,outside,tap,inside,reset,labelWords,noReflow:before.height===after.height&&before.width===after.width};
  })()`);
  expect(result).toEqual({hit:true,hover:"Release. The rollout began here",linked:true,isolated:true,escape:true,focus:"Release. The rollout began here",back:true,outside:true,tap:"Release. The rollout began here",inside:true,reset:true,labelWords:"next request",noReflow:true});
},30000);

test.skipIf(!enabled)("using a reference key preserves its citation's permanent description", async () => {
  const result = await page!.eval<any>(`(async()=>{
    const tick=()=>new Promise(r=>setTimeout(r,80)),mark=document.querySelector('.cite-mark'),row=document.querySelector('.refs-item');
    mark.scrollIntoView({block:'center'});await tick();const original=mark.getAttribute('aria-describedby');
    row.querySelector('.refs-num').focus();await tick();const tip=document.querySelector('[data-dh-slot="note-tooltip"]');
    const appended=!!original&&mark.getAttribute('aria-describedby')?.split(/\\s+/).includes(original)&&mark.getAttribute('aria-describedby')?.split(/\\s+/).includes(tip?.id);
    row.querySelector('.refs-num').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await tick();
    return {initial:original===row.id,appended,restored:mark.getAttribute('aria-describedby')===original};
  })()`);
  expect(result).toEqual({initial:true,appended:true,restored:true});
},30000);

test.skipIf(!enabled)("citations open on focus and tap and highlight their reference back", async () => {
  const result = await page!.eval<any>(`(async()=>{
    const tick=()=>new Promise(r=>setTimeout(r,80)), mark=document.querySelector('.cite-mark'), row=document.querySelector('.refs-item');
    mark.focus(); await tick(); const focus=mark.getAttribute('aria-expanded')==='true', linked=row.classList.contains('is-note-active');
    mark.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); await tick(); const escape=mark.getAttribute('aria-expanded')==='false';
    mark.click(); await tick(); const tap=mark.getAttribute('aria-expanded')==='true';
    row.querySelector('.refs-num').focus(); await tick(); const back=mark.classList.contains('is-note-active');
    return {focus,linked,escape,tap,back};
  })()`);
  expect(result).toEqual({focus:true,linked:true,escape:true,tap:true,back:true});
},30000);

test.skipIf(!enabled)("Escape dismisses a label without changing the zoomed camera, then resets with no tip", async () => {
  await page!.viewport(390,844,true);
  const result = await page!.eval<any>(`(async()=>{
    const tick=()=>new Promise(r=>setTimeout(r,100)),stage=document.querySelector('.camera-case .eng');
    stage.scrollIntoView({block:'center'});stage.focus();await tick();
    const svg=stage.querySelector('svg.eng-svg'),initial=svg.getAttribute('viewBox');
    stage.dispatchEvent(new KeyboardEvent('keydown',{key:'+',bubbles:true}));await tick();const zoomed=svg.getAttribute('viewBox');
    const mark=document.createElement('button');mark.type='button';mark.dataset.noteId='label:camera';mark.dataset.noteWords='Camera label';mark.textContent='1';stage.append(mark);mark.focus();await tick();
    const opened=!!document.querySelector('[data-dh-slot="note-tooltip"]');
    mark.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await tick();
    const dismissed=!document.querySelector('[data-dh-slot="note-tooltip"]'),retained=svg.getAttribute('viewBox')===zoomed;
    mark.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await tick();const reset=svg.getAttribute('viewBox')===initial;mark.remove();
    return {zoomed:zoomed!==initial,opened,dismissed,retained,reset};
  })()`);
  expect(result).toEqual({zoomed:true,opened:true,dismissed:true,retained:true,reset:true});
},30000);

test.skipIf(!enabled)("long note words remain readable by scrolling inside the viewport", async () => {
  const result = await page!.eval<any>(`(async()=>{
    const tick=()=>new Promise(r=>setTimeout(r,80)),mark=document.querySelector('#first .chart-mark-ann');mark.scrollIntoView({block:'center'});await tick();
    const old=mark.dataset.noteWords,words='Long note words that must remain available. '.repeat(300);mark.dataset.noteWords=words;mark.click();await tick();
    const tip=document.querySelector('[data-dh-slot="note-tooltip"]'),r=tip.getBoundingClientRect(),scroller=tip.querySelector('.dh-note-tip-words')||tip;
    scroller.scrollTop=scroller.scrollHeight;
    const result={full:tip.textContent===words,inside:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,scrolls:scroller.scrollTop>0};
    mark.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));mark.dataset.noteWords=old;return result;
  })()`);
  expect(result).toEqual({full:true,inside:true,scrolls:true});
},30000);

test.skipIf(!enabled)("a mark clipped by a scroll container leaves its tooltip beside the key", async () => {
  const local = await page!.eval<boolean>(`(async()=>{
    const tick=()=>new Promise(r=>setTimeout(r,80)),root=document.querySelector('#first');
    const clip=document.createElement('div');clip.style.cssText='position:relative;overflow:hidden;width:80px;height:30px;margin-left:200px';
    const mark=document.createElement('button');mark.type='button';mark.dataset.noteId='clipped:1';mark.dataset.noteMark='';mark.dataset.noteWords='Hidden in the scroll view';mark.style.cssText='position:absolute;left:100px;top:0;width:24px;height:24px';clip.append(mark);
    const key=document.createElement('button');key.type='button';key.dataset.noteId='clipped:1';key.dataset.noteWords=mark.dataset.noteWords;key.textContent='Clipped mark words';root.append(clip,key);key.scrollIntoView({block:'center'});await tick();key.focus();await tick();
    const tip=document.querySelector('[data-dh-slot="note-tooltip"]'),r=tip?.getBoundingClientRect(),k=key.getBoundingClientRect(),m=mark.getBoundingClientRect();
    const local=!!r&&m.left>=0&&m.right<=innerWidth&&r.top>=k.bottom+4;
    key.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));clip.remove();key.remove();return local;
  })()`);
  expect(local).toBe(true);
},30000);

test.skipIf(!enabled)("a key anchors its words locally when its mark is outside a horizontal scroll view", async () => {
  const local = await page!.eval<boolean>(`(async()=>{
    const tick=()=>new Promise(r=>setTimeout(r,80)),outside=document.querySelector('#outside');
    outside.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch'})); outside.focus(); await tick();
    const root=document.querySelector('#first'),mark=root.querySelector('.chart-mark-ann'),key=root.querySelector('.chart-note-key button');
    key.scrollIntoView({block:'center'}); await tick(); const left=mark.style.left;mark.style.left='-1000px';key.focus();await tick();
    const tip=document.querySelector('[data-dh-slot="note-tooltip"]'),r=tip?.getBoundingClientRect(),k=key.getBoundingClientRect();
    const local=!!r&&r.top>=k.bottom+4;mark.style.left=left;
    key.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return local;
  })()`);
  expect(local).toBe(true);
},30000);

test.skipIf(!enabled)("Escape keeps a focused citation closed after real keyboard input", async () => {
  await page!.viewport(1378,900,false);
  await page!.eval("document.activeElement?.blur();new Promise(requestAnimationFrame)");
  await page!.mouse("mouseMoved",0,0);
  const r = await page!.eval<any>(`(()=>{const m=document.querySelector('.cite-mark');m.scrollIntoView({block:'center'});const r=m.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  await page!.mouse("mouseMoved",r.x,r.y);
  await page!.eval("document.querySelector('.cite-mark').focus()");
  await page!.eval("new Promise((resolve,reject)=>{const start=Date.now();const poll=()=>document.querySelector('.cite-mark').getAttribute('aria-expanded')==='true'?resolve(true):Date.now()-start>3000?reject(new Error('citation focus did not open')):setTimeout(poll,30);poll()})");
  await page!.send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  await page!.send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  const closed = await page!.eval<boolean>("new Promise(resolve=>setTimeout(()=>resolve(document.querySelector('.cite-mark').getAttribute('aria-expanded')==='false'),350))");
  expect(closed).toBe(true);
},30000);

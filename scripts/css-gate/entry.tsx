// Install this folder as scripts/css-gate in the package. Identical JS is used
// for the before and after stylesheets; no experimental Code slot is installed.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { parse } from '../../src/index';
import { DhDocument } from '../../src/react/strict';
import { taskBlock } from '../../example/host-block';
import { diffDocuments } from '../../src/diff';
import { renderDiff } from '../../src/diff/view-index';

type Fixture = string | { diffMode:'split'|'unified' };
const headingText=(side:string)=>Array.from({length:4},(_,i)=>`${'#'.repeat(i+1)} Heading level ${i+1}: ${side} words\n\nA short paragraph under heading ${i+1}.\n\n`).join('');
(window as any).__fixture=async(fixture:Fixture)=>{
  const host=document.getElementById('root')!;
  let element:React.ReactElement;
  if(typeof fixture==='string')element=<DhDocument doc={parse(fixture,{blocks:[taskBlock]})} blocks={[taskBlock]} motion="off" static=""/>;
  else {
    // Split cells under340px at desktop; unified is also deliberately narrow.
    const width=fixture.diffMode==='split'?620:300;
    const model=diffDocuments(headingText('previous'),headingText('revised'));
    element=<div style={{width,maxWidth:'100%'}}>{renderDiff(model,{mode:fixture.diffMode,collapse:false,motion:'off',partStatic:''})}</div>;
  }
  flushSync(()=>createRoot(host).render(element));
  await document.fonts.ready;await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
  return{nodes:host.querySelectorAll('*').length,height:document.documentElement.scrollHeight};
};

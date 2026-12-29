// Install this folder as scripts/css-gate in the package. Identical JS is used
// for the before and after stylesheets; no experimental Code slot is installed.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { DhDocument } from '../../src/react/strict';
import { taskBlock } from '../../example/host-block';
import { renderDiff } from '../../src/diff/view-index';
import type { Document } from '../../src/types';
import type { DiffModel } from '../../src/diff/model';

type Fixture = { doc:Document } | { diffMode:'split'|'unified'; model:DiffModel };
(window as any).__fixture=async(fixture:Fixture)=>{
  const host=document.getElementById('root')!;
  let element:React.ReactElement;
  if('doc' in fixture)element=<DhDocument doc={fixture.doc} blocks={[taskBlock]} motion="off" static=""/>;
  else {
    // Split cells under340px at desktop; unified is also deliberately narrow.
    const width=fixture.diffMode==='split'?620:300;
    element=<div style={{width,maxWidth:'100%'}}>{renderDiff(fixture.model,{mode:fixture.diffMode,collapse:false,motion:'off',partStatic:''})}</div>;
  }
  flushSync(()=>createRoot(host).render(element));
  await document.fonts.ready;await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
  return{nodes:host.querySelectorAll('*').length,height:document.documentElement.scrollHeight};
};

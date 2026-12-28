import React from "react";
import {renderToString} from "react-dom/server";
import {buildCss} from "../../scripts/build-css";
import {SelectorRow} from "../../src/parts/kit/selector";
import {TapField} from "../../src/parts/kit/tap";
import {Controls} from "../../src/ui/parts";
import {UI} from "../../src/ui/ui";
import {PlayerFixture} from "./slim-tap-players";


/** Exported for the same native edge-tap checks in WebKit iPhone emulation. */
export function tapFixture(){
 const body=renderToString(<main className="dh-doc" style={{width:"calc(100vw - 24px)",maxWidth:700,margin:12,background:"var(--bg)",color:"var(--ink)"}}>
  <svg width="100%" height="18"><rect data-data-mark="" x="0" y="0" width="100%" height="18"/></svg>
  <SelectorRow className="cmp-tabs" aria-label="Long choices">{Array.from({length:10},(_,i)=><button className="dh-control" key={i} type="button" data-case={`choice-${i}`} style={{width:92}}>Choice {i+1}</button>)}</SelectorRow>
  <SelectorRow className="trace-seg dh-pill" aria-label="View"><button className="dh-control" type="button" aria-pressed="false" data-case="view-a">Waterfall</button><button className="dh-control" type="button" aria-pressed="false" data-case="view-b">Flame</button></SelectorRow>
  <SelectorRow className="seg dh-pill" aria-label="Before/after"><button className="dh-control" type="button" aria-pressed="false" data-case="seg-before">Before</button><button className="dh-control" type="button" aria-pressed="false" data-case="seg-after">After</button></SelectorRow>
  <SelectorRow className="seg diff-seg dh-pill" aria-label="Diff view"><button className="dh-control" type="button" aria-pressed="false" data-case="diff-one">Unified</button><button className="dh-control" type="button" aria-pressed="false" data-case="diff-two">Split</button></SelectorRow>
  <SelectorRow className="gr-seg dh-pill" aria-label="Focus"><button className="dh-control" type="button" aria-pressed="false" data-case="graph-one">One step</button><button className="dh-control" type="button" aria-pressed="false" data-case="graph-two">Two steps</button></SelectorRow>
  <SelectorRow className="cmp-switch dh-pill" aria-label="Comparison"><button className="dh-control" type="button" aria-pressed="false" data-case="all">All</button><button className="dh-control" type="button" aria-pressed="false" data-case="one">One</button></SelectorRow>
  <SelectorRow className="dx-switch dh-pill" aria-label="Raw/Rich"><button type="button" aria-pressed="false" className="dx-sw dh-control" data-case="raw">Raw</button><button type="button" aria-pressed="false" className="dx-sw dh-control" data-case="rich">Rich</button></SelectorRow>
  <SelectorRow className="tab-bar" aria-label="Tabs"><button className="dh-control" type="button" data-case="tab-a">First tab</button><button className="dh-control" type="button" data-case="tab-b">Second tab</button></SelectorRow>
  <SelectorRow className="dx-column-options" aria-label="Columns"><label className="dh-control" data-case="column"><input type="checkbox"/>Name</label><label className="dh-control" data-case="column-next"><input type="checkbox"/>Count</label></SelectorRow>
  <Controls ui={UI.en} i={1} n={4} playing dwell={5000} onGo={()=>{}} onPlay={()=>{}} onSpeed={()=>{}}/>
  <div className="dx">
   <div className="dx-q"><TapField><input data-case="search" className="dx-input dh-control" aria-label="Search"/></TapField><button data-case="clear" className="dx-btn">Clear</button></div>
   <details className="dx-columns" open><summary data-case="summary">Columns</summary><SelectorRow className="dx-column-options"><label className="dh-control" data-case="nested-column"><input type="checkbox"/>Tea</label></SelectorRow></details>
   <div className="dx-filter"><label>Count</label><TapField fit><select className="dh-control" data-case="compare" aria-label="Compare"><option>=</option><option>&lt;</option></select></TapField><TapField><input data-case="filter" className="dx-input dh-control" aria-label="Filter Count"/></TapField></div>
   <form className="dx-sql-form"><TapField><input data-case="sql" className="dx-input dh-control" aria-label="SQL"/></TapField><button data-case="run" className="dx-btn">Run</button></form>
   <div className="dx-table-wrap"><table className="dx-table"><thead><tr><th><button className="dx-sort" data-case="sort">Name</button></th></tr></thead><tbody><tr><td data-data-mark="">Tea</td></tr></tbody></table><button data-case="more" className="dx-more">Show more rows</button></div>
  </div>
  <div className="lg"><div className="lg-bar"><TapField><input className="lg-input dh-control" aria-label="Log search" data-case="log"/></TapField><span className="dh-menu-host"><button className="dh-menu-btn" data-case="options">Options</button></span></div></div>
  <div className="gr"><div className="gr-find"><TapField><input className="gr-find-input dh-control" aria-label="Graph search" data-case="graph"/></TapField></div></div>
  <svg width="100%" height="18"><rect data-data-mark="" x="0" y="0" width="100%" height="18"/></svg>
 </main>);
 const js=`document.addEventListener('click',e=>{const b=e.target.closest('button,[data-case]');if(b)document.documentElement.dataset.lastTap=b.dataset.case||b.textContent.trim();if(e.target.closest('form'))e.preventDefault();});document.documentElement.dataset.ready='yes';`;
 return {body,players:renderToString(<PlayerFixture/>),css:buildCss(),js};
}
export const tapBoxesJS=`(()=>{const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};const all=[...document.querySelectorAll('[data-dh-selector] button,[data-dh-selector] label,.ctl > button,[data-case]:is(input,select),.dx-btn,.dx-more,.dx-sort,summary,.dh-menu-btn')];return all.map(e=>{const r=rect(e),field=e.closest('.dh-tap-field'),ps=getComputedStyle(e,'::after');const h=field?field.getBoundingClientRect().height:ps.content!=='none'&&ps.content!=='normal'?Math.max(r.h,parseFloat(ps.height)||0):r.h;const top=field?field.getBoundingClientRect().top:r.y+(r.h-h)/2;return {pill:!!e.closest(".dh-pill"),name:e.dataset.case||e.textContent.trim(),drawn:field&&getComputedStyle(field,'::before').content!=='none'?parseFloat(getComputedStyle(field,'::before').height):r.h,x:r.x,right:r.right,top,bottom:top+h,height:h};});})()`;

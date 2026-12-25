import React, { useRef, useState } from "react";
import { useLinkedNotes } from "../../src/parts/kit/linked-notes";
import { Marks } from "../../src/engine/charts/marks";
import { AnnList } from "../../src/engine/charts/ann-ui";
import { ChipKey } from "../../src/engine/render/svg";
import { LabelMarks } from "../../src/engine/render/note-marks";
import type { Document } from "../../src/types";
import { DhDocument } from "../../src/react/index";

function Notes({ name }: { name: string }) {
  const host = useRef<HTMLDivElement>(null), [step, setStep] = useState(0);
  const tip = useLinkedNotes(host, step);
  const words = name === "first" ? "The rollout began here" : "Another chart's own note";
  const entries = [{n:1,s:"next request"}];
  const prims: any[] = [{k:"rect",key:"chip",cls:"stg-keymark",rect:{x:91,y:41,w:18,h:18}}, {k:"text",key:"number",x:100,y:54,lines:["1"]}];
  const pop = { bind:()=>({}) } as any;
  return <section ref={host} {...tip.bind} id={name} className="chart" style={{marginBottom:20}}>
    <div style={{position:"relative",height:90}}><Marks marks={[{key:"ann:0",kind:"ann",note:1,title:"Release",text:words,rect:{x:30,y:20,w:24,h:24}}, {key:"cat:Wed",kind:"bar",title:"Wednesday",rect:{x:0,y:0,w:200,h:80}}]} pop={pop} /></div>
    <AnnList anns={[{kind:"note",label:"Release",text:words}]} />
    <div className="eng"><div className="stg-plan" style={{height:100,position:"relative"}}><svg width="200" height="100"><circle cx="100" cy="50" r="9"/><text x="100" y="54" textAnchor="middle">1</text></svg><LabelMarks prims={prims} entries={entries} cam={{x:0,y:0,w:200,h:100}} /></div><ChipKey plan={{key:()=>entries} as any} k={1} n={1} /></div>
    <button className="change-step" type="button" onClick={()=>setStep(s=>s+1)}>Next step</button>
    {tip.node}
  </section>;
}
export const MARKS_REFERENCES = "A source [@one].\n\n```references\n- id: one\n  author: Doe, Jane\n  title: A source about markers\n  year: 2026\n```\n";
export const MARKS_CAMERA = '```animation\nbox a "alpha"\nbox b "beta"\nbox c "gamma"\na -> b\nb -> c\n@step First\nhighlight a\n@step Second\nhighlight c\n```\n';
export function MarksFixture({ doc, camera }: { doc: Document; camera: Document }) {
  return <main className="dh-doc" style={{width:"min(640px, 100% - 32px)",margin:"16px auto"}}><button id="outside" type="button">Outside</button><Notes name="first"/><Notes name="second"/><DhDocument doc={doc} /><div className="camera-case"><DhDocument doc={camera} engine="new" /></div></main>;
}

import React from "react";
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AnnList } from "../../src/engine/charts/ann-ui";
import { ChipKey } from "../../src/engine/render/svg";
import { Marks } from "../../src/engine/charts/marks";
import type { Plan } from "../../src/engine/types";
import { labelMarks } from "../../src/engine/render/note-marks";
import { Controls } from "../../src/ui/parts";
import { UI } from "../../src/ui/ui";
import { chartFrom } from "../../src/engine/charts/legacy";
import { buildChart } from "../../src/engine/charts/build";
import { measure } from "../../src/core/stage-core";

// The number alone did not tell a reader what it meant, and its key could not be
// reached or linked back to the drawing. These are the server-visible affordances;
// the browser regression also checks hover, focus, tap, dismissal and fixed layout.
test("a diagram label key names its purpose and its numbered rows are reachable", () => {
  const plan = { key: () => [{n: 1, s: "next request"}] } as unknown as Plan;
  const h = renderToStaticMarkup(<ChipKey plan={plan} k={1} n={2} />);
  expect(h).toContain("Labels:");
  expect(h).toContain('data-note-id="label:1"');
  expect(h).toMatch(/<button[^>]*aria-label="Label 1: next request"/);
  expect(h).toContain('class="eng-chipkey-n"');
});

test("chart notes have a visible Notes key and the same annotation identity as the drawing", () => {
  const h = renderToStaticMarkup(<AnnList anns={[
    {kind:"point",label:"Peak",when:"Tue"},
    {kind:"note",label:"Release",when:"Wed",text:"The rollout began here"},
    {kind:"note",label:"Follow-up",when:"Thu",text:"Support cleared the queue"},
  ]} />);
  expect(h).toContain("Notes:");
  expect(h).toMatch(/<button[^>]*data-note-id="ann:1"/);
  expect(h).toContain('aria-label="Note 1: Release. Wed. The rollout began here"');
  expect(h).toMatch(/class="ca-num"[^>]*>1</);
  expect(h).toMatch(/class="ca-num"[^>]*>2</);
});

test("chart note targets expose their words and link to the key without opening a second card", () => {
  const pop = {bind:()=>({"data-pop-id":"old-card"}),openId:null} as any;
  const h = renderToStaticMarkup(<Marks pop={pop} marks={[
    {key:"ann:1",kind:"ann",note:1,title:"Release",text:"The rollout began here",rect:{x:10,y:10,w:24,h:24}},
  ]} />);
  expect(h).toContain('data-note-id="ann:1"');
  expect(h).toContain('aria-label="Release. The rollout began here"');
  expect(h).not.toContain("old-card");
});

test("label targets follow the camera, keep the painted number and omit offscreen numbers", () => {
  const frame: any[] = [
    {k:"rect",key:"first",cls:"stg-keymark",rect:{x:31,y:41,w:18,h:18}},
    {k:"text",key:"number",x:40,y:54,lines:["2"]},
    {k:"rect",key:"offscreen",cls:"stg-keymark",rect:{x:231,y:41,w:18,h:18}},
    {k:"text",key:"offscreen-number",x:240,y:54,lines:["1"]},
  ];
  const result = labelMarks(frame,[{n:1,s:"old request"},{n:2,s:"next request"}],{x:20,y:30,w:100,h:100});
  expect(result).toEqual([{n:2,s:"next request",x:20,y:20,w:18,h:18}]);
  expect(labelMarks(frame,[],{x:20,y:30,w:100,h:100})).toEqual([]);
});

test("a step counter names its number and current caption", () => {
  const h = renderToStaticMarkup(<Controls ui={UI.en} i={1} n={3} onGo={()=>{}} stepNames={["Start", "The request returns", "Finish"]} />);
  expect(h).toContain('data-note-id="step:current"');
  expect(h).toContain('aria-label="Step 2 / 3: The request returns"');
  expect(h).toContain('class="ctl-count dh-control"');
});

test("the chart core carries the note number independently of author words", () => {
  for (const kind of ["bar", "pie"]) {
    const lg = chartFrom(Bun.YAML.parse(`kind: ${kind}\nx: [Mon, Tue]\nseries:\n  - name: Sales\n    data: [10, 20]\nannotations:\n  - {on: Tue, label: Release, text: Rollout began}\n`))!;
    const built = buildChart(lg.spec, lg.values, {x:0,y:0,w:640,h:340}, {phone:false,look:"stage",measure} as any);
    expect(built.marks.filter(m=>m.kind==="ann").map(m=>({key:m.key,note:m.note}))).toEqual([{key:"ann:0",note:1}]);
  }
});

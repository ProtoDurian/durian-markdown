// Release review: short names must reserve their count width; names, counts, notes and the minimum bar share one finite budget.
import { expect, test } from "bun:test";
import { funnel } from "../../../src/engine/charts/kinds/funnel";
import { funnelMeasure, funnelTextMetrics } from "../../../src/engine/render/font";
import { measure } from "../../../src/core/stage-core";
import { buildChart } from "../../../src/engine/charts/build";
import { kindHeight, specOfView } from "../../../src/engine/charts/kinds";
import { lineHits, polysOf, primBox } from "../../../src/engine/charts/xy/shared";
import { fontStyle } from "../../../src/engine/render/svg";
import type { Prim } from "../../../src/engine/types";
type Text = Extract<Prim, { k: "text" }>;
const ns = (d: string) => (d.match(/-?\d+\.?\d*/g) ?? []).map(Number);
const textBox = (t: Text) => {
  // p21g TYPE: the data face on the data scale (names 14, counts 16, shares 13 px): the box is the face's own width
  const pitch = funnelTextMetrics(t.cls)!.pitch;
  const width = Math.max(...t.lines.map(l=>funnelMeasure(l,t.cls!)));
  const x=t.anchor==="end"?t.x-width:t.anchor==="middle"?t.x-width/2:t.x;
  return {x,y:t.y-18,w:width,h:pitch+(t.lines.length-1)*pitch};
};
const overlaps = (a: {x:number;y:number;w:number;h:number}, b: {x:number;y:number;w:number;h:number}) => Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>0.5 && Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>0.5;
const cases: [string,number][][] = [
  [["A",48200],["B",19600]],
  [["Visitors to the website",4820000000],["Registered users",1960000000]],
  [["A",111111111111111],["B",1111111111111]],
];
for(const style of ["bars","funnel"] as const)for(const width of [268,296,360,390,640,1378])for(const noted of [false,true])for(const [c,rows] of cases.entries()) {
  test(`${style}, ${width}, notes ${noted}, counts ${c}: whole names/counts stay beside shapes and every leader goes forward`,()=>{
    const view={kind:"funnel",title:"T",fmt:{format:"number"},tone:"c1",style,noted,stages:rows.map(([name,value],i)=>({name,value,ofFirst:value/rows[0][1],ofPrev:i?value/rows[i-1][1]:null}))} as any;
    const h=funnel.height(view,width), b=funnel.build(view,{x:0,y:0,w:width,h},{measure} as any);
    const words=b.prims.filter((p):p is Text=>p.k==="text"), bars=b.prims.filter((p):p is Extract<Prim,{k:"path"}>=>p.k==="path"&&/^stage:\d+$/.test(p.key)).map(p=>{const n=ns(p.d);return {key:p.key,x:n[0],y:n[1],w:n[2]-n[0],h:n[4]-n[1]};});
    for(const t of words){const r=textBox(t);expect(r.x).toBeGreaterThanOrEqual(-0.5);expect(r.x+r.w).toBeLessThanOrEqual(width+0.5);expect(r.y+r.h).toBeLessThanOrEqual(h+1);for(const bar of bars)expect(overlaps(r,bar),`${t.key} crosses ${bar.key}`).toBe(false);}
    for(let i=0;i<bars.length;i++) {
      const value=words.find(t=>t.key===`stage:${i}:val`)!;
      expect(value.lines.join("")).toBe(rows[i][1].toLocaleString("en-US"));
      const name=words.find(t=>t.key===`stage:${i}:name`)!;
      // p21g TYPE: a name is ONE line: whole, or cut with an ellipsis (the card's title and the table keep the whole name)
      expect(name.lines.length).toBe(1);
      expect(name.lines[0] === rows[i][0] || (name.lines[0].endsWith("…") && rows[i][0].startsWith(name.lines[0].slice(0,-1))),`${name.lines[0]} is the name or its cut`).toBe(true);
      expect(b.marks.find(m=>m.key===`stage:${i}`)!.title).toBe(rows[i][0]);
      expect(bars[i].w).toBeGreaterThanOrEqual(12);
      if(i)expect(bars[i].y).toBeGreaterThan(bars[i-1].y+bars[i-1].h);
      {const lead=b.prims.find(p=>p.key===`stage:${i}:lead`) as Extract<Prim,{k:"path"}>, n=ns(lead.d);expect(n[0]).toBeGreaterThanOrEqual(bars[i].x+bars[i].w);expect(n[2]===n[0]||n[2]-n[0]>=12,"a leader is 12 px or longer, or not drawn (no length)").toBe(true);}
    }
  });
}

// p21g TYPE: the data scale (names 14 px 500, counts 16 px 600, shares 13 px 500; one face, no 700), the same on a phone
for(const phone of [false,true])test(`engine text keeps the page's funnel sizes and semibold counts, phone ${phone}`,()=>{
  expect(fontStyle("title",phone,"kd-st-val")).toMatchObject({fontSize:"var(--fs-d4, 16px)",fontWeight:600});
  expect(fontStyle("title",phone,"kd-st-name")).toMatchObject({fontSize:"var(--fs-d3, 14px)",fontWeight:500});
  expect(fontStyle("title",phone,"kd-st-name kd-st-band-name")).toMatchObject({fontSize:"var(--fs-d3, 14px)",fontWeight:600});
  expect(fontStyle("title",phone,"kd-st-share")).toMatchObject({fontSize:"var(--fs-d2, 13px)",fontWeight:500});
  expect(fontStyle("title",phone,"kd-st-val").fontFamily).toContain("--font-data");
});

const segmentDistance=(x:number,y:number,a:[number,number],b:[number,number])=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);};
const bounds=(ps:[number,number][])=>{const xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]);return{x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};};
for(const style of ["bars","funnel"] as const)for(const width of [268,296,390,1378])for(const on of [0,1])for(const c of [0,1]) {
  test(`${style}, ${width}, count set ${c}, note ${on}: pins and labels keep clear of leaders, links and badge edges`,()=>{
    const rows=cases[c],view={kind:"funnel",title:"T",fmt:{format:"number"},tone:"c1",style,stages:rows.map(([name,value],i)=>({name,value,ofFirst:value/rows[0][1],ofPrev:i?value/rows[i-1][1]:null}))} as any;
    const d=specOfView(view),spec={...d.spec,opts:{...d.spec.opts,"legend.off":"1",ann:JSON.stringify([{kind:"note",on:rows[on][0],label:"Note",text:"The stage's explanation."}])}},h=kindHeight(spec,width);
    const b=buildChart(spec,d.values,{x:0,y:0,w:width,h},{phone:width<480,look:"stage",measure});
    const notes=b.prims.filter(p=>p.key.startsWith("ann:")&&(p.k==="dot"||p.k==="chip"||p.k==="text"));
    expect(notes.length).toBeGreaterThan(0);
    for(const note of notes) {
      const box=primBox(note,{measure});if(!box)continue;
      for(const decor of b.prims) {
        if(decor.k==="dot"&&decor.key.endsWith(":badge")) {
          if(note.k==="dot")expect(Math.hypot(note.x-decor.x,note.y-decor.y)).toBeGreaterThanOrEqual(note.r+decor.r+1);
          else {const x=Math.max(box.x,Math.min(decor.x,box.x+box.w)),y=Math.max(box.y,Math.min(decor.y,box.y+box.h));expect(Math.hypot(x-decor.x,y-decor.y)).toBeGreaterThanOrEqual(decor.r+1);}
        }
        if(decor.k!=="path"||!/:lead$|:link$/.test(decor.key))continue;
        for(const points of polysOf(decor.d)) {
          if(note.k==="dot") {for(let i=1;i<points.length;i++)expect(segmentDistance(note.x,note.y,points[i-1],points[i])).toBeGreaterThanOrEqual(note.r+1);}
          else expect(lineHits({pts:points,box:bounds(points),fill:false},box,1)).toBe(false);
        }
      }
    }
  });
}

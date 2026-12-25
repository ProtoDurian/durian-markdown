// Self-contained DOM measurement: serialized into CDP/Playwright pages. No layout helper or planned dimensions are used.
export function inspectFunnel(e: Element, style?: string) {
  const svg = e.querySelector("svg")!, eps = 0.5;
  style ??= [...e.querySelectorAll('[data-dh-slot="funnel-style"] button')].find(b=>b.getAttribute("aria-pressed")==="true")?.textContent?.toLowerCase();
  const rect = (q: Element) => { const r=q.getBoundingClientRect();return{x:r.left,y:r.top,w:r.width,h:r.height,right:r.right,bottom:r.bottom}; };
  const visible = (q: Element) => +getComputedStyle(q).opacity > 0.05;
  const box=rect(svg), texts=[...svg.querySelectorAll('text[data-key^="stage:"]')].filter(visible);
  const text=texts.map(t=>({key:t.getAttribute("data-key")!,text:t.textContent,font:parseFloat(getComputedStyle(t).fontSize),x:+t.getAttribute("x")!,anchor:t.getAttribute("text-anchor"),box:rect(t)}));
  const shapes=[...svg.querySelectorAll<SVGPathElement>('path[data-key]')].filter(p=>visible(p)&&/^stage:\d+(:lost)?$/.test(p.getAttribute("data-key")!));
  const bars=shapes.filter(p=>/^stage:\d+$/.test(p.getAttribute("data-key")!)).map(p=>({key:p.getAttribute("data-key")!,box:rect(p)}));
  const circles=[...svg.querySelectorAll<SVGCircleElement>('circle[data-key$=":badge"]')].filter(visible).map(p=>{const b=rect(p);return{key:p.getAttribute("data-key")!,x:b.x+b.w/2,y:b.y+b.h/2,r:b.w/2};});
  const noteElements=[...svg.querySelectorAll<SVGGraphicsElement>('[data-key^="ann:"]')].filter(p=>visible(p)&&(p.tagName.toLowerCase()==="circle"||p.tagName.toLowerCase()==="text"||p.tagName.toLowerCase()==="g"));
  const notes=noteElements.map(p=>({key:p.getAttribute("data-key")!,circle:p.tagName.toLowerCase()==="circle",box:rect(p)}));
  const hit=(a:ReturnType<typeof rect>,b:ReturnType<typeof rect>)=>Math.min(a.right,b.right)-Math.max(a.x,b.x)>eps&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>eps;
  const distanceToBox=(x:number,y:number,b:ReturnType<typeof rect>)=>Math.hypot(x-Math.max(b.x,Math.min(x,b.right)),y-Math.max(b.y,Math.min(y,b.bottom)));
  const collisions:string[][]=[],decorContacts:string[][]=[],lineContacts:string[][]=[];
  for(let i=0;i<text.length;i++) {
    for(let j=i+1;j<text.length;j++)if(hit(text[i].box,text[j].box))collisions.push([text[i].key,text[j].key]);
    for(const p of shapes)if(hit(text[i].box,rect(p)))collisions.push([text[i].key,p.getAttribute("data-key")!]);
    for(const n of notes)if(hit(text[i].box,n.box))collisions.push([text[i].key,n.key]);
    const lines=[...texts[i].querySelectorAll("tspan")];for(let j=1;j<lines.length;j++)if(hit(rect(lines[j-1]),rect(lines[j])))lineContacts.push([text[i].key,"its wrapped lines"]);
    for(const c of circles) {
      if(text[i].key===c.key.replace(":badge",":share")) {
        const b=text[i].box;if([[b.x,b.y],[b.right,b.y],[b.x,b.bottom],[b.right,b.bottom]].some(([x,y])=>Math.hypot(x-c.x,y-c.y)>c.r-1))decorContacts.push([text[i].key,"outside its badge"]);
      }else if(distanceToBox(c.x,c.y,text[i].box)<c.r+1)decorContacts.push([text[i].key,c.key]);
    }
  }
  const paths=[...svg.querySelectorAll<SVGPathElement>(".kd-st-lead,.kd-st-link")].filter(visible);
  for(const p of paths) {
    const matrix=p.getScreenCTM();if(!matrix)continue;
    const length=p.getTotalLength(),samples:{x:number;y:number}[]=[];
    for(let i=0;i<=Math.max(1,Math.ceil(length/2));i++){const pt=p.getPointAtLength(length*i/Math.max(1,Math.ceil(length/2)));samples.push({x:matrix.a*pt.x+matrix.c*pt.y+matrix.e,y:matrix.b*pt.x+matrix.d*pt.y+matrix.f});}
    const touches=(b:ReturnType<typeof rect>)=>samples.some(pt=>pt.x>b.x-eps&&pt.x<b.right+eps&&pt.y>b.y-eps&&pt.y<b.bottom+eps);
    for(const t of text)if(touches(t.box))decorContacts.push([t.key,p.getAttribute("data-key")!]);
    for(const n of notes) {
      const b=n.box,cx=b.x+b.w/2,cy=b.y+b.h/2;
      if(n.circle?samples.some(pt=>Math.hypot(pt.x-cx,pt.y-cy)<b.w/2+1):touches(b))decorContacts.push([n.key,p.getAttribute("data-key")!]);
    }
  }
  for(const n of notes)for(const c of circles) {
    const b=n.box;
    if(n.circle?Math.hypot(b.x+b.w/2-c.x,b.y+b.h/2-c.y)<b.w/2+c.r+1:distanceToBox(c.x,c.y,b)<c.r+1)decorContacts.push([n.key,c.key]);
  }
  const overflow=text.filter(t=>t.box.x<box.x-1||t.box.right>box.right+1||t.box.y<box.y-1||t.box.bottom>box.bottom+1).map(t=>t.key);
  const vals=text.filter(t=>/:val$/.test(t.key)),shares=text.filter(t=>/:share$/.test(t.key)),names=text.filter(t=>/:name$/.test(t.key));
  // Equal SVG text origins define alignment; font bearings can move the glyph bounds by a pixel between a bold A and a digit.
  // p21e (Kirin: no circles in Funnel): both looks share the Bars columns: names right-aligned left of the bars, count over percent in one right column
  const align=vals.every((v,i)=>v.x===vals[0].x&&shares[i].x===v.x&&shares[i].box.y>=v.box.bottom-1)&&names.every(t=>t.anchor==="end"&&t.box.right<bars[0].box.x);
  const raw=getComputedStyle(e).getPropertyValue("--fs-s").trim(),small=parseFloat(raw)*(raw.endsWith("rem")?parseFloat(getComputedStyle(document.documentElement).fontSize):1);
  return{title:e.querySelector(".ck-title")?.textContent,box,text,bars,notes,collisions,decorContacts,lineContacts,overflow,align,barOrigin:bars.every(b=>Math.abs(b.box.x-bars[0].box.x)<1),axis:bars.every(b=>Math.abs(b.box.x+b.box.w/2-(bars[0].box.x+bars[0].box.w/2))<1),drops:text.filter(t=>/:drop$/.test(t.key)).length,leaders:svg.querySelectorAll(".kd-st-lead").length,small,minNumbers:Math.min(...vals.map(t=>t.font),...shares.map(t=>t.font)),badges:circles.length,links:svg.querySelectorAll(".kd-st-link").length,pageOverflow:document.documentElement.scrollWidth>innerWidth+1};
}

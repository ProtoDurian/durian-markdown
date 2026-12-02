// Record every frame, including the frame before Next, to catch a name jumping at a step boundary or moving late.
// bun scripts/names3d-motion-check.ts [example dist] [w=390] [only=67,73] [steps=12,8] [strict]
import { readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch } from "./cdp";

const args = process.argv.slice(2);
const opt: Record<string, string> = Object.fromEntries(args.filter((x) => x.includes("=")).map((x) => x.split("=")));
const dir = resolve(args.find((x) => !x.includes("=") && x !== "strict") ?? join(import.meta.dir, "../example/dist"));
const ids = (opt.only ?? "67,73").split(","), steps = (opt.steps ?? "12,8").split(",").map(Number);
const pages = readdirSync(dir).filter((f) => ids.some((id) => f.startsWith(`format-${id}-`)) && f.endsWith(".html"));
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
  const f = resolve(dir, new URL(req.url).pathname.slice(1));
  return f.startsWith(dir + "/") && Bun.file(f).size ? new Response(Bun.file(f)) : new Response(null, { status: 404 });
} });
const p = await launch();
let failed = 0;
try {
  await p.viewport(Number(opt.w ?? 390), 900, Number(opt.w ?? 390) < 500);
  for (const page of pages) {
    await p.goto(`http://127.0.0.1:${server.port}/${page}`);
    await p.eval("document.fonts.ready");
    const s = "document.querySelector('.eng-stage')";
    await p.eval(`${s}.scrollIntoView({block:'center'})`);
    for (let q = 0; q < 100; q++) { if (await p.eval<boolean>(`!!${s}.querySelector('.scn3-canvas')`)) break; await p.sleep(100); }
    if (!await p.eval<boolean>(`!!${s}.querySelector('.scn3-canvas')`)) throw new Error("No 3D stage: " + page);
    const target = steps[ids.findIndex((id) => page.startsWith(`format-${id}-`))] ?? Number(await p.eval(`${s}.dataset.steps`));
    await p.sleep(3000);
    for (let k = 2; k <= target; k++) {
      // A layer's offstage arrow is a CSS pseudo-element: measure the text range so its extra width is not
      // mistaken for the name jumping. Keep the outer box too for diagnosing any discrepancy.
      const frames = await p.eval<any[]>(`new Promise(resolve => {
        const s=${s}, h=s.querySelector('.scn3'), frames=[], start=performance.now();
        const snap=()=>{const r=h.getBoundingClientRect();return{t:performance.now()-start,cam:h.dataset.cam,h:r.height,w:r.width,top:r.top,
          labels:[...h.querySelectorAll('.scn3-labels > *')].map((e,i)=>{const box=e.getBoundingClientRect(),layer=e.classList.contains('scn3-layer');let b=box;
            if(layer){const range=document.createRange();range.selectNodeContents(e);b=range.getBoundingClientRect()}
            return{id:i,text:e.textContent,layer,x:b.left-r.left,y:b.top-r.top,bx:box.left-r.left,bw:box.width,ax:+e.dataset.ax,ay:+e.dataset.ay,o:+getComputedStyle(e).opacity}})}};
        frames.push(snap()); s.querySelector('.btn-go').click();
        const tick=()=>{frames.push(snap());if(performance.now()-start<4200)requestAnimationFrame(tick);else resolve(frames)};requestAnimationFrame(tick);
      })`);
      const jumps: any[] = [], late: any[] = [];
      if (opt.out) { mkdirSync(opt.out, { recursive: true }); writeFileSync(join(opt.out, `${page}-s${k}.json`), JSON.stringify(frames)); }
      for (let i = 1; i < frames.length; i++) for (const b of frames[i].labels) {
        const a = frames[i - 1].labels.find((x: any) => x.id === b.id && x.text === b.text);
        if (!a || a.o < 0.6 || b.o < 0.6) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y), dt = frames[i].t - frames[i - 1].t;
        if (b.layer && d > 16 && d / Math.max(16, dt) > 0.45) jumps.push({ text: b.text, t: Math.round(frames[i].t), d: +d.toFixed(1), dt: Math.round(dt), h: frames[i].h, top: frames[i].top });
      }
      // At 1x the quiet-after timer fires about 1960 ms after Next. Begin just before it, allowing the
      // ordinary camera/offset easing to finish while still detecting any second placement when names return.
      const tail = frames.filter((f) => f.t >= 1800), first = tail[0];
      for (const a of first?.labels ?? []) {
        if (a.o < 0.6) continue;
        const samples = tail.map((f) => f.labels.find((b: any) => a.id === b.id && a.text === b.text));
        // A name riding a moving anchor is expected to move. A fully visible name whose anchor has already
        // stopped must keep its place, including when the quiet-after timer reveals the other names.
        if (samples.some((b) => !b || b.o <= 0.6 || Math.hypot(b.ax - a.ax, b.ay - a.ay) > 0.5)) continue;
        const ds = samples.map((b) => Math.hypot(b.x - a.x, b.y - a.y));
        const d = Math.max(0, ...ds);
        if (d > 1) late.push({ text: a.text, d: +d.toFixed(1) });
      }
      failed += jumps.length + late.length;
      console.log(JSON.stringify({ page, step: k, frames: frames.length, jumps, late }));
    }
  }
} finally { await p.close(); server.stop(true); }
if (!pages.length) throw new Error("No pages measured");
console.log(`names3d-motion: ${failed} failures`);
process.exit(args.includes("strict") && failed ? 1 : 0);

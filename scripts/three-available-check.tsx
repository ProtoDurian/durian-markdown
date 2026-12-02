// A page of thirty flat scenes must make no WebGL contexts until a reader opens 3D.
// Run through the browser slot, like the other browser checks.
import React from "react";
import { renderToString } from "react-dom/server";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "../src/index";
import { DhDocument } from "../src/react";
import { documentJson } from "../src/react/hydrate";
import { buildCss } from "./build-css";
import { launch } from "./cdp";

const dir = mkdtempSync(resolve(import.meta.dir, "../.three-check-"));
const doc = parse("---\nformat: 12\n---\n" + Array.from({ length: 30 }, (_, i) => `\n## Scene ${i}\n\n\`\`\`animation\nlayout: graph\nplain a: cache\nplain b: shard\na -> b\n@step Read: The cache asks the shard.\na -> b: read\n\`\`\`\n`).join(""));
const html = renderToString(<DhDocument doc={doc} animation3d="available" />);
writeFileSync(join(dir, "client.tsx"), `import { hydrateDocument, readDocument } from '../src/react/hydrate';
const root = hydrateDocument(document.querySelector('#root')!, readDocument('doc')!, {animation3d:'available'});
(window as any).unmount = () => root.unmount();`);
const built = await Bun.build({ entrypoints: [join(dir, "client.tsx")], outdir: dir, splitting: true, target: "browser", format: "esm", define: { "process.env.NODE_ENV": '"production"' } });
if (!built.success) throw new Error(String(built.logs));
const css = buildCss();
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
  const url = new URL(req.url);
  if (url.pathname === "/") return new Response(`<!doctype html><meta name="viewport" content="width=device-width"><style>${css}</style><div id="root">${html}</div><script type="application/json" id="doc">${documentJson(doc)}</script><script type="module" src="/client.js"></script>`, { headers: { "Content-Type": "text/html" } });
  const f = resolve(dir, url.pathname.slice(1));
  return f.startsWith(dir + "/") && Bun.file(f).size ? new Response(Bun.file(f)) : new Response(null, { status: 404 });
} });
const page = await launch();
const check = (ok: boolean, text: string) => { if (!ok) throw new Error(text); console.log("ok " + text); };
const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await page.eval<boolean>(expr)) return; await page.sleep(100); } throw new Error("Timed out: " + expr + " " + await page.eval("document.body.innerText.slice(0,1000)")); };
try {
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.glContexts = new Set(); window.glMade=0; window.glPeak=0;
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind,...args) {
      const g=get.call(this,kind,...args); if(g && /^webgl/.test(kind) && !this.glSeen) {
        this.glSeen=true; window.glMade++; window.glContexts.add(this); window.glPeak=Math.max(window.glPeak,window.glContexts.size);
        this.addEventListener('webglcontextlost',()=>window.glContexts.delete(this));
        this.addEventListener('webglcontextrestored',()=>{window.glContexts.add(this);window.glPeak=Math.max(window.glPeak,window.glContexts.size)});
      } return g;
    };` });
  await page.viewport(1280, 900);
  await page.goto(`http://127.0.0.1:${server.port}`);
  await until("!!document.querySelector('.scn-mode')");
  await page.sleep(500);
  check(await page.eval<boolean>("window.glMade===0 && !document.querySelector('.scn3')"), "no context or 3D stage before a click");
  for (let i = 0; i < 30; i++) {
    const s = `document.querySelectorAll('.eng-stage')[${i}]`;
    await page.eval(`${s}.scrollIntoView({block:'center'})`);
    await until(`!!${s}.querySelector('.scn-mode')`);
    await page.eval(`${s}.querySelector('.scn-mode').click()`);
    await until(`${s}.querySelector('.scn3')?.dataset.gl==='live'`);
    if (i === 0) {
      await page.eval(`${s}.querySelector('.scn-mode').click()`);
      await until("window.glContexts.size===0");
      check(await page.eval<boolean>(`!${s}.querySelector('.scn3')`), "switching to 2D disposes the stage and context");
      await page.eval(`${s}.querySelector('.scn-mode').click()`);
      await until(`${s}.querySelector('.scn3')?.dataset.gl==='live'`);
    }
  }
  const stats = await page.eval<{ made: number; peak: number; live: number }>("({made:window.glMade, peak:window.glPeak, live:window.glContexts.size})");
  check(stats.peak < 8, "thirty opened scenes stay within context limit: " + JSON.stringify(stats));
  await page.eval("window.unmount()");
  await until("window.glContexts.size===0");
  check(true, "leaving the document releases every context");
} finally { await page.close(); server.stop(true); rmSync(dir, { recursive: true, force: true }); }

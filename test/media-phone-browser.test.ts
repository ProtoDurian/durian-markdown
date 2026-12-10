// Real browser checks for the phone review: use the same strict CSP as the example site.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import { buildCss } from "../scripts/build-css";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data:; connect-src 'self' blob:; worker-src 'self'; object-src 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types 'none'";
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
let downloads = 0;
let hlsChunk = "";
const requests: string[] = [];
const pdfRequests = new Map<string, number>();
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-media-phone-"));
  const make = Bun.spawnSync(["bun", "build", join(import.meta.dir, "media-phone-page.tsx"), "--outdir", dir, "--splitting", "--format=esm", "--target=browser", "--production"], { cwd: join(import.meta.dir, ".."), env: { ...process.env, NODE_ENV: "production" } });
  if (make.exitCode) throw new Error(make.stderr.toString());
  hlsChunk = readdirSync(dir).find(f => f.endsWith(".js") && readFileSync(join(dir,f),"utf8").includes("hls.js 1.7.4")) ?? "";
  if (!hlsChunk) throw new Error("The lazy hls.js chunk must keep its licence comment");
  writeFileSync(join(dir, "styles.css"), buildCss());
  writeFileSync(join(dir, "page.css"), "body{margin:0}main{width:min(800px,100% - 32px);margin:auto}");
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"><script type="module" src="media-phone-page.js"></script></head><body><main id="root"></main></body></html>`);
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const url = new URL(req.url), path = url.pathname;
    requests.push(path);
    const headers: Record<string, string> = { "Content-Security-Policy": CSP };
    if (path === "/sample.txt") { downloads++; return new Response("hello world\n", { headers: { ...headers, "Content-Type": "text/plain" } }); }
    if (path === "/bad/index.m3u8") return new Response("this is not an HLS playlist", {headers:{...headers,"Content-Type":"application/vnd.apple.mpegurl"}});
    if (path.startsWith("/hls/") && !path.includes("..")) {
      const file = Bun.file(join(import.meta.dir,"fixtures",path));
      return await file.exists() ? new Response(file,{headers:{...headers,"Content-Type":path.endsWith(".m3u8")?"application/vnd.apple.mpegurl":"video/mp2t"}}) : new Response("not found",{status:404});
    }
    if (path === "/sample.pdf") {
      const key = url.searchParams.get("case")!, count = (pdfRequests.get(key) ?? 0) + 1; pdfRequests.set(key, count);
      if (count <= (key === "manual" ? 2 : 1)) return new Response("temporarily unavailable", { status: 503, headers });
      if (key === "page") await Bun.sleep(2000); // measure the loading layout before the PDF arrives
      return new Response(Bun.file(join(import.meta.dir, "../src/parts/pdf/media/sample.pdf")), { headers: { ...headers, "Content-Type": "application/pdf" } });
    }
    const asset = path === "/talk.mp3" ? "audio/media/talk.mp3" : path === "/clip.mp4" ? "video/media/clip.mp4" : path === "/harbour.svg" || path === "/forest.svg" ? `gallery/media${path}` : null;
    const file = asset ? join(import.meta.dir, "../src/parts", asset) : normalize(join(dir, path === "/" ? "index.html" : path));
    if ((!asset && !file.startsWith(dir + "/")) || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    const type = ({ html: "text/html", js: "text/javascript", css: "text/css", mp3: "audio/mpeg", mp4: "video/mp4", svg: "image/svg+xml" } as Record<string, string>)[file.split(".").pop()!];
    headers["Content-Type"] = type ?? "application/octet-stream";
    return new Response(Bun.file(file), { headers });
  } });
  const { launch } = await import("../scripts/cdp"); page = await launch();
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__csp=[];window.__errors=[];document.addEventListener("securitypolicyviolation",e=>window.__csp.push(e.effectiveDirective));addEventListener("error",e=>window.__errors.push(e.message));` });
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });
async function open(width = 390, query = "") {
  await page!.viewport(width, 844, width < 900);
  await page!.send("Emulation.setTouchEmulationEnabled", { enabled: width < 900 });
  await page!.goto(`http://127.0.0.1:${server!.port}/${query}`); await page!.sleep(800);
}
async function tap(selector: string) {
  const b = await page!.eval<{ x: number; y: number }>(`(() => { const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  await page!.touch("touchStart", [b]); await page!.sleep(60); await page!.touch("touchEnd", []); await page!.sleep(400);
}
describe.skipIf(!withBrowser)("media controls on a phone", () => {
  test("p18: primitive host history is wrapped intact and restored, and history=false adds no entries", async () => {
    for (const value of ["tab-2",42,true,null,["tab-2"]]) {
      await open();
      await page!.eval(`history.replaceState(${JSON.stringify(value)},"","#viewer");document.querySelector('.vm').requestFullscreen=undefined`);
      await tap('[data-dh-slot="fullscreen"]');
      const expanded=await page!.eval<any>(`history.state`);
      expect(expanded.__dhHostState).toEqual(value);
      expect(Object.keys(expanded).sort()).toEqual(["__dhExpanded","__dhHostState"]);
      await tap('[data-dh-slot="fullscreen"]');
      expect(await page!.eval<any>(`history.state`)).toEqual(value);
    }
    await open(390,"?history=off");
    await page!.eval(`history.replaceState("tab-2","","#viewer");document.querySelector('.vm').requestFullscreen=undefined`);
    const before=await page!.send("Page.getNavigationHistory");
    for(const selector of ['[data-dh-slot="fullscreen"]','.gl-v-single .gl-img']) {
      await tap(selector);
      expect(await page!.eval<any>(`history.state`)).toBe("tab-2");
      expect((await page!.send("Page.getNavigationHistory")).currentIndex).toBe(before.currentIndex);
      expect(await page!.eval<boolean>(`!!document.querySelector('.is-full,.lb')`)).toBe(true);
      await tap(selector.startsWith('.gl')?'.lb-close':'[data-dh-slot="fullscreen"]');
      expect(await page!.eval<boolean>(`!!document.querySelector('.is-full,.lb')`)).toBe(false);
    }
  },25000);
  test("p18: element fullscreen records history before requesting it and rolls back a refused expansion", async () => {
    for(const fallback of [true,false]) {
      await open();
      await page!.eval(`(() => {history.replaceState("tab-2","");window.__order=[];const push=history.pushState.bind(history);history.pushState=(...args)=>{window.__order.push("push");return push(...args)};const r=document.querySelector('.vm');r.requestFullscreen=()=>{window.__order.push("request");return Promise.reject(new Error("refused"))};if(!${fallback}){r.showPopover=undefined;r.querySelector('video').webkitEnterFullscreen=undefined}})()`);
      const before=await page!.send("Page.getNavigationHistory");
      await tap('[data-dh-slot="fullscreen"]');
      expect(await page!.eval<string[]>(`window.__order`)).toEqual(["push","request"]);
      if(fallback) {
        expect((await page!.send("Page.getNavigationHistory")).currentIndex).toBe(before.currentIndex+1);
        await tap('[data-dh-slot="fullscreen"]');
      }
      expect((await page!.send("Page.getNavigationHistory")).currentIndex).toBe(before.currentIndex);
      expect(await page!.eval<any>(`history.state`)).toBe("tab-2");
    }
  },15000);
  test("p18: page-flip PDF reserves the fitted page height before its bytes arrive", async () => {
    for(const ratio of ['210:297','2100:2970']) {
    pdfRequests.delete("page"); await open(390,`?pdf=page&ratio=${ratio}`);
    expect(await page!.eval<boolean>(`!!document.querySelector('.pv-page canvas')`)).toBe(false);
    const before=await page!.eval<number>(`document.querySelector('.pv-body').getBoundingClientRect().height`);
    for(let i=0;i<100;i++){if(await page!.eval<boolean>(`!!document.querySelector('.pv-page canvas')`))break;await page!.sleep(100);}
    await page!.sleep(300);
    const after=await page!.eval<number>(`document.querySelector('.pv-body').getBoundingClientRect().height`);
    expect(before).toBeGreaterThan(300);
    expect(Math.abs(before-after)).toBeLessThan(3);
    }
  },15000);
  test("p18: streamed MP4 download waits for the host loader and uses only its resolved address", async () => {
    requests.length=0;await open(390,"?stream=download");
    await page!.eval(`document.querySelector('.vm').scrollIntoView({block:'center'})`);await page!.sleep(200);
    expect(await page!.eval<boolean>(`!!document.querySelector('.vm a[download]')`)).toBe(false);
    expect(await page!.eval<any>(`window.__downloadAsked`)).toEqual({url:"/clip.mp4",role:"download",kind:"video"});
    await page!.eval(`window.__resolveDownload()`);await page!.sleep(200);
    expect(await page!.eval<string>(`document.querySelector('.vm a[download]').getAttribute('href')`)).toStartWith('blob:');
    expect(requests).not.toContain('/clip.mp4');
    expect(requests).not.toContain('/hls/index.m3u8');
    expect(await page!.eval<string[]>(`window.__csp`)).toEqual([]);
  },10000);
  test("the Play triangle's visual centroid stays centred as its icon and the viewport change size", async () => {
    for(const width of [390,1280]) {
      await open(width,"?stream=ok");
      for(const size of [24,38,52]) {
        const offset=await page!.eval<{x:number;y:number;svgX:number;shift:number}>(`(() => {const svg=document.querySelector(".vm-bigplay svg");svg.setAttribute("width","${size}");svg.setAttribute("height","${size}");const b=document.querySelector(".vm-bigplay").getBoundingClientRect(),s=svg.getBoundingClientRect(),g=svg.querySelector("path").getBoundingClientRect();return {x:g.x+g.width/3-b.x-b.width/2,y:g.y+g.height/2-b.y-b.height/2,svgX:s.x+s.width/2-b.x-b.width/2,shift:g.x+g.width/2-b.x-b.width/2}})()`);
        expect(Math.abs(offset.x)).toBeLessThan(1);
        expect(Math.abs(offset.y)).toBeLessThan(1);
        expect(Math.abs(offset.svgX)).toBeLessThan(1);
        expect(offset.shift).toBeCloseTo(size/12,1); // one sixth of the triangle's width (half the SVG width)
      }
    }
  }, 15000);
  test("older native-player fullscreen never loads HLS or its library before Play", async () => {
    requests.length=0;await open(390,"?stream=ok");
    await page!.eval(`(() => {const r=document.querySelector(".vm"),v=r.querySelector("video"),can=v.canPlayType.bind(v);r.requestFullscreen=undefined;r.showPopover=undefined;v.canPlayType=type=>type.toLowerCase().includes("mpegurl")?"":can(type);v.webkitEnterFullscreen=()=>{};v.webkitSupportsFullscreen=true;})()`);
    await tap('[data-dh-slot="fullscreen"]');
    expect(requests.filter(p=>p.startsWith("/hls/")||p===`/${hlsChunk}`||p==="/clip.mp4")).toEqual([]);
    expect(await page!.eval<string>(`document.querySelector(".vm [role=status]").textContent`)).toBe("Press Play before opening full screen.");
    await tap(".vm-bigplay");
    for(let i=0;i<100;i++){if(await page!.eval<boolean>(`document.querySelector("video").videoWidth>0`))break;await page!.sleep(100);}
    expect(requests).toContain(`/${hlsChunk}`);
    expect(await page!.eval<string>(`document.querySelector("video").dataset.stream`)).toBe("hls");
    expect(await page!.eval<number>(`document.querySelector("video").videoWidth`)).toBe(64);
  }, 20000);
  test("Play loads HLS and its lazy player only on demand, with strict CSP and Trusted Types, while Download stays MP4", async () => {
    for(const forceMse of [false,true]) {
    requests.length=0;await open(390,"?stream=ok");
    if(forceMse)await page!.eval(`(() => {const v=document.querySelector("video"),original=v.canPlayType.bind(v);v.canPlayType=type=>type.toLowerCase().includes("mpegurl") ? "" : original(type)})()`);
    const native=await page!.eval<boolean>(`!!document.querySelector("video").canPlayType("application/vnd.apple.mpegurl")`);
    expect(requests.filter(p=>p.startsWith("/hls/") || p==="/clip.mp4" || p===`/${hlsChunk}`)).toEqual([]);
    const offset = await page!.eval<{buttonX:number;buttonY:number;glyphX:number;glyphY:number}>(`(() => {const s=document.querySelector(".vm-stage").getBoundingClientRect(),b=document.querySelector(".vm-bigplay").getBoundingClientRect(),g=document.querySelector(".vm-bigplay path").getBoundingClientRect();return {buttonX:b.x+b.width/2-s.x-s.width/2,buttonY:b.y+b.height/2-(s.y+(((window.innerWidth<=640&&document.querySelector(".vm-seek")?document.querySelector(".vm-seek").getBoundingClientRect().y:s.y+s.height)-s.y)/2)),glyphX:g.x+g.width/3-b.x-b.width/2,glyphY:g.y+g.height/2-b.y-b.height/2}})()`);
    for(const value of Object.values(offset))expect(Math.abs(value)).toBeLessThan(1);
    // p18 g2: on a phone the big Play button keeps at least 12 px clear of the seek bar (it was centred on the whole box and touched it)
    expect(await page!.eval<number>(`document.querySelector(".vm-seek").getBoundingClientRect().top-document.querySelector(".vm-bigplay").getBoundingClientRect().bottom`)).toBeGreaterThanOrEqual(12);
    await tap(".vm-bigplay");
    for(let i=0;i<100;i++){if(await page!.eval<boolean>(`document.querySelector("video").videoWidth>0 && !document.querySelector("video").paused`))break;await page!.sleep(100);}
    expect(await page!.eval<string>(`document.querySelector("video").dataset.stream`)).toBe(native?"native":"hls");
    expect(await page!.eval<number>(`document.querySelector("video").videoWidth`)).toBe(64);
    expect(await page!.eval<number>(`document.querySelector("video").duration`)).toBeCloseTo(6,0);
    expect(requests.includes(`/${hlsChunk}`)).toBe(!native);
    expect(requests).toContain("/hls/index.m3u8");
    expect(requests.some(p=>p.startsWith("/hls/segment-"))).toBe(true);
    expect(requests).not.toContain("/clip.mp4");
    expect(await page!.eval<string>(`document.querySelector(".vm a[download]").getAttribute("href")`)).toBe("/clip.mp4");
    await page!.eval(`document.querySelector("video").currentTime=3`);await page!.sleep(250);
    expect(await page!.eval<number>(`document.querySelector("video").currentTime`)).toBeGreaterThanOrEqual(3);
    expect(await page!.eval<string[]>(`window.__csp`)).toEqual([]);
    expect(await page!.eval<string[]>(`window.__errors`)).toEqual([]);
    }
  }, 30000);
  test("a broken HLS playlist or a host refusal falls back to MP4 after Play", async () => {
    for(const mode of ["bad","refused","unsupported"]) {
      requests.length=0;await open(390,`?stream=${mode}`);expect(requests).not.toContain("/clip.mp4");
      if(mode==="unsupported")await page!.eval(`(() => {const v=document.querySelector("video"),play=v.play.bind(v);let first=true;v.play=()=>{if(first){first=false;return Promise.reject(new DOMException("Unsupported stream","NotSupportedError"))}return play()}})()`);
      await tap(".vm-bigplay");
      for(let i=0;i<100;i++){if(await page!.eval<boolean>(`document.querySelector("video").currentSrc.endsWith("/clip.mp4") && document.querySelector("video").readyState>=2`))break;await page!.sleep(100);}
      expect(await page!.eval<string>(`document.querySelector("video").dataset.stream`)).toBe("file");
      expect(await page!.eval<number>(`document.querySelector("video").videoWidth`)).toBeGreaterThan(0);
      expect(await page!.eval<number>(`document.querySelector("video").duration`)).toBeCloseTo(3,0);
      expect(await page!.eval<boolean>(`document.querySelector("video").paused`)).toBe(false);
      if(mode==="refused")expect(requests.filter(p=>p===`/${hlsChunk}`||p.startsWith("/hls/"))).toEqual([]);
      expect(await page!.eval<string[]>(`window.__csp`)).toEqual([]);
      expect(await page!.eval<string[]>(`window.__errors`)).toEqual([]);
    }
  }, 30000);
  test("Back consumes one expanded-view entry for video and every gallery layout, preserving the host's page state", async () => {
    for(const kind of ["element", "page", "single", "carousel", "grid"]) {
      await open();
      await page!.eval(`history.replaceState({previous:true},"","#previous");history.pushState({router:42},"","#viewer")`);
      if(kind === "page") await page!.eval(`document.querySelector(".vm").requestFullscreen=undefined`);
      const selector = kind === "element" || kind === "page" ? '[data-dh-slot="fullscreen"]' : kind === "carousel" ? ".gl-v-carousel .gl-view" : kind === "grid" ? ".gl-v-grid .gl-img" : ".gl-v-single .gl-img";
      const before = await page!.send("Page.getNavigationHistory");
      await tap(selector);
      const opened = await page!.send("Page.getNavigationHistory");
      expect(opened.currentIndex).toBe(before.currentIndex+1);
      expect(await page!.eval<string>(`location.hash`)).toBe("#viewer");
      expect(await page!.eval<number>(`history.state.router`)).toBe(42);
      // The browser's history controller is the same traversal used by Back; no synthetic popstate.
      await page!.send("Page.navigateToHistoryEntry", {entryId: before.entries[before.currentIndex].id});await page!.sleep(250);
      expect(await page!.eval<string>(`location.hash`)).toBe("#viewer");
      expect(await page!.eval<boolean>(`!!document.querySelector(".vm")`)).toBe(true);
      expect(await page!.eval<boolean>(`!!document.fullscreenElement || !!document.querySelector(".is-full,.lb")`)).toBe(false);
      expect(await page!.eval<string>(`document.body.style.overflow`)).toBe("");
      expect(await page!.eval<any>(`history.state`)).toEqual({router:42});
      await page!.eval(`history.back()`);await page!.sleep(200);
      expect(await page!.eval<string>(`location.hash`)).toBe("#previous");
    }
  }, 25000);
  test("Close, Escape, and native fullscreen exit each pop once, even after repeated opens", async () => {
    for(const kind of ["element", "page", "gallery"]) {
      await open();await page!.eval(`history.replaceState({host:true},"","#viewer")`);
      if(kind==="page")await page!.eval(`document.querySelector(".vm").requestFullscreen=undefined`);
      const selector=kind==="gallery" ? ".gl-v-single .gl-img" : '[data-dh-slot="fullscreen"]';
      for(const how of ["button","escape","button"]) {
        const before=await page!.send("Page.getNavigationHistory");await tap(selector);
        if(how==="button") await tap(kind==="gallery"?".lb-close":'[data-dh-slot="fullscreen"]');
        else if(kind==="element") await page!.eval(`void document.exitFullscreen()`);
        else await page!.key("Escape","Escape",27);
        await page!.sleep(150);
        expect((await page!.send("Page.getNavigationHistory")).currentIndex).toBe(before.currentIndex);
        expect(await page!.eval<any>(`history.state`)).toEqual({host:true});
        expect(await page!.eval<string>(`location.hash`)).toBe("#viewer");
        expect(await page!.eval<boolean>(`!!document.fullscreenElement || !!document.querySelector(".is-full,.lb")`)).toBe(false);
      }
    }
    expect(await page!.eval<string[]>(`window.__csp`)).toEqual([]);
    expect(await page!.eval<string[]>(`window.__errors`)).toEqual([]);
  }, 30000);
  test("page-flip PDF fits its paper on a phone, keeps zoom bounded, and keeps a full window in scroll mode", async () => {
    await open(390, "?pdf=page");
    for(let i=0;i<100;i++){if(await page!.eval<boolean>(`!!document.querySelector(".pv-page canvas")`))break;await page!.sleep(100);}
    const dims = () => page!.eval<{body:number;paper:number;scale:string}>(`(() => ({body:document.querySelector(".pv-body").getBoundingClientRect().height,paper:document.querySelector(".pv-page").getBoundingClientRect().height,scale:document.querySelector(".pv-zoom").textContent}))()`);
    const initial = await dims();
    expect(initial.paper).toBeGreaterThan(300);
    expect(initial.body - initial.paper).toBeCloseTo(24, 0);
    expect(initial.body).toBeLessThan(760);
    await tap('.pv [aria-label="Fit page"]');
    const fit = await dims();await page!.sleep(500);
    expect(await dims()).toEqual(fit);
    await tap('.pv [aria-label="Zoom in"]');
    const zoomed = await dims();
    expect(zoomed.paper).toBeGreaterThan(initial.paper);
    expect(zoomed.body).toBeLessThanOrEqual(760);
    await open(390, "?pdf=auto");
    expect(await page!.eval<number>(`document.querySelector(".pv-body").getBoundingClientRect().height`)).toBe(760);
  }, 20000);
  test("copying a checksum and starting a same-origin download keep the card still and announce feedback", async () => {
    await open();
    const height = () => page!.eval<number>(`document.querySelector(".dl-card").getBoundingClientRect().height`);
    const before = await height();
    await page!.send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"], origin: `http://127.0.0.1:${server!.port}` });
    await tap(".dl-chip");
    expect(await height()).toBe(before);
    expect(await page!.eval<string>(`document.querySelector(".dl-sum [role=status]").textContent`)).toBe("Copied");
    expect(await page!.eval<boolean>(`!!document.querySelector(".dl-how")`)).toBe(false);
    await page!.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
    const url = await page!.eval<string>(`location.href`);
    await tap(".dl-btn");
    expect(await height()).toBe(before);
    expect(await page!.eval<string>(`document.querySelector(".dl-btn [role=status]").textContent`)).toBe("Download started");
    expect(await page!.eval<string>(`document.querySelector(".dl-btn").dataset.started`)).toBe("true");
    expect(await page!.eval<string>(`location.href`)).toBe(url);
    expect(await Bun.file(join(dir, "sample.txt")).text()).toBe("hello world\n");
    rmSync(join(dir, "sample.txt"));
    await page!.sleep(2600);
    expect(await page!.eval<string>(`document.querySelector(".dl-btn [role=status]").textContent`)).toBe("");
    expect(await height()).toBe(before);
  }, 15000);
  test("a canceled touch seek resumes updates from the video's real position", async () => {
    await open();
    const b = await page!.eval<{x:number;y:number}>(`(() => {const e=document.querySelector(".vm-seek");e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:r.x+r.width*.7,y:r.y+r.height/2};})()`);
    await page!.touch("touchStart", [b]);
    await page!.send("Input.dispatchTouchEvent", {type:"touchCancel",touchPoints:[]});
    await page!.eval(`(() => {const v=document.querySelector("video");v.currentTime=1;v.dispatchEvent(new Event("timeupdate"));})()`);await page!.sleep(100);
    expect(await page!.eval<string>(`document.querySelector(".vm-seek").getAttribute("aria-valuenow")`)).toBe("1");
  });
  test("a PDF retries a temporary failure once, then offers Try again after a second failure", async () => {
    for (const mode of ["auto", "manual"]) {
      pdfRequests.delete(mode); await open(390, `?pdf=${mode}`);
      const wait = async (selector: string) => { for (let i=0;i<100;i++) { if (await page!.eval<boolean>(`!!document.querySelector(${JSON.stringify(selector)})`)) return; await page!.sleep(100); } throw new Error(`did not show ${selector}`); };
      if (mode === "manual") { await wait(".pv-error button"); expect(pdfRequests.get(mode)).toBe(2); await tap(".pv-error button"); }
      await wait(".pv-page canvas");
      expect(pdfRequests.get(mode)).toBe(mode === "auto" ? 2 : 3);
      expect(await page!.eval<boolean>(`!!document.querySelector(".pv-error")`)).toBe(false);
      expect(await page!.eval<string[]>(`window.__csp`)).toEqual([]);
    }
  }, 30000);
  test("full screen has a 44 px seek target above the gesture strip; touch taps and drags seek in both orientations", async () => {
    for (const fallback of [false, true]) {
      await open();
      if (fallback) await page!.eval(`document.querySelector(".vm").requestFullscreen=undefined`);
      await page!.eval(`void (window.__video=document.querySelector("video"))`);
      await tap('[data-dh-slot="fullscreen"]');
      for (const [w, h] of [[390, 844], [844, 390]]) {
        await page!.viewport(w, h, true); await page!.sleep(200);
        const b = await page!.eval<{ x: number; y: number; w: number; h: number; bottom: number; mode: string; height: number; padding: number }>(`(() => { const v=document.querySelector(".vm"),r=v.querySelector(".vm-seek").getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom,mode:v.dataset.fullMode,height:innerHeight,padding:parseFloat(getComputedStyle(v.querySelector(".vm-bar")).paddingBottom)}; })()`);
        expect(b.mode).toBe(fallback ? "page" : "element");
        expect(b.h).toBeGreaterThanOrEqual(44);
        expect(b.padding).toBeGreaterThanOrEqual(24);
        expect(b.height - b.bottom).toBeGreaterThanOrEqual(68);
        const x = b.x + b.w * 0.25, y = b.y + b.h / 2;
        await page!.touch("touchStart", [{ x, y }]); await page!.touch("touchEnd", []); await page!.sleep(150);
        const duration = await page!.eval<number>(`document.querySelector("video").duration`);
        expect(await page!.eval<number>(`document.querySelector("video").currentTime`)).toBeCloseTo(duration * 0.25, 0);
        await page!.touch("touchStart", [{ x, y }]);
        for (let i = 1; i <= 10; i++) { await page!.touch("touchMove", [{ x: x + b.w * 0.5 * i / 10, y: y + i }]); await page!.sleep(15); }
        await page!.touch("touchEnd", []); await page!.sleep(150);
        expect(await page!.eval<number>(`document.querySelector("video").currentTime`)).toBeCloseTo(duration * 0.75, 0);
      }
      await page!.sleep(1000); // let the browser finish the touch gesture after the orientation change
      await tap('[data-dh-slot="fullscreen"]');
      expect(await page!.eval<boolean>(`!!document.fullscreenElement || document.querySelector(".vm").classList.contains("is-full")`)).toBe(false);
      expect(await page!.eval<boolean>(`document.querySelector("video")===window.__video`)).toBe(true);
      expect(await page!.eval<string>(`document.body.style.overflow`)).toBe("");
      expect(await page!.eval<string[]>(`window.__errors`)).toEqual([]);
      expect(await page!.eval<string[]>(`window.__csp`)).toEqual([]);
    }
  }, 30000);
  test("a rejected element full screen expands in the page; Escape restores the page", async () => {
    await open();
    await page!.eval(`document.querySelector(".vm").requestFullscreen=()=>Promise.reject(new Error("no full screen"))`);
    await tap('[data-dh-slot="fullscreen"]');
    expect(await page!.eval<string>(`document.querySelector(".vm").dataset.fullMode`)).toBe("page");
    await page!.key("Tab", "Tab", 9);
    expect(await page!.eval<boolean>(`document.activeElement===document.querySelector(".vm-stage")`)).toBe(true);
    await page!.key("Escape", "Escape", 27); await page!.sleep(100);
    expect(await page!.eval<boolean>(`document.querySelector(".vm").hasAttribute("popover")`)).toBe(false);
    expect(await page!.eval<string>(`document.body.style.overflow`)).toBe("");
  });
  test("older Safari waits for metadata and a second gesture before its native player; failures are caught", async () => {
    await open();
    await page!.eval(`(() => { const r=document.querySelector(".vm"),v=r.querySelector("video");r.requestFullscreen=undefined;r.showPopover=undefined;window.__native=0;window.__meta=0;Object.defineProperty(v,"readyState",{get:()=>window.__meta});v.webkitSupportsFullscreen=true;v.webkitEnterFullscreen=()=>window.__native++; })()`);
    await tap('[data-dh-slot="fullscreen"]');
    expect(await page!.eval<number>(`window.__native`)).toBe(0);
    expect(await page!.eval<string>(`document.querySelector(".vm [role=status]").textContent`)).toContain("Loading video");
    await page!.eval(`window.__meta=1;document.querySelector("video").dispatchEvent(new Event("loadedmetadata"))`); await page!.sleep(100);
    expect(await page!.eval<string>(`document.querySelector(".vm [role=status]").textContent`)).toBe("Ready: press full screen");
    await tap('[data-dh-slot="fullscreen"]');
    expect(await page!.eval<number>(`window.__native`)).toBe(1);
    await page!.eval(`document.querySelector("video").webkitEnterFullscreen=()=>{throw new Error("unavailable")}`);
    await tap('[data-dh-slot="fullscreen"]');
    expect(await page!.eval<string>(`document.querySelector(".vm [role=status]").textContent`)).toContain("not available");
    expect(await page!.eval<string[]>(`window.__errors`)).toEqual([]);
  });
  test("older Safari's native player begin/end events share the same single Back entry", async () => {
    await open();await page!.eval(`history.replaceState({host:true},"","#viewer")`);
    await page!.eval(`(() => {const r=document.querySelector(".vm"),v=r.querySelector("video");r.requestFullscreen=undefined;r.showPopover=undefined;Object.defineProperty(v,"readyState",{get:()=>1});window.__exited=0;v.webkitSupportsFullscreen=true;v.webkitEnterFullscreen=()=>v.dispatchEvent(new Event("webkitbeginfullscreen"));v.webkitExitFullscreen=()=>{window.__exited++;v.dispatchEvent(new Event("webkitendfullscreen"));}})()`);
    const before=await page!.send("Page.getNavigationHistory");await tap('[data-dh-slot="fullscreen"]');
    expect((await page!.send("Page.getNavigationHistory")).currentIndex).toBe(before.currentIndex+1);
    await page!.eval(`history.back()`);await page!.sleep(200);
    expect(await page!.eval<number>(`window.__exited`)).toBe(1);
    expect((await page!.send("Page.getNavigationHistory")).currentIndex).toBe(before.currentIndex);
    expect(await page!.eval<any>(`history.state`)).toEqual({host:true});
    await tap('[data-dh-slot="fullscreen"]');
    await page!.eval(`document.querySelector("video").dispatchEvent(new Event("webkitendfullscreen"))`);await page!.sleep(200);
    expect((await page!.send("Page.getNavigationHistory")).currentIndex).toBe(before.currentIndex);
    expect(await page!.eval<string>(`location.hash`)).toBe("#viewer");
  });
  test("the skip digits fit inside the arrow ring, and touch taps seek ten seconds each way", async () => {
    await open();
    const shapes = await page!.eval<{ radius: number; corners: number[]; w: number; h: number }[]>(`[...document.querySelectorAll(".am .m-ctl:has(.m-ctl-n)")].map(e=>{
      const b=e.getBoundingClientRect(),s=e.querySelector("svg").getBoundingClientRect(),n=e.querySelector(".m-ctl-n").getBoundingClientRect();
      const cx=s.x+s.width/2,cy=s.y+s.height*13/24;
      return {w:b.width,h:b.height,radius:s.width*(8-.9)/24,corners:[...[[n.left,n.top],[n.right,n.top],[n.left,n.bottom],[n.right,n.bottom]]].map(([x,y])=>Math.hypot(x-cx,y-cy))};
    })`);
    expect(shapes).toHaveLength(2);
    for (const s of shapes) { expect(s.w).toBeGreaterThanOrEqual(44); expect(s.h).toBeGreaterThanOrEqual(44); expect(Math.max(...s.corners)).toBeLessThan(s.radius); }
    await tap('.am [aria-label="Forward 10 seconds"]');
    expect(await page!.eval<number>(`document.querySelector("audio").currentTime`)).toBeCloseTo(10, 0);
    await tap('.am [aria-label="Back 10 seconds"]');
    expect(await page!.eval<number>(`document.querySelector("audio").currentTime`)).toBeCloseTo(0, 0);
  }, 15000);
  test("Download stays legible during hover and saves a file after a touch tap or desktop click", async () => {
    for (const width of [390, 1280]) {
      await open(width);
      const p = page!, before = downloads;
      await p.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
      const b = await p.eval<{ x: number; y: number }>(`(() => { const r=document.querySelector(".dl-btn").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
      // Force hover as desktop and WebKit's sticky touch hover both use this CSS state.
      await p.mouse("mouseMoved", b.x, b.y);
      const colors = await p.eval<{ ink: string; bg: string }>(`(() => { const s=getComputedStyle(document.querySelector(".dl-btn"));return {ink:s.color,bg:s.backgroundColor}; })()`);
      expect(colors.ink).not.toBe(colors.bg);
      if (width === 390) await tap(".dl-btn");
      else { await p.mouse("mousePressed", b.x, b.y, "left"); await p.mouse("mouseReleased", b.x, b.y, "left"); }
      for (let i = 0; i < 30 && !(await Bun.file(join(dir, "sample.txt")).exists()); i++) await p.sleep(100);
      expect(downloads).toBeGreaterThan(before);
      expect(await Bun.file(join(dir, "sample.txt")).text()).toBe("hello world\n");
      rmSync(join(dir, "sample.txt"));
      expect(await p.eval<string>(`document.querySelector(".dl-btn span").textContent`)).toBe("Download");
      expect(await p.eval<string[]>(`window.__csp`)).toEqual([]);
    }
  }, 30000);
});

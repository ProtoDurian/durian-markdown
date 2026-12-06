// Real browser checks for the phone review: use the same strict CSP as the example site.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import { buildCss } from "../scripts/build-css";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; require-trusted-types-for 'script'";
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
let downloads = 0;
const pdfRequests = new Map<string, number>();
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-media-phone-"));
  const make = Bun.spawnSync(["bun", "build", join(import.meta.dir, "media-phone-page.tsx"), "--outdir", dir, "--splitting", "--format=esm", "--target=browser", "--production"], { cwd: join(import.meta.dir, ".."), env: { ...process.env, NODE_ENV: "production" } });
  if (make.exitCode) throw new Error(make.stderr.toString());
  writeFileSync(join(dir, "styles.css"), buildCss());
  writeFileSync(join(dir, "page.css"), "body{margin:0}main{width:min(800px,100% - 32px);margin:auto}");
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"><script type="module" src="media-phone-page.js"></script></head><body><main id="root"></main></body></html>`);
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const url = new URL(req.url), path = url.pathname;
    const headers: Record<string, string> = { "Content-Security-Policy": CSP };
    if (path === "/sample.txt") { downloads++; return new Response("hello world\n", { headers: { ...headers, "Content-Type": "text/plain" } }); }
    if (path === "/sample.pdf") {
      const key = url.searchParams.get("case")!, count = (pdfRequests.get(key) ?? 0) + 1; pdfRequests.set(key, count);
      if (count <= (key === "manual" ? 2 : 1)) return new Response("temporarily unavailable", { status: 503, headers });
      return new Response(Bun.file(join(import.meta.dir, "../src/parts/pdf/media/sample.pdf")), { headers: { ...headers, "Content-Type": "application/pdf" } });
    }
    const asset = path === "/talk.mp3" ? "audio/media/talk.mp3" : path === "/clip.mp4" ? "video/media/clip.mp4" : null;
    const file = asset ? join(import.meta.dir, "../src/parts", asset) : normalize(join(dir, path === "/" ? "index.html" : path));
    if ((!asset && !file.startsWith(dir + "/")) || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    const type = ({ html: "text/html", js: "text/javascript", css: "text/css", mp3: "audio/mpeg", mp4: "video/mp4" } as Record<string, string>)[file.split(".").pop()!];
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

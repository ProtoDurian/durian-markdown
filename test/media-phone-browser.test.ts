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
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-media-phone-"));
  const make = Bun.spawnSync(["bun", "build", join(import.meta.dir, "media-phone-page.tsx"), "--outdir", dir, "--splitting", "--format=esm", "--target=browser", "--production"], { cwd: join(import.meta.dir, ".."), env: { ...process.env, NODE_ENV: "production" } });
  if (make.exitCode) throw new Error(make.stderr.toString());
  writeFileSync(join(dir, "styles.css"), buildCss());
  writeFileSync(join(dir, "page.css"), "body{margin:0}main{width:min(800px,100% - 32px);margin:auto}");
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"><script type="module" src="media-phone-page.js"></script></head><body><main id="root"></main></body></html>`);
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const path = new URL(req.url).pathname;
    const headers: Record<string, string> = { "Content-Security-Policy": CSP };
    if (path === "/sample.txt") { downloads++; return new Response("hello world\n", { headers: { ...headers, "Content-Type": "text/plain" } }); }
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
async function open(width = 390) {
  await page!.viewport(width, 844, width < 900);
  await page!.send("Emulation.setTouchEmulationEnabled", { enabled: width < 900 });
  await page!.goto(`http://127.0.0.1:${server!.port}/`); await page!.sleep(800);
}
async function tap(selector: string) {
  const b = await page!.eval<{ x: number; y: number }>(`(() => { const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  await page!.touch("touchStart", [b]); await page!.touch("touchEnd", []); await page!.sleep(250);
}
describe.skipIf(!withBrowser)("media controls on a phone", () => {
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
      expect(await p.eval(`document.querySelector(".dl-btn span").textContent`)).toBe("Download");
      expect(await p.eval(`window.__csp`)).toEqual([]);
    }
  }, 30000);
});

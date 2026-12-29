// The narration player in a real browser (SPEC 4.2, pass 21g item 11b): Chromium at 1280 and at 390 (Chromium Android
// emulation) over real short Opus and MP3 files. The Voice button is off by default and says so (aria-pressed); a press turns it on and the player plays; a page
// asks for no audio until it is pressed; a step change stops the old line and plays the new step's; Play waits for the longer
// of the motion and the line (+400 ms); the thin line in the Voice button moves; a browser that refuses Opus asks for the MP3;
// static and reduced motion have no button. Every player is covered: animation (engine stage), state (the scene player),
// sequence (the kit player). WebKit iPhone emulation is run by the lane's own Playwright check (scripts are not in CI).
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index";
import { collectNarration } from "../src/core/narration";

setDefaultTimeout(120000);
const FFMPEG = process.env.DH_FFMPEG || which("ffmpeg") || "";
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0" && !!FFMPEG;
const root = join(import.meta.dir, "..");

const PARTS: Record<string, string> = {
  animation: "```animation narrate\nrole app c1: the app\nrole data c3: the data\napp web [box]: app\ndata db [cylinder]: db\nweb -> db: read\n@start The app and the database are ready.\n@step The client sends a request.\nlight web\n@step The server answers.\nlight db\n@step Done.\nlight web,db\n```\n",
  state: "```state narrate\n[start] -> cart\ncart -> paying \"check out\"\n@start The cart is empty.\n@step Idle.\nat cart\n@step Busy now.\nfire check out\n```\n",
  sequence: "```sequence narrate\nactor u \"user\"\nparticipant s \"server\"\n@start Nothing is sent yet.\n@step The user asks.\nu -> s: ask\n@step The server replies.\ns --> u: reply\n@step The user reads it.\n```\n",
};
const MS = 6000; // what the manifest says a line lasts (the real files are 3 s: Play waits for the manifest's number)
const md = (kind: string, front = "") => `---\nformat: 12\n---\n${front}# Page\n\n${PARTS[kind]}`;

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
const hits: string[] = [];
const manifests: Record<string, unknown> = {};
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-narration-"));
  // real audio: 3 s of a soft tone, Opus in Ogg and MP3
  for (const [file, codec] of [["line.ogg", "libopus"], ["line.mp3", "libmp3lame"]] as const) {
    const r = spawnSync(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=330:duration=3", "-ac", "1", "-c:a", codec, "-b:a", "24k", join(dir, file)]);
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
  }
  for (const kind of Object.keys(PARTS)) {
    const got = collectNarration(parse(md(kind), { path: "p.dh.md" }));
    const slots: unknown[] = []; for (const g of got) slots[g.step] = { src: `/audio/line.ogg?k=${kind}&s=${g.step}`, alt: `/audio/line.mp3?k=${kind}&s=${g.step}`, ms: MS };
    manifests[kind] = { [got[0].part]: Array.from(slots, (x) => x ?? null) };
  }
  const J = (p: string) => JSON.stringify(join(root, p));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${J("node_modules/react")}; import { createRoot } from ${J("node_modules/react-dom/client")};
import { DhDocument } from ${J("src/react/index")};
const q = new URLSearchParams(location.search), kind = q.get("kind")!;
// parsed here, in node (the browser has no YAML reader for the front matter): the page ships the tree, as the site does
const docs: Record<string, any> = ${JSON.stringify(Object.fromEntries(Object.keys(PARTS).map((k) => [k, parse(md(k), { path: "p.dh.md" })])))};
const manifest = ${JSON.stringify(manifests)}[kind];
const log: string[] = ((window as any).__log = []);
const play = HTMLMediaElement.prototype.play, pause = HTMLMediaElement.prototype.pause;
HTMLMediaElement.prototype.play = function () { (window as any).__el = this; log.push("play " + this.src.replace(location.origin, "")); return play.call(this); };
HTMLMediaElement.prototype.pause = function () { log.push("pause"); return pause.call(this); };
if (q.get("noopus")) HTMLMediaElement.prototype.canPlayType = () => "";
createRoot(document.getElementById("app")!).render(React.createElement(DhDocument as any, { doc: docs[kind], narration: q.get("nomanifest") ? undefined : manifest, static: q.get("static") === "1" ? "" : undefined }));`);
  const r = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", splitting: true, naming: "[name].[ext]" });
  if (!r.success) throw new Error(r.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody{margin:0;padding:8px 0} main{width:min(1240px,100% - 16px);margin:auto}");
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const u = new URL(req.url), p = u.pathname.slice(1);
    if (p.startsWith("audio/")) { hits.push(p + u.search); return new Response(Bun.file(join(dir, p.slice(6))), { headers: { "Content-Type": p.endsWith(".ogg") ? "audio/ogg" : "audio/mpeg", "Accept-Ranges": "bytes" } }); }
    if (/^[\w.-]+\.(js|css)$/.test(p)) return new Response(Bun.file(join(dir, p)), { headers: { "Content-Type": p.endsWith(".js") ? "text/javascript" : "text/css" } });
    return new Response(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app" class="dh-doc"></main><script type="module" src="fixture.js"></script>`, { headers: { "Content-Type": "text/html" } });
  } });
  page = await launch();
}, 120000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir && existsSync(dir)) rmSync(dir, { recursive: true, force: true }); });

const ev = <T>(s: string) => page!.eval<T>(s);
async function open(kind: string, w: number, mobile: boolean, query = "") {
  hits.length = 0;
  try { await ev(`localStorage.clear(); sessionStorage.clear()`); } catch { /* the first page: nothing kept yet */ }
  await page!.viewport(w, mobile ? 844 : 900, mobile);
  await page!.goto(`http://127.0.0.1:${server!.port}/?kind=${kind}${query}`);
  for (let i = 0; i < 150; i++) {
    if (await ev<boolean>(`!!document.querySelector(".dh-doc .ctl, .dh-doc .dh-fallback, .dh-doc [data-dh-static], .dh-doc .stg-static")`)) { await page!.sleep(500); return; }
    await page!.sleep(100);
  }
  throw new Error("did not draw: " + (await ev<string>(`document.getElementById("app").innerHTML.slice(0, 600)`)));
}
async function tap(sel: string, nth = 0) {
  await ev(`document.querySelectorAll(${JSON.stringify(sel)})[${nth}].scrollIntoView({block:'center'})`);
  const r = await ev<{ x: number; y: number }>(`(()=>{const e=document.querySelectorAll(${JSON.stringify(sel)})[${nth}];const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await page!.mouse("mousePressed", r.x, r.y, "left", 1); await page!.mouse("mouseReleased", r.x, r.y, "left", 0); await page!.sleep(400);
}
const log = () => ev<string[]>(`window.__log`);
const speaker = () => ev<{ pressed: string | null; label: string | null }>(`(()=>{const b=document.querySelector(".btn-voice");return b?{pressed:b.getAttribute("aria-pressed"),label:b.textContent.trim()}:null})()`);
/** the frame the part shows now (0: the start), from the control row's count button */
const stepNow = () => ev<number>(`parseInt(document.querySelector(".ctl-count .ctl-play-words > span")?.textContent)||0`);
const noSideScroll = () => ev<boolean>(`document.documentElement.scrollWidth <= innerWidth + 1`);

for (const [label, w, mobile] of [["desktop 1280", 1280, false], ["Chromium Android emulation 390", 390, true]] as const) {
  for (const kind of Object.keys(PARTS)) {
    describe.skipIf(!enabled)(`narration: ${kind}, ${label}`, () => {
      test("off by default: the button says Voice, aria-pressed false, and no audio is asked for", async () => {
        await open(kind, w, mobile);
        expect(await speaker()).toEqual({ pressed: "false", label: "Voice" });
        await tap(".btn-go"); await page!.sleep(300);
        expect(await stepNow()).toBe(1);
        expect(hits).toEqual([]); expect(await log()).toEqual([]); // the choice is muted: Next plays nothing, fetches nothing
        expect(await noSideScroll()).toBe(true);
      });
      test("pressing it turns it on and reads the frame on screen; Next stops the old line and plays the next", async () => {
        await open(kind, w, mobile);
        await tap(".btn-voice");
        expect((await speaker())!.pressed).toBe("true");
        expect(await log()).toEqual([`play /audio/line.ogg?k=${kind}&s=0`]);
        expect(hits.some((h) => h === `audio/line.ogg?k=${kind}&s=0`)).toBe(true);
        await tap(".btn-go");
        expect(await log()).toEqual([`play /audio/line.ogg?k=${kind}&s=0`, "pause", `play /audio/line.ogg?k=${kind}&s=1`]);
        await tap(".btn-voice"); // off: the line stops
        expect((await speaker())!.pressed).toBe("false");
        expect((await log()).at(-1)).toBe("pause");
        await tap(".btn-go");
        expect((await log()).filter((l) => l.startsWith("play")).length).toBe(2); // muted again: nothing new plays
      });
      test("the thin line in the button moves while a line plays", async () => {
        await open(kind, w, mobile);
        await tap(".btn-voice"); await page!.sleep(900);
        const a = await ev<number>(`(()=>{const b=document.querySelector(".dh-voice-bar");const m=/scaleX\\(([\\d.e-]+)\\)/.exec(b.style.transform);return m?+m[1]:-1})()`);
        await page!.sleep(900);
        const b = await ev<number>(`(()=>{const b=document.querySelector(".dh-voice-bar");const m=/scaleX\\(([\\d.e-]+)\\)/.exec(b.style.transform);return m?+m[1]:-1})()`);
        expect(a).toBeGreaterThan(0.05); expect(b).toBeGreaterThan(a); expect(b).toBeLessThan(1.001);
        expect(await ev<boolean>(`document.querySelector(".btn-voice").dataset.playing === "true"`)).toBe(true);
      });
    });
  }
}

describe.skipIf(!enabled)("narration: Play waits, the fallback, static and reduced motion", () => {
  for (const kind of Object.keys(PARTS)) {
    test(`${kind}: Play moves at once, stays until the line is over (+400 ms) when the voice is on, and not when it is off`, async () => {
      await open(kind, 1280, false);
      await tap(".btn-play"); expect(await stepNow()).toBe(1); // at once, voice or not
      let t0 = Date.now();
      for (let i = 0; i < 60 && (await stepNow()) < 2; i++) await page!.sleep(100);
      expect(Date.now() - t0).toBeLessThan(MS); // the movement and the reading time only: a few seconds
      await open(kind, 1280, false);
      await tap(".btn-voice"); // on at the start: the start's line plays, and the first movement follows it
      expect(await stepNow()).toBe(0);
      expect(await ev<string[]>(`window.__log.filter(l=>l.startsWith("play"))`)).toEqual([`play /audio/line.ogg?k=${kind}&s=0`]);
      for (let i = 0; i < 60 && (await stepNow()) < 1; i++) await page!.sleep(100);
      t0 = Date.now(); // the first movement, and its line of MS
      await page!.sleep(MS - 1500);
      expect(await stepNow()).toBe(1); // the line is not over yet
      for (let i = 0; i < 80 && (await stepNow()) < 2; i++) await page!.sleep(100);
      const waited = Date.now() - t0;
      expect(waited).toBeGreaterThanOrEqual(MS + 200);
      expect(waited).toBeLessThan(MS + 4000);
    });
  }
  test("the speed button sets the voice's rate too", async () => {
    await open("sequence", 1280, false);
    await tap(".btn-voice");
    expect(await ev<number>(`window.__el.playbackRate`)).toBe(1);
    await tap(".btn-speed"); // 1.5x
    await tap(".btn-go");
    expect(await ev<number>(`window.__el.playbackRate`)).toBe(1.5);
  });
  test("a browser that cannot play Opus asks for the MP3", async () => {
    await open("sequence", 1280, false, "&noopus=1");
    await tap(".btn-voice");
    expect(await log()).toEqual(["play /audio/line.mp3?k=sequence&s=0"]);
  });
  test("static draws no button and asks for no audio; with no manifest there is no button either", async () => {
    await open("sequence", 1280, false, "&static=1");
    expect(await ev<boolean>(`!document.querySelector(".btn-voice")`)).toBe(true); expect(hits).toEqual([]);
    await open("animation", 1280, false, "&nomanifest=1");
    expect(await ev<boolean>(`!document.querySelector(".btn-voice")`)).toBe(true);
  });
  test("reduced motion draws no player, so no button and no audio", async () => {
    await page!.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    try {
      await open("animation", 1280, false);
      expect(await ev<boolean>(`!document.querySelector(".btn-voice")`)).toBe(true); expect(hits).toEqual([]);
    } finally { await page!.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] }); }
  });
  test("the choice is page-wide and kept: on in one part, the next load starts on", async () => {
    await open("sequence", 1280, false);
    await tap(".btn-voice");
    await page!.goto(`http://127.0.0.1:${server!.port}/?kind=sequence`); await page!.sleep(900);
    expect((await speaker())!.pressed).toBe("true");
    expect(hits.filter((h) => h.includes("sequence")).length).toBe(1); // loading the page again asked for nothing more
    await tap(".btn-voice");
    await page!.goto(`http://127.0.0.1:${server!.port}/?kind=sequence`); await page!.sleep(900);
    expect((await speaker())!.pressed).toBe("false");
  });
});

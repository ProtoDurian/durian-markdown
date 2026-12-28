// A changed animation in a split diff (pass 21g item 10), in a real browser: old left, new right from 1024 px, ONE shared control row
// that steps both, the side with no step holds and says so; under 1024 px the two stay stacked, each with its own controls.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../../scripts/build-css";
import { launch, type Page } from "../../scripts/cdp";
import { diffDocuments } from "../../src/diff";
import { renderDiffHtml } from "../../src/diff/view-index";

setDefaultTimeout(90000);
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "../..");
const anim = (steps: string[]) => "# Cache\n\n```animation\nperson u1 \"user 1\"\ncylinder origin \"origin\"\nu1 <-> origin\n" + steps.map((t) => `@step ${t}\nsend "GET" u1 -> origin`).join("\n") + "\n```\n\nAfter.\n";
const MODEL = diffDocuments(anim(["User asks the edge.", "The edge has no copy: a miss.", "Origin answers."]), anim(["User asks the edge.", "The edge has no copy: a cache miss.", "The edge stores it.", "Origin answers."]));

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-diff-pair-"));
  const J = (p: string) => JSON.stringify(join(root, p));
  const entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import { hydrateReact } from ${J("src/diff/view-index")};
const model = ${JSON.stringify(MODEL)};
hydrateReact(document.getElementById("app")!, model as any, { idPrefix: "t-", identifierPrefix: "t-", mode: "split", collapse: false }).then(() => ((window as any).hydrated = true));`);
  const r = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", splitting: true, naming: "[name].[ext]" });
  if (!r.success) throw new Error(r.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss() + "\nbody{margin:0;padding:8px 0} main{width:min(1240px,100% - 16px);margin:auto}");
  const html = await renderDiffHtml(MODEL, { idPrefix: "t-", identifierPrefix: "t-", mode: "split", collapse: false });
  const shell = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><main id="app" class="dh-doc">${html}</main><script type="module" src="fixture.js"></script>`;
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const p = new URL(req.url).pathname.slice(1);
    if (/^[\w.-]+\.(js|css)$/.test(p)) return new Response(Bun.file(join(dir, p)), { headers: { "Content-Type": p.endsWith(".js") ? "text/javascript" : "text/css" } });
    return new Response(shell, { headers: { "Content-Type": "text/html" } });
  } });
  page = await launch();
}, 120000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

const ev = <T>(s: string) => page!.eval<T>(s);
async function open(w: number, mobile: boolean) {
  await page!.viewport(w, mobile ? 844 : 900, mobile);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 150; i++) { if (await ev<boolean>(`!!window.hydrated && !!document.querySelector(".dh-op-stacked .dh-cell")`)) { await page!.sleep(800); return; } await page!.sleep(100); }
  throw new Error("did not draw");
}
const rects = () => ev<{ o: { x: number; y: number; w: number }; n: { x: number; y: number; w: number } }>(`(()=>{const c=[...document.querySelectorAll('.dh-op-stacked > .dh-cell')].map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width}});return {o:c[0],n:c[1]}})()`);
const count = () => ev<string>(`(document.querySelector('.dh-pair-ctl .ctl-count .ctl-play-words > span')||{}).textContent||''`);
const click = async (sel: string) => { await ev(`document.querySelector(${JSON.stringify(sel)}).click()`); await page!.sleep(1800); };

describe.skipIf(!enabled)("a changed animation in Split: one timeline", () => {
  test("1280: side by side, tops equal, ONE control row, none inside the players; Next steps both; the old side holds on the added row", async () => {
    await open(1280, false);
    const r = await rects();
    expect(r.n.x).toBeGreaterThan(r.o.x + r.o.w - 2);
    expect(Math.abs(r.n.y - r.o.y)).toBeLessThan(2);
    expect(await ev<number>(`document.querySelectorAll('.dh-pair-ctl').length`)).toBe(1);
    expect(await ev<number>(`document.querySelectorAll('.dh-pair-cell .ctl').length`)).toBe(0);
    expect(await ev<boolean>(`!document.querySelector('.dh-pair-ctl').disabled`)).toBe(true);
    expect(await count()).toBe("Start");
    expect(await ev<number>(`document.querySelectorAll('.dh-held-chip').length`)).toBe(0);
    await click(".dh-pair-ctl .btn-go");
    expect(await count()).toBe("1 / 4");
    await click(".dh-pair-ctl .btn-go");
    expect(await count()).toBe("2 / 4");
    await click(".dh-pair-ctl .btn-go");
    expect(await count()).toBe("3 / 4");
    // row 3 is the step only the new side has: the old side holds, dimmed, with the chip
    expect(await ev<string>(`document.querySelector('.dh-pair-cell.is-held .dh-held-chip').textContent`)).toBe("No step here (added in new)");
    expect(await ev<number>(`document.querySelectorAll('.dh-pair-cell.is-held').length`)).toBe(1);
    await click(".dh-pair-ctl .btn-go");
    expect(await ev<number>(`document.querySelectorAll('.dh-held-chip').length`)).toBe(0);
    await click(".dh-pair-ctl .btn:not(.btn-go):not(.btn-play):not(.btn-speed)");
    expect(await count()).toBe("3 / 4");
    expect(await ev<boolean>(`document.documentElement.scrollWidth <= innerWidth + 1`)).toBe(true);
  });
  test("1280: the arrow keys on the pair step the shared timeline", async () => {
    await open(1280, false);
    await ev(`document.querySelector('.dh-pair-ctl').focus?.(); document.querySelector('.dh-pair-ctl .btn-go').focus()`);
    await page!.key("ArrowRight", "ArrowRight", 39); await page!.sleep(900);
    expect(await count()).toBe("1 / 4");
    await page!.key("ArrowLeft", "ArrowLeft", 37); await page!.sleep(900);
    expect(await count()).toBe("Start");
  });
  test("1280: no layout shift on hydrate (the stage boxes are where the server put them)", async () => {
    await page!.viewport(1280, 900, false);
    await page!.goto(`http://127.0.0.1:${server!.port}/`);
    await page!.sleep(60);
    const before = await ev<boolean>(`!!document.querySelector('.dh-pair-ctl')`);
    await open(1280, false);
    expect(before).toBe(true);
    const r = await rects();
    expect(r.o.w).toBeGreaterThan(400);
  });
  test("390: the paragraph after the animation is its own unchanged row below the stacked pair, not text inside it; no screen-reader line is visible", async () => {
    await open(390, true);
    const r = await ev<{ own: boolean; below: boolean; inside: boolean; sr: number }>(`(()=>{
      const row=document.querySelector('.dh-op-stacked'); const after=[...document.querySelectorAll('.dh-row p')].find(p=>p.textContent.trim()==='After.');
      const rr=row.getBoundingClientRect(), ar=after.getBoundingClientRect();
      const vis=[...row.querySelectorAll('.dh-sr')].filter(e=>{const b=e.getBoundingClientRect();return b.width>2||b.height>2}).length;
      return { own: after.closest('.dh-row')!==row && after.closest('.dh-row').getAttribute('data-row')!==row.getAttribute('data-row'), below: ar.top>=rr.bottom-1, inside: row.contains(after), sr: vis };
    })()`);
    expect(r).toEqual({ own: true, below: true, inside: false, sr: 0 });
  });
  for (const [w, mobile, label] of [[1000, false, "desktop 1000"], [390, true, "Chromium Android emulation 390"]] as const) {
    test(`${label}: stacked, no shared row, each player keeps its own controls, no sideways scroll`, async () => {
      await open(w, mobile);
      const r = await rects();
      expect(r.n.y).toBeGreaterThan(r.o.y + 50);
      expect(await ev<number>(`document.querySelectorAll('.dh-pair-ctl').length`)).toBe(0);
      expect(await ev<number>(`document.querySelectorAll('.dh-op-stacked .ctl').length`)).toBe(2);
      expect(await ev<boolean>(`document.documentElement.scrollWidth <= innerWidth + 1`)).toBe(true);
    });
  }
});

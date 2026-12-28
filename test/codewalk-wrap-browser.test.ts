// A code walk on a phone, highlighted code drawn live: a long line wraps, nothing is read by scrolling sideways, the number
// stays at the line's top, the box has one height for every step and holds the whole step. On a laptop nothing wraps.
// DH_SHOTS=<dir> writes a picture of every step at 360 px, for a look.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { check, parse } from "../src/index";
import { highlight } from "../src/server";
import { codewalkProps } from "../src/react/codewalk";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "..");
const MD = `# Walks

\`\`\`codewalk
@file src/booking.ts
import { price, reserve, type Booking } from "./price";

// Saves the booking first, so that a crash while the price is reserved can never lose the order of the customer.
export async function book(input: Booking, now = new Date()): Promise<{ id: string; total: number }> {
  const total = price(input.nights, input.guests, { season: seasonOf(now), currency: "eur" });
  const id = await save({ ...input, total, state: "reserved", createdAt: now.toISOString() });
  await reserve(id, total);
  return { id, total };
}
@step src/booking.ts#L3-L5 focus=5
The price is worked out first.
@step src/booking.ts#L4-L9 focus=6 mark=7
Then the booking is saved, and only then reserved.
\`\`\`

\`\`\`codewalk animate=on
@file src/a.ts
export async function start(config: Config) {
  const server = createServer(handler);
}
@file src/b.ts
export async function start(config: Config) {
  // The server listens on every interface, because the container's own address is not known here.
  const server = createServer(handler, { host: config.host ?? "0.0.0.0", port: config.port ?? 8080 });
}
@step src/a.ts focus=2
The server starts.
@step src/b.ts focus=2-3
It listens on every interface.
\`\`\`
`;
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  const doc = await highlight(parse(MD, { path: "walks.dh.md" }));
  expect(check(doc).filter((p) => p.level === "error")).toEqual([]);
  dir = mkdtempSync(join(tmpdir(), "dh-codewalk-wrap-"));
  const J = (p: string) => JSON.stringify(join(root, p)), entry = join(dir, "fixture.ts");
  writeFileSync(entry, `import React from ${J("node_modules/react")}; import { createRoot } from ${J("node_modules/react-dom/client")}; import { DhDocument } from ${J("src/react/index")};
createRoot(document.getElementById("app")).render(React.createElement(DhDocument, { doc: ${JSON.stringify(doc)} }));`);
  const built = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", naming: "[name].[ext]" });
  if (!built.success) throw new Error(built.logs.join("\n"));
  writeFileSync(join(dir, "styles.css"), buildCss());
  // ?host: a host page that wraps code with a hanging indent of its own (as one of ours did)
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const u = new URL(req.url), name = u.pathname.slice(1);
    if (name === "fixture.js" || name === "styles.css") return new Response(Bun.file(join(dir, name)));
    const host = u.searchParams.has("host") ? "<style>.dh-doc .ch-pre{white-space:pre-wrap}.dh-doc .ch-pre>div>div{padding-left:2ch;text-indent:-2ch}</style>" : "";
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css">${host}<body style="margin:0"><main id="app" style="padding:0 16px"></main><script type="module" src="fixture.js"></script>`, { headers: { "content-type": "text/html" } });
  } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

async function load(width: number, query = "") {
  await page!.viewport(width, 900, width <= 640);
  await page!.goto(`http://127.0.0.1:${server!.port}/${query}`);
  for (let i = 0; i < 80; i++) { if (await page!.eval<boolean>(`document.querySelectorAll('.cw .ch-code').length > 5 && document.fonts.status === 'loaded'`)) return; await page!.sleep(50); }
  throw new Error("the code walks did not draw");
}
interface Line { text: string; rows: number; numberTop: number; codeTop: number; firstLeft: number; nextLeft: number; indent: number }
interface State { height: number; sideways: number; hidden: number; lines: Line[]; pageOver: boolean; indents: string[] }
/** walk w as the reader sees it: each line's rows (from the text's own boxes), where its first and next rows start, and its number */
const state = (w: number) => page!.eval<State>(`(() => {
  const pre = document.querySelectorAll('.cw')[${w}].querySelector('.ch-pre');
  const lines = [...pre.querySelectorAll('.ch-row:not(.ch-fold-row)')].map((row) => {
    const code = row.querySelector('.ch-code'), rects = [];
    const walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) for (let i = 0; i < n.length; i++) { if (/\\s/.test(n.data[i])) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getBoundingClientRect(); rects.push([Math.round(b.top), b.left]); }
    const tops = [...new Set(rects.map((r) => r[0]))].sort((a, b) => a - b), left = (t) => Math.min(...rects.filter((r) => r[0] === t).map((r) => r[1]));
    const num = document.createRange(); num.selectNodeContents(row.querySelector('.ch-ln'));
    return { text: code.textContent, rows: tops.length, numberTop: num.getBoundingClientRect().top, codeTop: tops[0] ?? 0, firstLeft: tops.length ? left(tops[0]) : 0, nextLeft: tops.length > 1 ? Math.min(...tops.slice(1).map(left)) : 0, indent: code.textContent.match(/^ */)[0].length };
  });
  return { height: pre.getBoundingClientRect().height, sideways: pre.scrollWidth - pre.clientWidth, hidden: pre.scrollHeight - pre.clientHeight, lines, pageOver: document.documentElement.scrollWidth > innerWidth, indents: [...new Set([...pre.querySelectorAll('.ch-code span')].map((s) => getComputedStyle(s).textIndent))] };
})()`);
const next = async (w: number) => { await page!.eval(`document.querySelectorAll('.cw')[${w}].querySelector('.btn-go').click()`); await page!.sleep(900); };
async function shot(name: string) {
  if (!process.env.DH_SHOTS) return;
  const r = await page!.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: 360, height: await page!.eval<number>("document.documentElement.scrollHeight"), scale: 2 } }) as { data: string };
  await Bun.write(join(process.env.DH_SHOTS, name), Buffer.from(r.data, "base64"));
}

test("the box's rows on a phone count the wrapped rows of the fullest step, never past 24", () => {
  const walk = (body: string) => codewalkProps(parse(body).blocks.find((b) => b.type === "codewalk") as Parameters<typeof codewalkProps>[0]);
  const file = (lines: string[]) => `\`\`\`codewalk\n@file a.ts\n${lines.join("\n")}\n@step a.ts focus=1\nOne.\n\`\`\`\n`;
  expect(walk(file(["a", "b"])).phoneRows).toBe(6);
  expect(walk(file(Array(8).fill("x".repeat(34)))).phoneRows).toBe(8);
  expect(walk(file(Array(8).fill("x".repeat(35)))).phoneRows).toBe(16);
  expect(walk(file(Array(8).fill("x".repeat(35)))).rows).toBe(8);
  expect(walk(file(Array(19).fill("x".repeat(90)))).phoneRows).toBe(24);
});

describe.skipIf(!enabled)("a code walk's long lines", () => {
  for (const [label, query] of [["", ""], [", on a host with a hanging indent of its own", "?host"]] as const) for (const width of [390, 360]) test(`${width} px${label}: they wrap, the number stays at the top, every step fits one height`, async () => {
    await load(width, query);
    for (const w of [0, 1]) {
      const heights: number[] = [];
      for (let k = 0; k < 2; k++) {
        const s = await state(w), at = `walk ${w + 1} step ${k + 1}`;
        heights.push(s.height);
        expect(s.sideways, at).toBeLessThanOrEqual(0);
        expect(s.pageOver, at).toBe(false);
        expect(s.hidden, `${at}: the whole step is in view`).toBeLessThanOrEqual(1);
        expect(s.indents, at).toEqual(["0px"]);
        if (w === 0 || k === 1) expect(Math.max(...s.lines.map((l) => l.rows)), at).toBeGreaterThan(2);
        for (const l of s.lines.filter((x) => x.text.trim())) {
          expect(Math.abs(l.numberTop - l.codeTop), `${at}: ${l.text}`).toBeLessThan(3);
          // the next rows start 2 characters in from where a line with no indent starts
          if (l.rows > 1) expect(Math.abs(l.nextLeft - (l.firstLeft + (2 - l.indent) * 7.8)), `${at}: ${l.text}`).toBeLessThan(4);
        }
        await shot(`walk-${width}${query ? "-host" : ""}-${w + 1}-${k + 1}.png`);
        if (k === 0) await next(w);
      }
      expect(heights[0], `walk ${w + 1}: one height`).toBe(heights[1]);
    }
  }, 60000);
  test("1280 px: a line stays one row", async () => {
    await load(1280);
    for (const w of [0, 1]) { await next(w); for (const l of (await state(w)).lines) expect(l.rows, l.text).toBeLessThanOrEqual(1); }
  }, 60000);
});

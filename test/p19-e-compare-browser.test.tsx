// Pass 19, lane e, in a real browser: on a phone the comparison starts on ONE option when all the columns would not fit; the
// All | One switch uses the short words and looks unlike the option chips; the chips are ONE row that slides sideways with a fade
// where more is hidden; All brings the full matrix back; a legend names every symbol. On a laptop: all columns, no switch, the legend.
// Real browser; skipped when google-chrome is missing, or DH_CDP_TEST=0.
import React from "react";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { renderToString } from "react-dom/server";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { documentJson } from "../src/react/hydrate";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = resolve(import.meta.dir, "..");
const MD = `# Lane e

\`\`\`compare title="Which queue?" winner=on pick=Kafka
options: Redis Streams [c1], Kafka [c2], SQS [c3], RabbitMQ [c4], NATS JetStream [c5], Pulsar [c6]
Ordering: yes, yes, partial (FIFO queues only), yes, yes, yes
Runs itself: no, no, yes, no, no, no
Throughput: 3, 5, 3, 3, 4, 5 (score 1-5)
Cost at our size: good, bad, good, warn, good, bad
\`\`\`

\`\`\`compare title="Plain words"
options: Own servers, Static host
Set-up time: a week, an hour
Search: warn (add one), good
\`\`\`

\`\`\`compare title="Pinned" view=single
options: Alpha, Beta
Speed: fast, slow
Price: low, high
\`\`\`

:::columns #cols
\`\`\`compare title="In a column"
options: Redis Streams, Kafka, SQS, RabbitMQ, NATS JetStream, Pulsar
Ordering: yes, yes, partial, yes, yes, yes
Runs itself: no, no, yes, no, no, no
\`\`\`
---
A second column of plain words, beside the comparison.
:::
`;

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-p19e-"));
  const doc = parse(MD, { path: "p.dh.md" });
  const built = await Bun.build({ entrypoints: [join(root, "example/client.tsx")], outdir: dir, target: "browser", format: "esm", splitting: true, minify: true, naming: { entry: "[name].[ext]", chunk: "[name]-[hash].[ext]", asset: "[name]-[hash].[ext]" } });
  if (!built.success) throw new Error("the client bundle was not built");
  const css = buildCss() + readFileSync(join(root, "example/site.css"), "utf8");
  const body = renderToString(React.createElement(DhDocument, { doc }));
  const html = `<!doctype html><html class="fonts-ready"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><script type="module" src="/client.js"></script></head><body><main class="ex-main"><div id="dh-root">${body}</div></main><script type="application/json" id="dh-doc">${documentJson(doc)}</script></body></html>`;
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/") return new Response(html, { headers: { "content-type": "text/html" } });
    if (path === "/style.css") return new Response(css, { headers: { "content-type": "text/css" } });
    if (path.startsWith("/fonts/") && /^[a-z0-9-]+\.woff2$/.test(path.slice(7))) return new Response(Bun.file(join(root, "example", path.slice(1))), { headers: { "content-type": "font/woff2" } });
    const f = Bun.file(join(dir, path.slice(1)));
    return f.size ? new Response(f, { headers: { "content-type": "text/javascript" } }) : new Response(null, { status: 404 });
  } });
  page = await launch();
}, 120_000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

/** wait until the first comparison is live (React has attached), then read it */
async function open(w: number) {
  const p = page!;
  await p.viewport(w, 844, w < 600); await p.dark(false);
  await p.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 60; i++) { if (await p.eval<boolean>(`(() => { const e = document.querySelector(".cmp"); return !!e && Object.keys(e).some((k) => k.startsWith("__react")); })()`)) break; await p.sleep(250); }
  await p.sleep(500);
}
const read = (nth: number) => `(() => { const c = document.querySelectorAll(".cmp")[${nth}]; const r = (e) => e.getBoundingClientRect();
  /* p21k: the controls are always in the HTML (CSS hides what the width does not need): one that takes no room is not there for the reader */ const vis = (e) => (e && r(e.closest(".cmp-ctls")).height > 0 && (!e.closest(".cmp-tabs-hold") || r(e.closest(".cmp-tabs-hold")).height > 0) ? e : null);
  const sw = vis(c.querySelector(".cmp-switch")), tabs = vis(c.querySelector(".cmp-tabs")), chips = tabs ? [...tabs.querySelectorAll("button")] : [];
  const cs = (e, p) => getComputedStyle(e)[p];
  return { view: c.getAttribute("data-view"), switchText: sw ? [...sw.querySelectorAll("button")].map((b) => b.textContent) : null, pressed: sw ? [...sw.querySelectorAll("button")].map((b) => b.getAttribute("aria-pressed")) : null,
    cols: c.querySelectorAll("thead th.cmp-opt").length, oneRow: chips.length > 0 && new Set(chips.map((b) => Math.round(r(b).top))).size === 1,
    separateRows: !!(sw && tabs) && r(tabs).top >= r(sw).bottom,
    tabsScrolls: tabs ? tabs.scrollWidth > tabs.clientWidth + 2 : null, more: tabs ? tabs.getAttribute("data-more") : null, overflowX: tabs ? cs(tabs, "overflowX") : null, wrap: tabs ? cs(tabs, "flexWrap") : null,
    switchRadius: sw ? cs(sw, "borderTopLeftRadius") : null, chipRadius: chips[0] ? cs(chips[0], "borderTopLeftRadius") : null,
    legend: [...c.querySelectorAll(".cmp-legend li")].map((l) => l.lastElementChild.textContent), pageScrollsX: document.documentElement.scrollWidth > document.documentElement.clientWidth }; })()`;
type Seen = { view: string; switchText: string[] | null; pressed: string[] | null; cols: number; oneRow: boolean; separateRows: boolean; tabsScrolls: boolean | null; more: string | null; overflowX: string | null; wrap: string | null; switchRadius: string | null; chipRadius: string | null; legend: string[]; pageScrollsX: boolean };

describe.skipIf(!withBrowser)("pass 19, lane e: the comparison in a browser", () => {
  test("390 px: six options do not fit, so it starts on One; the switch says All and One; the chips are one row that slides sideways with a fade", async () => {
    await open(390);
    const s = await page!.eval<Seen>(read(0));
    expect(s.view).toBe("single");
    expect(s.switchText).toEqual(["All", "One"]);
    expect(s.pressed).toEqual(["false", "true"]);
    expect(s.cols).toBe(1);
    expect(s.oneRow).toBe(true);
    expect(s.separateRows).toBe(true);
    expect(s.wrap).toBe("nowrap");
    expect(s.overflowX).toBe("auto");
    expect(s.tabsScrolls).toBe(true);
    expect(["r", "lr"]).toContain(s.more as string);   // the pick (Kafka) is centred, so more may be hidden on both sides
    expect(s.switchRadius).toBe(s.chipRadius);   // pass 21j: the switch is the same round sliding pill as every other two-way switch (it was a squared control)
    expect(s.pageScrollsX).toBe(false);
  });
  test("390 px: All brings every column back (scrolling inside its box) and takes the chips away; One goes back", async () => {
    await open(390);
    const p = page!;
    await p.eval(`document.querySelectorAll(".cmp")[0].querySelector(".cmp-switch button").click()`); await p.sleep(300);
    const all = await p.eval<Seen>(read(0));
    expect(all.view).toBe("table"); expect(all.cols).toBe(6); expect(all.oneRow).toBe(false); expect(all.pressed).toEqual(["true", "false"]);
    await p.eval(`document.querySelectorAll(".cmp")[0].querySelectorAll(".cmp-switch button")[1].click()`); await p.sleep(300);
    expect((await p.eval<Seen>(read(0))).view).toBe("single");
  });
  test("390 px: a chip picks the option; the chosen chip is scrolled into view; the page does not move sideways", async () => {
    await open(390);
    const p = page!;
    await p.eval(`(() => { const t = document.querySelector(".cmp-tabs"); [...t.querySelectorAll("button")].at(-1).click(); })()`); await p.sleep(900);
    const r = await p.eval<{ name: string; inView: boolean }>(`(() => { const c = document.querySelector(".cmp"), t = c.querySelector(".cmp-tabs"), b = t.querySelector('[aria-pressed="true"]'); const tr = t.getBoundingClientRect(), br = b.getBoundingClientRect(); return { name: c.querySelector("thead th.cmp-opt .cmp-opt-name").textContent, inView: br.left >= tr.left - 1 && br.right <= tr.right + 1 }; })()`);
    expect(r.name).toBe("Pulsar"); expect(r.inView).toBe(true);
  });
  test("390 px: two options with a short table that fits stay on All (no needless collapse); a view=single fence is kept", async () => {
    await open(390);
    const s = await page!.eval<Seen>(read(1));
    expect(s.view).toBe("table");                    // the short table fits: no needless collapse
    expect(s.cols).toBe(2);
    expect(s.switchText).toEqual(["All", "One"]);   // two options: the switch is offered too
    // S4: the fence that says view=single stays single on a narrow stage, whatever fits (before: this test only checked cols > 0)
    const pinned = await page!.eval<Seen>(read(2));
    expect(pinned.view).toBe("single"); expect(pinned.cols).toBe(1); expect(pinned.pressed).toEqual(["false", "true"]);
    await open(1280);
    expect((await page!.eval<Seen>(read(2))).view).toBe("table");     // wide: single applies to a narrow stage only
  });
  test("M8: phone option chips draw at 32 px with separate 44 px touch targets; the switch buttons are 44 px themselves", async () => {
    await open(390);
    const hs = await page!.eval<{ t: string; h: number; hit: number }[]>(`[...document.querySelectorAll(".cmp")[0].querySelectorAll(".cmp-switch button, .cmp-tabs button")].map((b) => ({ t: b.textContent, h: b.getBoundingClientRect().height, hit: parseFloat(getComputedStyle(b, '::after').height) }))`);
    expect(hs.length).toBe(8);   // All, One, and six chips
    for (const [i, x] of hs.entries()) { expect(x.h, x.t).toBe(i < 2 ? 44 : 32); expect(x.hit).toBeGreaterThanOrEqual(44); }   // pass 21j: the first two are the All / One switch (one sliding pill, 44 px on touch)
  });
  test("S20: a mouse wheel slides the chip row of a narrow stage (a comparison in a column on a laptop); at the start the page scrolls", async () => {
    await open(1280);
    const p = page!;
    const st = await p.eval<{ view: string; tabsScrolls: boolean; narrowBox: number }>(`(() => { const c = document.querySelectorAll(".cmp")[3], t = c.querySelector(".cmp-tabs"); return { view: c.getAttribute("data-view"), tabsScrolls: !!t && t.scrollWidth > t.clientWidth + 2, narrowBox: c.getBoundingClientRect().width }; })()`);
    expect(st.view).toBe("single"); expect(st.tabsScrolls).toBe(true); expect(st.narrowBox).toBeLessThan(560);
    await p.eval(`(() => { const t = document.querySelectorAll(".cmp")[3].querySelector(".cmp-tabs"); t.scrollIntoView({ block: "center" }); t.scrollLeft = 0; })()`); await p.sleep(400);
    const box = await p.eval<{ x: number; y: number }>(`(() => { const r = document.querySelectorAll(".cmp")[3].querySelector(".cmp-tabs").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    const y0 = await p.eval<number>(`scrollY`), x0 = await p.eval<number>(`document.querySelectorAll(".cmp")[3].querySelector(".cmp-tabs").scrollLeft`);
    await p.wheel(box.x, box.y, 0, 120, 0); await p.sleep(200);
    const after = await p.eval<{ x: number; y: number }>(`({ x: document.querySelectorAll(".cmp")[3].querySelector(".cmp-tabs").scrollLeft, y: scrollY })`);
    expect(after.x).toBeGreaterThan(x0 + 50); expect(after.y).toBe(y0);
    // at the start, a wheel up has nothing to slide: it is the page's again
    await p.eval(`(() => { const t = document.querySelectorAll(".cmp")[3].querySelector(".cmp-tabs"); t.scrollLeft = 0; })()`); await p.sleep(200);
    await p.wheel(box.x, box.y, 0, -120, 0); await p.sleep(300);
    expect(await p.eval<number>(`scrollY`)).toBeLessThan(y0);
  });
  test("the legend names the symbols used: tick, half, cross, star, bar, note", async () => {
    await open(390);
    const s = await page!.eval<Seen>(read(0));
    expect(s.legend).toEqual(["Yes", "Partial", "No", "Best in this row", "Bar: the number", "Note: tap or hover"]);
  });
  test("1280 px (a laptop): every option is a column, there is no switch, the legend shows", async () => {
    await open(1280);
    const s = await page!.eval<Seen>(read(0));
    expect(s.view).toBe("table"); expect(s.cols).toBe(6); expect(s.switchText).toBeNull(); expect(s.legend.length).toBe(6);
    expect(s.pageScrollsX).toBe(false);
  });
});

// Pass 18, lane a2 (follow-ups to lane a), in a real browser: the parcel ends at the recipient, the gantt's Month is a month view,
// the weather's rain numbers keep 4.5:1 off the fill, the choropleth's light ramp has a quiet low end (3:1 against sea and land).
// The page is the example site's own client bundle on the server's HTML, so the parts hydrate.
// Real browser; skipped when google-chrome is not installed, or with DH_CDP_TEST=0.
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
const MD = `---
format: 12
---
# Lane a2

\`\`\`animation
title: A parcel's trip | ends at the recipient
layout: graph
role sender c1: the sender
role depot c2: the depot
role road c3: the road
role door c4: the recipient
sender s [person]: sender
depot hub [box]: depot
depot shelf [queue] title="shelf"
road van [box]: van
door r [person]: recipient
sender p [token]: parcel
s -> hub: drop off
hub -> van: load
van -> r: deliver
hide p
hide van
hide r
@step show: The parcel appears at the sender.
show p
p at s
@step at: It moves to the depot.
p at hub
@step in: It goes onto the shelf.
p in shelf
@step show: The van comes.
show van
@step then: One hop after the other, in beats.
hub -> van: load
then
p at van
@step at: The van drives to the recipient, and the parcel arrives with it.
show r
van -> r: deliver
p at r
@step hide: The van leaves.
hide van
\`\`\`

\`\`\`gantt title="Release 2.0" today=2026-12-09
section Build
design "Design" 2026-12-01 .. 2026-12-04 done
api "API" after design 8d 60%
section Ship
beta "Beta" after api 3d [warn]
launch "Launch" milestone after beta
\`\`\`

\`\`\`weather place="San Francisco" unit=c tz=America/Los_Angeles
2026-11-22 sun 18/11 rain=0% wind=12km/h pressure=1021hPa
2026-11-23 partly 16/10 rain=10% wind=15km/h pressure=1018hPa
2026-11-24 rain 14/9 rain=80% wind=30km/h pressure=1004hPa
2026-11-25 rain 13/9 rain=95% wind=30km/h pressure=1004hPa
2026-11-26 cloud 15/9 rain=30% wind=10km/h pressure=1010hPa
\`\`\`

\`\`\`map title="Sign-ups" unit="sign-ups"
fill US 4200
fill IN 3800
fill DE 1900
fill BR 1300
fill JP 950
fill NG 800
fill AU 750
fill ZA 400
fill AR 300
fill NO 60
\`\`\`
`;
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-p18a2-"));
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

const open = async (w: number, dark = false) => {
  const p = page!;
  await p.viewport(w, w < 600 ? 844 : 900, w < 600);
  await p.dark(dark);
  await p.goto(`http://127.0.0.1:${server!.port}/`);
  await p.sleep(1500);
};

const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const cr = (a: number[], b: number[]) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const RGB = `const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgb = (css) => { c.clearRect(0, 0, 1, 1); c.fillStyle = "#000"; c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
  const tok = (n, host) => { const e = document.createElement("i"); e.style.color = "var(" + n + ")"; host.append(e); const v = rgb(getComputedStyle(e).color); e.remove(); return v; };`;

describe.skipIf(!withBrowser)("pass 18, lane a2, in a browser", () => {
  for (const w of [390, 1280]) test(`animation: the parcel is on the van, then ends at the recipient, and the deliver label stays (${w})`, async () => {
    await open(w);
    const r = await page!.eval<{ van: any; end: any; label: boolean }>(`new Promise(async (res) => {
      const fig = document.querySelector("figure.part-animation") || document.querySelector("figure.part"); fig.scrollIntoView({ block: "center" });
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const rect = (re) => { const e = [...fig.querySelectorAll("text, .scn-chip-t")].find((t) => re.test(t.textContent)); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const go = fig.querySelector("button.btn-go");
      for (let k = 0; k < 4; k++) { go.click(); await wait(500); } // from the start to the fourth step
      go.click(); await wait(3500);
      const van = { parcel: rect(/^parcel$/), van: rect(/^van$/) };
      go.click(); await wait(3500);
      const end = { parcel: rect(/^parcel$/), recipient: rect(/^recipient$/) };
      const label = [...fig.querySelectorAll("text")].some((t) => /deliver/.test(t.textContent)); // the road to the recipient is labelled while the van is there
      go.click(); await wait(3000);
      const end2 = { parcel: rect(/^parcel$/), recipient: rect(/^recipient$/) };
      res({ van, end: { ...end, parcel2: end2.parcel, recipient2: end2.recipient }, label });
    })`);
    expect(r.van.parcel && r.van.van).toBeTruthy();
    expect(Math.abs(r.van.parcel.x - r.van.van.x)).toBeLessThan(90); expect(Math.abs(r.van.parcel.y - r.van.van.y)).toBeLessThan(90); // on the van
    expect(r.end.parcel && r.end.recipient).toBeTruthy();
    expect(Math.abs(r.end.parcel.x - r.end.recipient.x)).toBeLessThan(90); expect(Math.abs(r.end.parcel.y - r.end.recipient.y)).toBeLessThan(90); // at the recipient
    expect(r.end.parcel2 && r.end.recipient2).toBeTruthy(); // still there on the last step
    expect(Math.abs(r.end.parcel2.y - r.end.recipient2.y)).toBeLessThan(90);
    expect(r.label).toBe(true);
  }, 90_000);

  for (const w of [390, 1280]) test(`gantt: Month names the months and draws the weeks as light lines; Week keeps its dated ticks (${w})`, async () => {
    await open(w);
    const r = await page!.eval<{ week: string[]; month: string[]; minor: number; gaps: number[]; weekMinor: number }>(`new Promise((res) => {
      const fig = document.querySelector("figure.part-gantt"); fig.scrollIntoView({ block: "center" });
      const pick = (name) => [...fig.querySelectorAll("button")].find((b) => b.textContent === name).click();
      const ticks = () => [...fig.querySelectorAll(".gt-tick")].map((e) => e.textContent);
      pick("Week"); setTimeout(() => { const week = ticks(), weekMinor = fig.querySelectorAll(".gt-minor").length; pick("Month"); setTimeout(() => {
        const t = [...fig.querySelectorAll(".gt-tick")].map((e) => e.getBoundingClientRect()).sort((a, b) => a.left - b.left);
        res({ week, weekMinor, month: ticks(), minor: fig.querySelectorAll(".gt-minor").length, gaps: t.slice(1).map((b, i) => b.left - t[i].right) }); }, 400); }, 400);
    })`);
    expect(r.week.some((t) => /^[A-Z][a-z]{2} \d+$/.test(t))).toBe(true); // "Dec 7"
    expect(r.weekMinor).toBe(0);
    expect(r.month.some((t) => /^Dec$/.test(t))).toBe(true); // a month name, not a dated week
    expect(r.month.every((t) => /^([A-Z][a-z]{2}( \d{4})?|\d{1,2})$/.test(t))).toBe(true); // month names, and small day numbers on the week lines
    expect(r.minor).toBeGreaterThan(0);
    for (const g of r.gaps) expect(g).toBeGreaterThan(6);
  }, 60_000);

  for (const dark of [false, true]) test(`weather (${dark ? "dark" : "light"}): every rain number is 4.5:1 or better against the card and does not sit on the fill`, async () => {
    await open(390, dark);
    const r = await page!.eval<{ card: number[]; items: { ink: number[]; onFill: boolean; text: string }[] }>(`(() => {
      ${RGB}
      const wx = document.querySelector("figure.part-weather");
      const items = [...wx.querySelectorAll(".wx-rain")].map((g) => { const em = g.querySelector("em"), fill = g.querySelector("i").getBoundingClientRect(), b = em.getBoundingClientRect();
        const bg = rgb(getComputedStyle(g.closest(".wx-day")).backgroundColor);
        return { text: em.textContent, ink: rgb(getComputedStyle(em).color), bg, onFill: fill.height > 0 && b.bottom > fill.top && b.top < fill.bottom && b.right > fill.left && b.left < fill.right }; });
      return { card: tok("--surface-2", wx), items };})()`);
    expect(r.items.length).toBe(5);
    for (const it of r.items as any[]) { expect(cr(it.ink, it.bg)).toBeGreaterThanOrEqual(4.5); expect(it.onFill).toBe(false); }
  }, 60_000);

  for (const dark of [false, true]) test(`map (${dark ? "dark" : "light"}): every band is 3:1 or better against the sea and the land, and the low end is quieter than the high end`, async () => {
    await open(390, dark);
    const r = await page!.eval<{ land: number[]; sea: number[]; fills: number[][] }>(`(() => {
      ${RGB}
      const m = document.querySelector("figure.part-map");
      return { land: tok("--map-land", m), sea: tok("--map-ocean", m), fills: [...m.querySelectorAll(".map-region.is-filled")].map((e) => rgb(getComputedStyle(e).fill)) };})()`);
    expect(r.fills.length).toBe(10);
    for (const f of r.fills) { expect(cr(f, r.land)).toBeGreaterThanOrEqual(3); expect(cr(f, r.sea)).toBeGreaterThanOrEqual(3); }
    const chroma = (c: number[]) => Math.max(...c) - Math.min(...c);
    const byLum = [...r.fills].sort((a, b) => lum(a) - lum(b));
    if (!dark) {
      // light: the lowest value (60) is the lightest, quietest fill; the highest is the darkest and the most coloured; the spread is wide
      const lo = byLum[byLum.length - 1], hi = byLum[0];
      expect(chroma(lo)).toBeLessThan(chroma(hi));
      expect(cr(lo, hi)).toBeGreaterThanOrEqual(2.3);
      expect(chroma(lo)).toBeLessThan(60); // a quiet colour, not a strong orange
    }
    expect(new Set(r.fills.map((c) => c.join())).size).toBe(10); // ten values, ten colours
  }, 60_000);
});

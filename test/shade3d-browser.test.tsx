// B20 (pass 19), proved on the drawing: the 3D stage paints each box's faces by where the light falls. test/shade3d.test.ts checks the
// maths of faceColours(); this one opens a real 3D animation in Chrome, light and dark, and reads the six colours the box's
// materials really have (the stage's test hook, dh3corners), so a stage that stopped using shade3d would fail here. Needs WebGL
// (software GL is enough). Real browser; skipped when google-chrome is missing, or DH_CDP_TEST=0.
import React from "react";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { renderToString } from "react-dom/server";
import { Color } from "three";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { documentJson } from "../src/react/hydrate";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";
import { lightness } from "../src/ui/shade3d";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = resolve(import.meta.dir, "..");
const MD = `# Faces

\`\`\`animation 3d only
box a "Alpha"
box b "Beta"
a --> b "go"
\`\`\`
`;
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-shade3d-"));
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

type Thing = { id: string; cont?: boolean; faces: string[] | null };
async function faces(dark: boolean): Promise<Thing[]> {
  const p = page!;
  await p.viewport(1280, 900, false); await p.dark(dark);
  await p.goto(`http://127.0.0.1:${server!.port}/`);
  for (let i = 0; i < 80; i++) { if (await p.eval<boolean>(`!!document.querySelector(".scn-mode, .scn3")`)) break; await p.sleep(250); }
  if (!(await p.eval<boolean>(`!!document.querySelector(".scn3")`))) await p.eval(`document.querySelector(".scn-mode").click()`);
  for (let i = 0; i < 80; i++) { await p.sleep(250); if (await p.eval<boolean>(`!!document.querySelector(".scn3-canvas") && !document.querySelector(".scn3-loading")`)) break; }
  for (let i = 0; i < 40; i++) { if (await p.eval<boolean>(`!!document.querySelector(".scn3")?.dh3corners?.(true)?.things?.length`)) break; await p.sleep(250); }
  await p.sleep(1500);
  return p.eval<Thing[]>(`document.querySelector(".scn3").dh3corners(true).things.map((t) => ({ id: t.id, cont: t.cont, faces: t.faces }))`);
}

describe.skipIf(!withBrowser)("B20: the faces the 3D stage really paints", () => {
  for (const dark of [false, true]) test(`${dark ? "dark" : "light"}: a box has its six faces shaded apart, in the order the light implies`, async () => {
    const things = await faces(dark);
    const box = things.find((t) => t.id === "a" && t.faces);
    expect(box, JSON.stringify(things)).toBeTruthy();
    expect(box!.faces!.length).toBe(6);
    const [right, left, top, bottom, front, back] = box!.faces!.map((h) => new Color(h));
    const L = (c: Color) => lightness(c);
    // the four faces a reader sees are four different colours, at least 4 L* apart (the old paint: the sides were one colour)
    for (const [a, b, name] of [[top, front, "top/front"], [front, left, "front/left"], [left, right, "left/right"]] as [Color, Color, string][]) expect(Math.abs(L(a) - L(b)), `${dark ? "dark" : "light"} ${name}`).toBeGreaterThanOrEqual(4.2);
    // the light comes from above on the light theme (top lightest, then front, left, right); the dark theme steps the other way (shade3d.test.ts)
    if (dark) { expect(L(front)).toBeGreaterThan(L(top)); expect(L(left)).toBeGreaterThan(L(front)); expect(L(right)).toBeGreaterThan(L(left)); }
    else { expect(L(top)).toBeGreaterThanOrEqual(L(front)); expect(L(front)).toBeGreaterThan(L(left)); expect(L(left)).toBeGreaterThan(L(right)); }
    // the back of the box is not one of the four it shows: it keeps the right's colour, the bottom its own
    expect(back.getHex()).toBe(right.getHex()); expect(bottom.getHex()).not.toBe(top.getHex());
  }, 120_000);
});

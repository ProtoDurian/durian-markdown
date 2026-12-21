// pass 21g TYPE: the page probes the face it really draws against the width table (probeScale), so charts plan their words for the wrong face too.
// Two promises: (1) with the data face loaded the scale is exactly 1, so nothing moves when the font arrives; (2) the server render and the first client render are the same
// (the probe only runs after hydration), whatever scale another chart on the page has probed. Chrome only (real input through scripts/cdp), like the funnel browser test.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { launch, type Page } from "../scripts/cdp";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { getFaceScale, setFaceScale } from "../src/engine/charts/data-type";
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = join(import.meta.dir, "..");
let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-probe-"));
  const entry = join(dir, "probe.ts");
  writeFileSync(entry, `import {probeScale} from ${JSON.stringify(join(root, "src/engine/charts/data-type"))}; (window as any).probeScale = probeScale;`);
  const r = await Bun.build({ entrypoints: [entry], outdir: dir, target: "browser", naming: "[name].[ext]" });
  if (!r.success) throw new Error(r.logs.join("\n"));
  const font = readFileSync(join(root, "example/fonts/inter-var-latin.woff2")), wide = readFileSync(join(root, "example/fonts/poppins-400-latin.woff2"));
  writeFileSync(join(dir, "index.html"), `<!doctype html><style>@font-face { font-family: "DMD Data"; font-style: normal; font-weight: 100 900; src: url("inter.woff2") format("woff2"); }
    @font-face { font-family: "Wide Test"; font-weight: 100 900; src: url("wide.woff2") format("woff2"); }
    #a { font-family: "DMD Data", system-ui, sans-serif; } #b { font-family: "Wide Test", sans-serif; }</style>
    <p id="a">Opened the sign-up page Created an account 19,600</p><p id="b">Opened the sign-up page</p><script src="probe.js"></script>`);
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) { const n = new URL(req.url).pathname.slice(1) || "index.html"; if (n === "inter.woff2") return new Response(font, { headers: { "content-type": "font/woff2" } }); if (n === "wide.woff2") return new Response(wide, { headers: { "content-type": "font/woff2" } }); if (n === "index.html" || n === "probe.js") return new Response(Bun.file(join(dir, n))); return new Response("", { status: 404 }); } });
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

test.skipIf(!enabled)("with the data face loaded the probe reads exactly 1 (no layout shift when the font arrives); a face that is not the data face reads wider", async () => {
  await page!.viewport(900, 700, false);
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  await page!.eval(`Promise.all([document.fonts.load('500 14px "DMD Data"'), document.fonts.load('500 14px "Wide Test"')])`); await page!.sleep(400); // no system font is relied on: both faces are files the repo ships
  expect(await page!.eval<boolean>(`document.fonts.check('500 14px "DMD Data"')`)).toBe(true);
  expect(await page!.eval<number>(`window.probeScale(document.getElementById('a'))`)).toBe(1);
  expect(await page!.eval<number>(`window.probeScale(document.getElementById('b'))`)).toBeGreaterThan(1.03); // Poppins (a shipped face, wider than Inter) is planned for
}, 60000);

test("the server render and the first client render are the same, whatever scale another chart probed", () => {
  const doc = parse("# T\n\n```chart\nkind: funnel\ntitle: From visit to paid\ndata:\n  - [Visited the site, 48200]\n  - [Opened the sign-up page, 19600]\n  - [Paid, 1350]\n```\n");
  const html = () => renderToStaticMarkup(React.createElement(DhDocument, { doc }));
  const prev = getFaceScale();
  try {
    setFaceScale(1); const clean = html();
    setFaceScale(1.4); const afterWide = html(); // another chart on the page probed a wider face before this one rendered
    expect(afterWide).toBe(clean);
  } finally { setFaceScale(prev); }
});

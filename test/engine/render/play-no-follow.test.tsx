import { expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "../../../src/index";
import { DhDocument } from "../../../src/react/index";
import { documentJson } from "../../../src/react/hydrate";
import { buildCss } from "../../../scripts/build-css";
import { launch } from "../../../scripts/cdp";

// 0.8.1 review: the follow is for a step the reader asks for. Pressing Play while that step still moves must not
// leave its follow armed, so the step Play moves to does not scroll the page when its motion ends.
test("Play pressed during a manual step's motion does not scroll the page", async () => {
  const root = resolve(import.meta.dir, "../../..");
  mkdirSync(join(root, "dist"), { recursive: true });
  const dir = mkdtempSync(join(root, "dist/play-no-follow-"));
  const doc = parse(`---
format: 12
---
# Cache

\`\`\`animation
layout: free
plain start pos=0,0: start
plain cache pos=0,28: cache | waiting
@step Start
light start
@step Return
tone start good
@step Store
text cache: stored
\`\`\`
`, { path: "cache.dh.md" });
  const built = await Bun.build({ entrypoints: [join(root, "example/client.tsx")], outdir: dir, target: "browser", format: "esm", splitting: true });
  expect(built.success).toBe(true);
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${buildCss()}</style><script type="module" src="/client.js"></script></head><body style="margin:16px"><div style="height:80px"></div><div id="dh-root" data-dh-motion="off">${renderToString(<DhDocument doc={doc} />)}</div><div style="height:1000px"></div><script type="application/json" id="dh-doc">${documentJson(doc)}</script></body></html>`;
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) { const path = new URL(req.url).pathname; if (path === "/") return new Response(html, { headers: { "content-type": "text/html" } }); const f = Bun.file(join(dir, path.slice(1))); return f.size ? new Response(f) : new Response(null, { status: 404 }); } });
  const page = await launch();
  const target = (id: string) => page.eval<{ top: number; bottom: number; lo: number; hi: number; scroll: number }>(`(() => { const node = document.querySelector('.stg-plan [data-id="${id}"]'); if (!node) throw new Error(document.querySelector('#dh-root').innerHTML.slice(0,2000)); const b = node.getBoundingClientRect(), f = document.querySelector('.stg-foot').getBoundingClientRect(), v = visualViewport; const lo = v.offsetTop + 72, hi = Math.min(v.offsetTop + v.height - 8, f.top > lo ? f.top - 8 : Infinity); return { top: b.top, bottom: b.bottom, lo, hi, scroll: scrollY }; })()`);
  try {
    for (const width of [390, 1280]) {
      await page.viewport(width, 900, width < 600);
      await page.goto(`http://127.0.0.1:${server.port}/`);
      await page.sleep(1100);
      await page.eval(`document.querySelector('.btn-go').click()`);
      await page.sleep(60);
      await page.eval(`document.querySelector('.btn-play').click()`);
      const y0 = await page.eval<number>(`scrollY`);
      await page.sleep(3200);
      expect(await page.eval<string>(`document.querySelector('.eng').dataset.step`)).toBe("3");
      expect(await page.eval<number>(`scrollY`)).toBe(y0);
    }
  } finally { await page.close(); server.stop(true); rmSync(dir, { recursive: true, force: true }); }
}, 60_000);

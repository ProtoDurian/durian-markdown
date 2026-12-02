import { expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { parse } from "../../../src/index";
import { DhDocument } from "../../../src/react/index";
import { buildCss } from "../../../scripts/build-css";
import { launch } from "../../../scripts/cdp";

test("an unhydrated chart contains its natural drawing from the first phone paint", async () => {
  const doc = parse("# Cache\n\n```chart\nkind: bar\nx: {values: [A, B]}\nseries:\n  - name: requests\n    data: [12, 19]\n```", { path: "cache.dh.md" });
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${buildCss()}</style></head><body><main style="width:calc(100% - 32px);margin:auto">${renderToString(<DhDocument doc={doc} />)}</main></body></html>`;
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response(html, { headers: { "content-type": "text/html" } }) });
  const page = await launch();
  try {
    for (const width of [390, 360]) {
      await page.viewport(width, 900, true);
      await page.goto(`http://127.0.0.1:${server.port}/`);
      const size = await page.eval<{ width: number; height: number; canvas: number; drawing: number; overflow: string }>(`(() => { const c = document.querySelector('.chart-canvas'); return { width: innerWidth, height: innerHeight, canvas: c.clientWidth, drawing: c.scrollWidth, overflow: getComputedStyle(c).overflowX }; })()`);
      expect(size.width).toBe(width);
      expect(size.height).toBe(900);
      expect(size.canvas).toBeLessThan(width);
      expect(size.drawing).toBeGreaterThan(size.canvas);
      expect(size.overflow).toBe("auto");
    }
  } finally { await page.close(); server.stop(true); }
}, 60_000);

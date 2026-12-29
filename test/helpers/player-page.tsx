// A page with one stepped part, drawn on the server and hydrated in a real browser: what the player tests and the film strips open.
import React from "react";
import { renderToString } from "react-dom/server";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "../../src/index";
import { DhDocument } from "../../src/react/index";
import { documentJson } from "../../src/react/hydrate";
import { buildCss } from "../../scripts/build-css";
import { launch, type Page } from "../../scripts/cdp";
import type { NarrationManifest } from "../../src/core/narration-part";

const root = resolve(import.meta.dir, "../..");
export interface PlayerPages { page: Page; open(name: string, w: number, h?: number, mobile?: boolean, dark?: boolean): Promise<void>; close(): Promise<void> }
export async function playerPages(docs: Record<string, string>, o: { narration?: Record<string, NarrationManifest>; files?: Record<string, { body: BodyInit; type: string }>; hits?: string[]; before?: string; engine?: "old" } = {}): Promise<PlayerPages> {
  mkdirSync(join(root, "dist"), { recursive: true });
  const dir = mkdtempSync(join(root, "dist/player-"));
  const built = await Bun.build({ entrypoints: [join(root, "example/client.tsx")], outdir: dir, target: "browser", format: "esm", splitting: true, define: { "process.env.NODE_ENV": '"production"' } });
  if (!built.success) throw new Error(built.logs.join("\n"));
  const css = buildCss(), html = new Map<string, string>();
  for (const [name, md] of Object.entries(docs)) {
    const doc = parse(md, { path: `${name}.dh.md` }), n = o.narration?.[name];
    html.set(`/${name}`, `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style>${o.before ? `<script>${o.before}</script>` : ""}<script type="module" src="/client.js"></script></head><body style="margin:0;background:var(--bg,#fff)"><main style="max-width:760px;margin:0 auto;padding:16px"><div id="dh-root">${renderToString(<DhDocument doc={doc} narration={n} />)}</div><p style="height:900px">after</p></main><script type="application/json" id="dh-doc">${documentJson(doc)}</script>${n ? `<script type="application/json" id="dh-narration">${JSON.stringify(n)}</script>` : ""}</body></html>`);
  }
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    const u = new URL(req.url), h = html.get(u.pathname); if (h) return new Response(h, { headers: { "content-type": "text/html; charset=utf-8" } });
    const own = o.files?.[u.pathname]; if (own) { o.hits?.push(u.pathname + u.search); return new Response(own.body, { headers: { "content-type": own.type, "accept-ranges": "bytes" } }); }
    const f = Bun.file(join(dir, u.pathname.slice(1))); return f.size ? new Response(f) : new Response(null, { status: 404 });
  } });
  const page = await launch();
  return {
    page,
    async open(name, w, h = w < 600 ? 844 : 900, mobile = w < 600, dark = false) {
      await page.dark(dark); await page.viewport(w, h, mobile);
      await page.goto(`http://127.0.0.1:${server.port}/${name}`);
      for (let i = 0; i < 100; i++) { if (await page.eval<boolean>(`(() => { const b = document.querySelector(".ctl .btn-play"); return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps")) && !document.querySelector(".eng-plan-ssr"); })()`)) break; await page.sleep(50); } // drawn, and awake: a press before that is lost
      await page.eval(`document.documentElement.dataset.theme = ${JSON.stringify(dark ? "dark" : "light")}`);
      await page.sleep(400);
    },
    async close() { await page.close(); server.stop(true); rmSync(dir, { recursive: true, force: true }); },
  };
}

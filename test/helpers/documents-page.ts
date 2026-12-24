// A page of many documents, each its own React root, server HTML hydrated in one shared order (as the docs site's Format page does).
// The browser half is test/band/caption-loop-page.tsx (?only= and ?not= pick documents by name). Used by the pass 21j speed tests.
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize, resolve } from "node:path";

const root = resolve(import.meta.dir, "../.."), PAGE = join(import.meta.dir, "../band/caption-loop-page.tsx");
const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css" };

/** builds the page and serves it; `close` stops the server and removes the files */
export async function documentsPage(docs: { name: string; md: string }[], opts: { media?: boolean } = {}): Promise<{ url: string; close: () => void }> {
  const dir = mkdtempSync(join(tmpdir(), "dh-docs-"));
  writeFileSync(join(dir, "docs.json"), JSON.stringify(docs));
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { DhDocument } from "${join(root, "src/react/index")}"; import { documentJson, TurnContext } from "${join(root, "src/react/hydrate")}";
    import { parse } from "${join(root, "src/index")}"; import { buildCss } from "${join(root, "scripts/build-css")}";
    const docs = await Bun.file(${JSON.stringify(join(dir, "docs.json"))}).json(); let body = "";
    for (const [i, d] of docs.entries()) { const doc = parse(d.md), id = "document-" + i;
      const html = renderToString(React.createElement(TurnContext.Provider, { value: null }, React.createElement(DhDocument, { doc })), { identifierPrefix: id + "-" });
      body += '<section class="frame"><div data-document="' + id + '" data-name="' + d.name + '">' + html + '</div></section><script type="application/json" id="' + id + '">' + documentJson(doc) + '</script>'; }
    await Bun.write(${JSON.stringify(join(dir, "body.html"))}, body); await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: root, env: { ...process.env } });
  if (make.exitCode !== 0) throw new Error("the server HTML was not made: " + make.stderr.toString().slice(0, 2000));
  const r = Bun.spawnSync(["bun", "build", PAGE, "--outdir", dir, "--format=esm", "--target=browser", "--splitting", "--entry-naming=page.[ext]", "--production"], { cwd: root });
  if (r.exitCode !== 0) throw new Error("the test page did not build: " + r.stderr.toString().slice(0, 2000));
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>documents</title><link rel="stylesheet" href="styles.css"><style>body{margin:0}main{max-width:900px;margin:0 auto;padding:0 16px}.frame{border:1px solid #ccd;border-radius:12px;margin:20px 0;padding:12px;--dh-bleed-l:8px;--dh-bleed-w:calc(100% + 16px)}</style></head><body><main>${await Bun.file(join(dir, "body.html")).text()}</main><script type="module" src="page.js"></script></body></html>`);
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname);
    // pass 21k (opts.media): the samples' own media (src/parts/<part>/media/<file>, written as media/<file> in fixtures/parts/samples.dh.md) is served as the docs site serves it,
    // so a part meets its peaks file, its animation and its caption files and wakes into the page a reader gets, not into a 404
    if (opts.media && /^\/media\/[\w.-]+$/.test(path)) for (const part of readdirSync(join(root, "src/parts"))) { const m = join(root, "src/parts", part, "media", path.slice(7)); if (existsSync(m)) return new Response(Bun.file(m)); }
    const file = normalize(join(dir, path.replace(/^\/$/, "/index.html")));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    return new Response(Bun.file(file), { headers: { "Content-Type": TYPES[file.split(".").pop()!] ?? "application/octet-stream" } });
  } });
  return { url: `http://127.0.0.1:${server.port}/index.html`, close: () => { server.stop(true); rmSync(dir, { recursive: true, force: true }); } };
}

// A page of many documents, each its own React root, server HTML hydrated in one shared order (as the docs site's Format page does).
// The browser half is test/band/caption-loop-page.tsx (?only= and ?not= pick documents by name). Used by the pass 21j speed tests.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize, resolve } from "node:path";

const root = resolve(import.meta.dir, "../.."), PAGE = join(import.meta.dir, "../band/caption-loop-page.tsx");
const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css" };

/** builds the page and serves it; `close` stops the server and removes the files */
export async function documentsPage(docs: { name: string; md: string }[], opts: { media?: boolean; fontDelay?: number | "hold"; localFiles?: Record<string, string> } = {}): Promise<{ url: string; close: () => void; holdFonts: () => void; releaseFonts: () => void }> {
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
  // opts.localFiles (pass 21k): a machine that lacks a local face a fallback names (this Linux box has no Arial and no Roboto that local() finds) is given one: each @font-face of the package CSS
  // whose src names local("<name>") for a name in localFiles takes that file instead, served at /__local/<n>; its size-adjust and overrides stay, so the face is tested as the real system face would be
  const local = Object.entries(opts.localFiles ?? {});
  if (local.length) writeFileSync(join(dir, "styles.css"), readFileSync(join(dir, "styles.css"), "utf8").split("\n").map((l) => { if (!l.startsWith("@font-face") || !/local\(/.test(l)) return l; const i = local.findIndex(([n]) => l.includes(`local("${n}")`)); return i < 0 ? l : l.replace(/src: [^;]*;/, `src: url("/__local/${i}");`); }).join("\n"));
  const r = Bun.spawnSync(["bun", "build", PAGE, "--outdir", dir, "--format=esm", "--target=browser", "--splitting", "--entry-naming=page.[ext]", "--production"], { cwd: root });
  if (r.exitCode !== 0) throw new Error("the test page did not build: " + r.stderr.toString().slice(0, 2000));
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>documents</title><link rel="stylesheet" href="styles.css">${opts.fontDelay === undefined ? "" : `<style>${webFaces()}</style>${local.map((_, i) => `<link rel="preload" as="font" href="/__local/${i}" crossorigin>`).join("")}`}<style>body{margin:0}main{max-width:900px;margin:0 auto;padding:0 16px}.frame{border:1px solid #ccd;border-radius:12px;margin:20px 0;padding:12px;--dh-bleed-l:8px;--dh-bleed-w:calc(100% + 16px)}</style></head><body><main>${await Bun.file(join(dir, "body.html")).text()}</main><script type="module" src="page.js"></script></body></html>`);
  // opts.fontDelay "hold": every font answers only once releaseFonts() is called (holdFonts() closes the gate again for the next visit)
  let gate: Promise<void> = Promise.resolve(), open = () => {};
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", idleTimeout: 120, async fetch(req): Promise<Response> {
    const path = decodeURIComponent(new URL(req.url).pathname);
    // pass 21k (opts.media): the samples' own media (src/parts/<part>/media/<file>, written as media/<file> in fixtures/parts/samples.dh.md) is served as the docs site serves it,
    // so a part meets its peaks file, its animation and its caption files and wakes into the page a reader gets, not into a 404
    if (/^\/__local\/\d+$/.test(path) && local[+path.slice(9)]) return new Response(Bun.file(local[+path.slice(9)][1]), { headers: { "Content-Type": "font/ttf" } });
    if (opts.media && /^\/media\/[\w.-]+$/.test(path)) for (const part of readdirSync(join(root, "src/parts"))) { const m = join(root, "src/parts", part, "media", path.slice(7)); if (existsSync(m)) return new Response(Bun.file(m)); }
    // pass 21k: the page's own fonts (theme.css asks for fonts/<file>), served as the docs site serves them: without them each machine draws its own
    // fallback face, and a chart that measures its words wraps on CI where it did not on the box (the face is what the width table is made for)
    // opts.fontDelay (pass 21k): each font file answers N ms late, a reader's first visit on a slow line: the page paints in its fallback faces and the fonts swap in later (test/font-late-browser.test.ts)
    if (/^\/fonts\/[\w.-]+\.woff2$/.test(path) && existsSync(join(root, "example", path))) { if (typeof opts.fontDelay === "number") await Bun.sleep(opts.fontDelay); else if (opts.fontDelay === "hold") await gate; return new Response(Bun.file(join(root, "example", path)), { headers: { "Content-Type": "font/woff2", "Access-Control-Allow-Origin": "*" } }); }
    const file = normalize(join(dir, path.replace(/^\/$/, "/index.html")));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    // the held fonts come from another origin (localhost, the page is 127.0.0.1): a browser opens 6 connections per origin, and six held font files on the page's own would starve the page's script of one
    if (opts.fontDelay !== undefined && file === join(dir, "index.html")) return new Response((await Bun.file(file).text()).replaceAll("__FONTS__", `http://localhost:${server.port}`), { headers: { "Content-Type": TYPES.html } });
    return new Response(Bun.file(file), { headers: { "Content-Type": TYPES[file.split(".").pop()!] ?? "application/octet-stream" } });
  } });
  return { url: `http://127.0.0.1:${server.port}/index.html`, close: () => { open(); server.stop(true); rmSync(dir, { recursive: true, force: true }); }, holdFonts: () => { open(); gate = new Promise<void>((r) => { open = r; }); }, releaseFonts: () => open() };
}

/** the host's web-font faces (pass 21k, opts.fontDelay): the package's CSS declares no web font (the host does), so a page that holds the fonts back declares the same faces the example site does
 *  (example/site.css: Poppins, IBM Plex Mono, the data face; "fonts/<file>" is served from example/fonts, see above) */
function webFaces(): string {
  return readFileSync(join(root, "example/site.css"), "utf8").split("\n").filter((l) => /^@font-face \{ font-family: "(Poppins|IBM Plex Mono|DMD Data)"/.test(l)).join("\n").replaceAll(`url("fonts/`, `url("__FONTS__/fonts/`);
}

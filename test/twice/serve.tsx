// Local browser fixture server: bun test/twice/serve.tsx. No generated files enter the repository.
import React from "react";
import { renderToString } from "react-dom/server";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { parse } from "../../src/index";
import { documentJson } from "../../src/react/hydrate";
import { buildCss } from "../../scripts/build-css";
import { corpus, ROOT } from "./corpus";
import { Pair, fixtureProps } from "./pair";
import { DhDocument } from "../../src/react";

const outdir = mkdtempSync(join(tmpdir(), "dh-twice-"));
const build = await Bun.build({ entrypoints: [join(import.meta.dir, "client.tsx")], outdir, target: "browser", splitting: true });
if (!build.success) throw new Error(build.logs.join("\n"));
const cases = corpus(), css = buildCss();
const server = Bun.serve({ port: Number(process.env.TWICE_PORT ?? 4137), hostname: "127.0.0.1", async fetch(req) {
  const url = new URL(req.url), name = url.searchParams.get("case") ?? "tabs";
  if (url.pathname === "/cases") return Response.json(cases.map(c => c.name));
  if (url.pathname === "/styles.css") return new Response(css, { headers: { "content-type": "text/css" } });
  if (url.pathname !== "/") {
    const rel = decodeURIComponent(url.pathname.slice(1));
    const mediaCase = new URL(req.headers.get("referer") ?? req.url).searchParams.get("case") ?? name;
    const candidate = cases.find(c => c.name === mediaCase), kind = candidate?.file?.split("/")[2];
    const base = rel.startsWith("media/") && kind ? resolve(ROOT, "src/parts", kind) : outdir;
    const file = resolve(base, rel);
    if (!file.startsWith(base + sep)) return new Response("refused", { status: 403 });
    if (await Bun.file(file).exists()) return new Response(Bun.file(file));
    return new Response("missing", { status: 404 });
  }
  const c = cases.find(c => c.name === name);
  if (!c) return new Response("unknown case", { status: 404 });
  const source = url.searchParams.has("repeat") ? `${c.source}\n\n${c.source}` : c.source;
  const docs = ["dh-o-", url.searchParams.has("same") ? "dh-o-" : "dh-n-"].map(idPrefix => parse(source, { ...c.options, idPrefix }));
  const data = { docs, still: url.searchParams.has("still"), helper: url.searchParams.has("helper") };
  const html = data.helper ? docs.map((doc, i) => `<section data-copy="${i}">${renderToString(<DhDocument doc={doc} {...fixtureProps(doc, i, data.still)} />, { identifierPrefix: `twice-${i}-` })}</section>`).join("") : renderToString(<Pair {...data} />);
  return new Response(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><style>body{margin:16px}section[data-copy]{max-width:1200px;margin:auto}</style></head><body><div id="pair">${html}</div><script id="payload" type="application/json">${documentJson(data as any)}</script><script type="module" src="/client.js"></script></body></html>`, { headers: { "content-type": "text/html" } });
} });
console.log(`twice fixture ${server.url}`);
const stop = () => { server.stop(true); rmSync(outdir, { recursive: true, force: true }); process.exit(0); };
process.on("SIGTERM", stop); process.on("SIGINT", stop);

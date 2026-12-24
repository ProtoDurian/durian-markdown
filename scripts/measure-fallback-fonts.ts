// Pass 21k: measures the web fonts against the local faces readers have, in Chrome, for the metric-matched fallback faces of src/ui/theme.css (bun scripts/measure-fallback-fonts.ts > out.json, then
// bun scripts/gen-fallback-faces.ts out.json prints the @font-face rules). The sample is the English prose of the fixtures (9286 characters); per face: its width over that text and its font box.
// The local faces are given as FILES (Chrome here does not find local("Arial") by name): Liberation Sans (Arial's metric twin) from /usr/share/fonts/truetype/liberation, DejaVu Sans from ~/.local/share/fonts,
// Roboto from DH_FALLBACK_DL (the unpacked npm packages @fontsource/roboto and @fontsource/roboto-mono). Mono faces need no measuring: every one is 0.6 em (Consolas 1126 and Menlo 1233 of 2048 units).
import { launch } from "./cdp";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const R = resolve(import.meta.dir, ".."), DL = process.env.DH_FALLBACK_DL ?? "/nonexistent", LIB = "/usr/share/fonts/truetype/liberation"; // DL: the unpacked npm packages @fontsource/roboto and @fontsource/roboto-mono (DL/roboto/package/files, DL/roboto-mono/package/files)
// representative English prose: sentences from the fixtures
let text = ""; for (const d of ["format", "parts"]) for (const f of readdirSync(`${R}/fixtures/${d}`)) if (f.endsWith(".md")) for (const l of readFileSync(`${R}/fixtures/${d}/${f}`, "utf8").split("\n")) if (/^[A-Z][A-Za-z0-9 ,.'’:;()-]{35,}[.?!]$/.test(l)) text += l + " ";
console.error("sample chars", text.length);
const files: Record<string, string> = {};
const add = (name: string, p: string) => files[name] = p;
for (const w of [300, 400, 500, 600]) add(`poppins-${w}`, `${R}/example/fonts/poppins-${w}-latin.woff2`);
for (const w of [400, 500, 600]) add(`plex-${w}`, `${R}/example/fonts/ibmplexmono-${w}-latin.woff2`);
add("inter", `${R}/example/fonts/inter-var-latin.woff2`);
for (const w of [300, 400, 500, 700]) add(`roboto-${w}`, `${DL}/roboto/package/files/roboto-latin-${w}-normal.woff2`);
add("lib-400", `${LIB}/LiberationSans-Regular.ttf`); add("lib-700", `${LIB}/LiberationSans-Bold.ttf`); add("dejavu-400", process.env.HOME + "/.local/share/fonts/DejaVuSans.ttf");
for (const w of [400, 700]) add(`robotomono-${w}`, `${DL}/roboto-mono/package/files/roboto-mono-latin-${w}-normal.woff2`);
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch(req) { const p = new URL(req.url).pathname.slice(1); if (p === "") return new Response("<!doctype html><body>x", { headers: { "content-type": "text/html" } }); return files[p] ? new Response(Bun.file(files[p]), { headers: { "content-type": "font/woff2" } }) : new Response("no", { status: 404 }); } });
const page = await launch();
await page.goto(`http://127.0.0.1:${server.port}/`);
const res = await page.eval<any>(`(async () => {
  const text = ${JSON.stringify(text)}, names = ${JSON.stringify(Object.keys(files))};
  for (const n of names) { const w = n === "inter" ? "100 900" : n.split("-")[1]; const f = new FontFace("W_" + n, "url(/" + n + ")", { weight: w }); await f.load(); document.fonts.add(f); }
  const c = document.createElement("canvas").getContext("2d");
  const meas = (family, weight, size = 1000) => { c.font = weight + " " + size + "px " + family; const m = c.measureText(text); return { w: m.width / size, asc: m.fontBoundingBoxAscent / size, desc: m.fontBoundingBoxDescent / size }; };
  const lh = (family, weight) => { const d = document.createElement("div"); d.style.cssText = "position:absolute;font:" + weight + " 1000px/normal " + family; d.innerHTML = "<span>Hxg</span>"; document.body.appendChild(d); const h = d.getBoundingClientRect().height / 1000; d.remove(); return h; };
  const o = {};
  const web = { poppins: [300, 400, 500, 600], plex: [400, 500, 600] };
  for (const [k, ws] of Object.entries(web)) for (const w of ws) { const n = k + "-" + w, m = meas('"W_' + n + '"', w); o[n] = { ...m, lh: lh('"W_' + n + '"', w) }; }
  o.inter = {}; for (const w of [400, 500, 600]) { const m = meas('"W_inter"', w); o["inter-" + w] = { ...m, lh: lh('"W_inter"', w) }; }
  for (const w of [300, 400, 500, 700]) { const n = "roboto-" + w; o[n] = meas('"W_' + n + '"', w); }
  for (const w of [400, 700]) { const n = "robotomono-" + w; o[n] = meas('"W_' + n + '"', w); }
  for (const n of ["lib-400", "lib-700", "dejavu-400"]) o[n] = meas('"W_' + n + '"', n.endsWith("700") ? 700 : 400);
  for (const [fam, ws] of [["Liberation Sans", [400, 700]], ["DejaVu Sans", [400, 700]], ["Liberation Mono", [400, 700]], ["FreeMono", [400]], ["system-ui", [400, 700]], ["sans-serif", [400, 700]], ["monospace", [400]]]) for (const w of ws) o[fam + "-" + w] = meas('"' + fam + '"' === '"system-ui"' ? fam : '"' + fam + '"', w);
  return o; })()`);
console.log(JSON.stringify(res, null, 1));
await page.close(); server.stop(true);

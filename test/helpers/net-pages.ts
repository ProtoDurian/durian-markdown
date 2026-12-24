// The pages of test/late-net-browser.test.ts (0.12.0 release review): server HTML with the built styles.css and no React, so "hold,
// then show" has only its CSS safety net (parts.css dh-late: the server drawings show after 8 s). One page per case:
//   /doc         every sample part (fixtures/parts/samples.dh.md)          /doc-off     the same with motion="off"
//   /static      the samples with every fence marked `static`              /diff        renderDiffHtml (the samples added), no script
//   /diff-hyd    renderDiffHtml + the no-React hydrate()                   /diff-static renderDiffHtml with partStatic: "1"
//   /two         two documents, the first hydrates (React), the second never does
//   /slow        one chart's server HTML hydrated 10 s after the page began: the net showed it, it stays shown ("late")
//   /later       one chart the browser draws 9 s after the page began (renderDocument): it holds, then goes live, never "late"
// HELD is the check the browser runs: every held drawing of a part that is not live, and how many of them are hidden.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
export const SAMPLES = readFileSync(join(root, "fixtures/parts/samples.dh.md"), "utf8");
/** one chart, a document that hydrates fast (the /two page) */
export const CHART = "# One chart\n\n" + SAMPLES.slice(SAMPLES.indexOf("\`\`\`chart"), SAMPLES.indexOf("\`\`\`\n", SAMPLES.indexOf("\`\`\`chart") + 3) + 4);
/** the samples with `static` on every fence that does not have it */
export const allStatic = (md: string) => md.replace(/^(```[a-z][\w-]*)([^\n]*)$/gm, (all, open: string, rest: string) => (/\bstatic\b/.test(rest) ? all : `${open}${rest} static`));

const WHOLE = ["terminal", "compare", "calendar", "gantt", "graph", "er", "state", "class", "alignment", "map", "audio", "lottie", "pdf", "video"];
/** browser-side: { parts, held, hidden, kinds } over the parts that are not live (the same lists as parts.css) */
export const HELD = `(() => {
  const W = ${JSON.stringify(WHOLE)}, figs = [...document.querySelectorAll("figure.part")].filter((f) => f.querySelector(":scope > .dh-turn") && f.getAttribute("data-dh-shown") !== "live");
  const els = figs.flatMap((f) => [...f.querySelectorAll(":is(.dh-hold, .dh-var, [data-dh-held])"), ...(W.includes(f.dataset.dhPart) ? [...f.children].filter((c) => !c.matches(".dh-turn")) : [])]);
  // (a drawing the layout leaves out, display: none, such as a sankey's phone plan on a wide page, is not counted: it is not on the page)
  const hid = els.filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === "hidden");
  return { parts: figs.length, held: els.length, hidden: hid.length, kinds: [...new Set(hid.map((e) => e.closest("figure.part").dataset.dhPart))].sort() };
})()`;

export async function netPages(): Promise<{ url: string; close: () => void }> {
  const dir = mkdtempSync(join(tmpdir(), "dh-net-"));
  const J = (p: string) => JSON.stringify(join(root, p));
  // made in a child process, as test/helpers/documents-page.ts does (the renderer's lazy parts load once there)
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { DhDocument } from ${J("src/react/index")}; import { TurnContext, documentJson } from ${J("src/react/hydrate")};
    import { parse } from ${J("src/index")}; import { buildCss } from ${J("scripts/build-css")};
    import { diffDocuments } from ${J("src/diff")}; import { renderDiffHtml } from ${J("src/diff/view-index")};
    import { SAMPLES, CHART, allStatic } from ${J("test/helpers/net-pages")};
    const doc = (md, p = {}) => renderToString(React.createElement(TurnContext.Provider, { value: null }, React.createElement(DhDocument, { doc: parse(md), ...p })));
    const out = (name, html) => Bun.write(${JSON.stringify(dir)} + "/" + name + ".html", '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><style>body{margin:0}main{max-width:900px;margin:0 auto;padding:0 16px}</style></head><body><main>' + html + '</main></body></html>');
    await out("doc", doc(SAMPLES)); await out("doc-off", doc(SAMPLES, { motion: "off" })); await out("static", doc(allStatic(SAMPLES)));
    const model = diffDocuments("# Samples\\n", SAMPLES);
    await out("diff", await renderDiffHtml(model, { idPrefix: "d-", identifierPrefix: "d-", collapse: false }));
    await out("diff-hyd", (await renderDiffHtml(model, { idPrefix: "h-", identifierPrefix: "h-", collapse: false })) + '<script type="module" src="diffhyd-entry.js"></script>');
    await out("diff-static", await renderDiffHtml(model, { idPrefix: "s-", identifierPrefix: "s-", collapse: false, partStatic: "1" }));
    // /two: two documents on one page; the first (one chart) hydrates, the second (every sample) never does
    const one = parse(CHART), all = parse(SAMPLES);
    const two = (d, id) => '<div data-document="' + id + '">' + renderToString(React.createElement(TurnContext.Provider, { value: null }, React.createElement(DhDocument, { doc: d })), { identifierPrefix: id + "-" }) + '</div><script type="application/json" id="' + id + '-json">' + documentJson(d) + '</script>';
    await out("two", two(one, "a") + two(all, "b") + '<script type="module" src="two-entry.js"></script>');
    // /slow: one chart's server HTML, hydrated 10 s after the page began (a script that came after the net)
    await out("slow", two(one, "a") + '<script type="module" src="slow-entry.js"></script>');
    // /later: one chart drawn by the browser 9 s after the page began (a host's client-side page)
    await out("later", '<script type="application/json" id="c-json">' + documentJson(one) + '</script><script type="module" src="later-entry.js"></script>');
    await Bun.write(${JSON.stringify(dir)} + "/styles.css", buildCss());`], { cwd: root, env: { ...process.env } });
  writeFileSync(join(dir, "two-entry.ts"), `import { hydrateDocument } from ${J("src/react/hydrate")};
const el = document.querySelector('[data-document="a"]')!;
hydrateDocument(el, JSON.parse(document.getElementById("a-json")!.textContent!), {}, { identifierPrefix: "a-" });
(window as any).hydrated = true;`);
  writeFileSync(join(dir, "diffhyd-entry.ts"), `import { hydrate } from ${J("src/diff/view-index")};
hydrate(document.querySelector(".dh-diff")!);
(window as any).hydrated = true;`);
  writeFileSync(join(dir, "later-entry.ts"), `import { renderDocument } from ${J("src/react/hydrate")};
const seen: string[] = []; (window as any).seen = seen;
new MutationObserver((ms) => { for (const m of ms) seen.push((m.target as Element).getAttribute("data-dh-shown") ?? ""); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-dh-shown"] });
setTimeout(() => { const el = document.createElement("div"); document.querySelector("main")!.append(el); renderDocument(el, JSON.parse(document.getElementById("c-json")!.textContent!)); (window as any).mounted = true; }, 9000);`);
  writeFileSync(join(dir, "slow-entry.ts"), `import { hydrateDocument } from ${J("src/react/hydrate")};
const seen: string[] = []; (window as any).seen = seen;
new MutationObserver((ms) => { for (const m of ms) seen.push((m.target as Element).getAttribute("data-dh-shown") ?? ""); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-dh-shown"] });
setTimeout(() => { hydrateDocument(document.querySelector('[data-document="a"]')!, JSON.parse(document.getElementById("a-json")!.textContent!), {}, { identifierPrefix: "a-" }); (window as any).hydrated = true; }, 10000);`);
  const built = await Bun.build({ entrypoints: [join(dir, "two-entry.ts"), join(dir, "diffhyd-entry.ts"), join(dir, "later-entry.ts"), join(dir, "slow-entry.ts")], outdir: dir, target: "browser", splitting: true, naming: { entry: "[name].[ext]", chunk: "[name]-[hash].[ext]" } });
  if (!built.success) throw new Error(built.logs.join("\n"));
  if (make.exitCode !== 0) throw new Error("the net pages were not made: " + make.stderr.toString().slice(0, 2000));
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const p = new URL(req.url).pathname.slice(1);
    if (/^[\w.-]+\.js$/.test(p)) return new Response(Bun.file(join(dir, p)), { headers: { "Content-Type": "text/javascript" } });
    if (p === "styles.css") return new Response(Bun.file(join(dir, p)), { headers: { "Content-Type": "text/css" } });
    if (/^[\w-]+$/.test(p)) return new Response(Bun.file(join(dir, p + ".html")), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    return new Response("", { status: 404 });
  } });
  return { url: `http://127.0.0.1:${server.port}/`, close: () => { server.stop(true); rmSync(dir, { recursive: true, force: true }); } };
}

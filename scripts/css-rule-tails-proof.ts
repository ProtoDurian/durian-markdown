// Compare two built example sites with one browser. The candidate HTML may only add dh-control.
// Usage: bun scripts/css-rule-tails-proof.ts <baseline-site> <candidate-site> <artifact-dir>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch } from "./cdp";

const [before, after, out] = process.argv.slice(2).map(p => resolve(p));
if (!before || !after || !out) throw new Error("expected baseline, candidate and artifact directories");
mkdirSync(out, { recursive: true });
const pages = readdirSync(after).filter(p => p.endsWith(".html") && !/^(tt-|ttfull-|csr-|_)/.test(p)).sort();
const normalize = (html: string) => html.replace(/ class="([^"]*)"/g, (whole, value: string) => {
  if (!value.split(" ").includes("dh-control")) return whole;
  const kept = value.split(" ").filter(v => v !== "dh-control").join(" ");
  return kept ? ` class="${kept}"` : "";
});
for (const page of pages) {
  const baseline = readFileSync(join(before, page), "utf8"), candidate = normalize(readFileSync(join(after, page), "utf8"));
  if (candidate !== baseline) {
    let offset = 0; while (candidate[offset] === baseline[offset] && offset < Math.min(candidate.length, baseline.length)) offset++;
    const mismatch = { page, offset, baseline: baseline.slice(Math.max(0, offset - 150), offset + 250), candidate: candidate.slice(Math.max(0, offset - 150), offset + 250) };
    writeFileSync(join(out, "html-mismatch.json"), JSON.stringify(mismatch, null, 2));
    writeFileSync(join(out, "html-before.html"), baseline);
    writeFileSync(join(out, "html-after.html"), candidate);
    console.error(mismatch);
    throw new Error(`HTML changed beyond the additive class: ${page}`);
  }
}
const oldFullCss = readFileSync(join(before, "assets/styles.css"), "utf8");
const newFullCss = readFileSync(join(after, "assets/styles.css"), "utf8");
// Keep the identical faces registered while comparing rule sheets: re-registering an
// optional face can make Chrome choose a fallback even though no font rule changed.
const faces = (css: string) => [...css.matchAll(/@font-face\s*\{[^}]*\}/g)].map(m => m[0]).join("\n");
const fontCss = faces(oldFullCss);
if (!fontCss || fontCss !== faces(newFullCss)) throw Error("font-face definitions changed");
const oldCss = oldFullCss.replace(/@font-face\s*\{[^}]*\}/g, "");
const newCss = newFullCss.replace(/@font-face\s*\{[^}]*\}/g, "");
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
  const path = decodeURIComponent(new URL(req.url).pathname).slice(1);
  if (path.includes("..")) return new Response("", { status: 400 });
  // Keep the original assets/ base, including every relative font URL.
  if (path === "assets/__fonts.css") return new Response(fontCss, { headers: { "content-type": "text/css" } });
  if (path === "assets/__before.css") return new Response(oldCss, { headers: { "content-type": "text/css" } });
  if (path === "assets/__control.css") return new Response(oldCss, { headers: { "content-type": "text/css" } });
  if (path === "assets/__after.css") return new Response(newCss, { headers: { "content-type": "text/css" } });
  const file = Bun.file(join(after, path));
  if (!await file.exists()) return new Response("", { status: 404 });
  if (path.endsWith(".html")) return new Response((await file.text()).replace('<link rel="stylesheet" href="assets/styles.css">', '<link rel="stylesheet" href="assets/__fonts.css"><link rel="stylesheet" id="proof-sheet" href="assets/__before.css">'), {
    // Server HTML is compared without outside scripts or network-loaded content.
    headers: { "content-type": "text/html", "content-security-policy": "default-src 'self'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; object-src 'none'" },
  });
  return new Response(file);
} });
const browser = await launch();
const results: { page: string; width: number; theme: string; media: string; differences: unknown[] }[] = [];
const selected = new Set(pages.filter(p => /columns|calendar|log|chart|tabs|trace|compare|gallery|gantt/.test(p)).slice(0, 12));
// Every element's layout, and every computed property (including both pseudo-elements) under the changed controls.
const snapshot = `() => {
  const all = [...document.querySelectorAll('.dh-doc, .dh-doc *')];
  const affected = [...document.querySelectorAll('.dh-selector-line *, .dh-tap-field *, .dh-pop-slot *, .pc-seg, .ck-seg')];
  const values = (node,pseudo) => { const s=getComputedStyle(node,pseudo);return Object.fromEntries([...s].map(k=>[k,s.getPropertyValue(k)])); };
  return { layout: all.map(e=>{const r=e.getBoundingClientRect();return [e.tagName,e.id,r.x,r.y,r.width,r.height,e.scrollWidth,e.scrollHeight];}),
    styles: affected.map(e=>[values(e,null),values(e,'::before'),values(e,'::after')]) };
}`;
const differencesFromBaseline = `(()=>{
  const a=window.__cssBefore,b=(${snapshot})();const diff=[];
  for(const group of ['layout','styles']) {
    if(a[group].length!==b[group].length)diff.push({group,before:a[group].length,after:b[group].length});
    for(let i=0;i<Math.min(a[group].length,b[group].length);i++)if(JSON.stringify(a[group][i])!==JSON.stringify(b[group][i]))diff.push({group,index:i,before:a[group][i],after:b[group][i]});
  }
  return diff.slice(0,20);
})()`;
const swapSheet = (path: string) => browser.eval(`new Promise((resolve,reject)=>{const link=document.getElementById('proof-sheet');link.onload=async()=>{await document.fonts.ready;requestAnimationFrame(()=>requestAnimationFrame(resolve));};link.onerror=()=>reject(Error('proof CSS failed to load'));link.href=${JSON.stringify(path)};})`);
try {
  for (const [width, mobile] of [[390, true], [1280, false]] as const) {
    await browser.viewport(width, 900, mobile);
    for (const theme of ["light", "dark"]) {
      for (const media of ["screen", "print"]) {
        await browser.send("Emulation.setEmulatedMedia", { media, features: [{ name: "prefers-color-scheme", value: theme }] });
        for (const name of media === "screen" ? pages : [...selected]) {
        await browser.goto(`http://127.0.0.1:${server.port}/${name}`);
        await browser.eval(`(async()=>{
          document.documentElement.dataset.theme=${JSON.stringify(theme)};
          const s=document.createElement('style');s.textContent='*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';document.head.append(s);
          document.querySelectorAll('figure.part').forEach(e=>e.dataset.dhShown='');
          for (const [family,weight] of [['Poppins',300],['Poppins',400],['Poppins',500],['Poppins',600],['DMD Data',400],['IBM Plex Mono',400],['IBM Plex Mono',500],['IBM Plex Mono',600]]) {
            const faces=await document.fonts.load(weight+' 16px "'+family+'"');
            if (!faces.length || faces.some(f=>f.status!=='loaded')) throw Error('proof font not loaded: '+family);
          }
          await document.fonts.ready;
          const required=[...document.querySelectorAll('.dh-selector-line > [data-dh-selector] > *, .dh-selector-line > [data-dh-selector] button, .dh-selector-line > [data-dh-selector] label, .dh-tap-field > input, .dh-tap-field > select')];
          const missing=required.filter(e=>!e.classList.contains('dh-control'));
          if(missing.length)throw Error('rendered controls lack dh-control: '+missing.slice(0,5).map(e=>e.outerHTML).join('\\n'));
          await Promise.all([...document.images].map(i=>i.complete?null:Promise.race([i.decode().catch(()=>{}),new Promise(r=>setTimeout(r,2000))])));
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          window.__cssBefore=(${snapshot})();
        })()`);
        const stem = `${name.replace(/\.html$/, "")}-${width}-${theme}-${media}`;
        if (selected.has(name)) await browser.shot(join(out, `${stem}-before.png`));
        await swapSheet('assets/__control.css');
        const drift = await browser.eval<unknown[]>(differencesFromBaseline);
        if (drift.length) {
          writeFileSync(join(out, "baseline-control-drift.json"), JSON.stringify({name,width,theme,media,drift},null,2));
          throw Error(`baseline-to-baseline comparison drifted: ${stem}`);
        }
        await swapSheet('assets/__after.css');
        const differences = await browser.eval<unknown[]>(differencesFromBaseline);
        if (selected.has(name) || differences.length) await browser.shot(join(out, `${stem}-after.png`));
        results.push({ page: name, width, theme, media, differences });
        console.log(`${differences.length ? "FAIL" : "PASS"} ${stem}`);
      }
      }
    }
  }
} finally {
  await browser.close(); server.stop(true);
  writeFileSync(join(out, "computed-styles.json"), JSON.stringify(results, null, 2) + "\n");
}
const failed = results.filter(r => r.differences.length);
const summary = { pages: pages.length, cases: results.length, failures: failed.length, html: "identical after removing dh-control (same random seed for both builds)", fonts: "identical face definitions, persistent registration, all primary weights loaded", control: "baseline-to-baseline checked before each candidate comparison", scope: "server-rendered first paint on every page; print on representative pages; dynamic controls covered by browser tests", widths: [390, 1280], themes: ["light", "dark"], screenshots: selected.size * 16 };
writeFileSync(join(out, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(summary);
if (failed.length) process.exitCode = 1;

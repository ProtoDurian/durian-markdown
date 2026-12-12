// Release regression: the real site fonts and full-width calculator must not squeeze
// names between aligned number/unit boxes. Measure text lines, not CSS strings.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { renderToString } from "react-dom/server";
import React from "react";
import { DhDocument } from "../src/react/index";
import { parse } from "../src/index";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
let dir = "", page: Page | undefined;
beforeAll(async () => {
  if (!enabled) return;
  dir = mkdtempSync(join(tmpdir(), "dh-calc-labels-"));
  const body = renderToString(React.createElement(DhDocument, { doc:parse(await Bun.file(join(import.meta.dir, "calculator-page.md")).text()) }));
  writeFileSync(join(dir, "styles.css"), buildCss());
  const fonts = join(import.meta.dir, "../example/fonts");
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="styles.css"><style>
    @font-face { font-family:Poppins; font-weight:500; src:url(file://${fonts}/poppins-500-latin.woff2) }
    @font-face { font-family:Poppins; font-weight:400; src:url(file://${fonts}/poppins-400-latin.woff2) }
    @font-face { font-family:"IBM Plex Mono"; font-weight:500; src:url(file://${fonts}/ibmplexmono-500-latin.woff2) }
    :root { --font-sans:Poppins,sans-serif; --font-mono:"IBM Plex Mono",monospace; }
    .dh-doc { --font-sans:Poppins,sans-serif; --font-mono:"IBM Plex Mono",monospace; --pc-input-h:32px; }
    @media(pointer:coarse) { .dh-doc .pc-calc { --pc-input-h:44px; } }
    body { margin:0; } main { width:min(1180px,100% - 32px); margin:auto; }
  </style></head><body><main>${body}</main></body></html>`);
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); if (dir) rmSync(dir, { recursive:true, force:true }); });

describe.skipIf(!enabled)("calculator labels keep their words on one line", () => {
  for (const width of [360,375,390,393,412,430,768,780,812,844,852,915,932,1024,1280,1366,1440,1536,1920]) {
    for (const dark of [false,true]) test(`${width}px ${dark ? "dark" : "light"}: names fit without overlapping inputs`, async () => {
      const p = page!;
      await p.viewport(width,1000,width < 600);
      await p.send("Emulation.setEmulatedMedia",{media:"screen",features:[{name:"prefers-color-scheme",value:dark?"dark":"light"}]});
      await p.goto(`file://${join(dir,"index.html")}`);
      await p.eval("document.fonts.ready.then(() => true)");
      const seen = await p.eval<{labels:{text:string;lines:number;inside:boolean;clear:boolean}[];overflow:boolean;height:number}>(`(() => {
        const labels = [...document.querySelectorAll('.pc-lab, .pc-check > span')].map(e => {
          const r=document.createRange(); r.selectNodeContents(e); const rects=[...r.getClientRects()];
          const field=e.closest('.pc-field').getBoundingClientRect(), box=e.closest('.pc-field').querySelector('.pc-box, .pc-select')?.getBoundingClientRect();
          const tops=[]; for(const b of rects) if(!tops.some(t=>Math.abs(t-b.top)<10)) tops.push(b.top);
          return {text:e.textContent,lines:tops.length,
            inside:rects.every(b=>b.left>=field.left-1 && b.right<=field.right+1),
            clear:!box || rects.every(b=>b.right<=box.left+1 || b.bottom<=box.top+1 || b.top>=box.bottom-1)};
        });
        return {labels,overflow:document.documentElement.scrollWidth>innerWidth,height:document.querySelector('.pc-num').getBoundingClientRect().height};
      })()`);
      if (process.env.CALC_SHOTS) {
        mkdirSync(process.env.CALC_SHOTS,{recursive:true});
        const shot=await p.send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true});
        writeFileSync(join(process.env.CALC_SHOTS,`${width}-${dark?"dark":"light"}.png`),Buffer.from(shot.data,"base64"));
        writeFileSync(join(process.env.CALC_SHOTS,`${width}-${dark?"dark":"light"}.json`),JSON.stringify(seen,null,2));
      }
      expect(seen.labels.length).toBeGreaterThan(8);
      for(const label of seen.labels) {
        // The long author-written seeds sentence also wraps in the preview on phones.
        expect(label.lines, label.text).toBeLessThanOrEqual((width<1024 && label.text.startsWith("Seeds per bed")) || (width===360 && label.text==="Price per GB") ? 2 : 1);
        expect(label.inside, label.text).toBe(true);
        expect(label.clear, label.text).toBe(true);
      }
      expect(seen.overflow).toBe(false);
      expect(seen.height).toBe(width<600 ? 44 : 32);
    });
  }
});

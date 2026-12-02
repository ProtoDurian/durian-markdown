import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildCss } from "../../../scripts/build-css";
import { launch } from "../../../scripts/cdp";

test("phone code walks reveal the first focused character while keeping line numbers visible", async () => {
  const root = resolve(import.meta.dir, "../../..");
  mkdirSync(join(root, "dist"), { recursive: true });
  const dir = mkdtempSync(join(root, "dist/walk-phone-"));
  const entry = join(dir, "client.tsx");
  writeFileSync(entry, `import React from 'react';
import { createRoot } from 'react-dom/client';
import { CodeWalk } from ${JSON.stringify(join(root, "src/ui/parts"))};
import { packCode } from ${JSON.stringify(join(root, "src/ui/codewalk"))};
import { plainCode } from ${JSON.stringify(join(root, "src/react/context"))};
import { UI } from ${JSON.stringify(join(root, "src/ui/ui"))};
const words = ['        read(cache);', ' '.repeat(72) + 'write(cache);', ' '.repeat(100) + 'flush(cache);'];
const code = plainCode(words.join('\\n'), 'js');
const make = (animated) => [2,3,1].map((line, i) => ({ file: 'cache.ts', key: 'cache', repo: '', commit: null, lines: [1,3], focus: [line,line], marks: [], code, dedent: 0, note: 'Cache step ' + i, error: null, animated: animated && i > 0 }));
createRoot(document.getElementById('root')).render(<><section id="still"><CodeWalk steps={make(false)} files={{ cache: packCode(code) }} rows={6} ui={UI.en}/></section><section id="animated"><CodeWalk steps={make(true)} rows={6} ui={UI.en}/></section></>);`);
  const built = await Bun.build({ entrypoints: [entry], outdir: join(dir, "assets"), target: "browser", format: "esm" });
  expect(built.success).toBe(true);
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${buildCss()}</style></head><body style="margin:16px"><div class="dh-doc" id="root"></div><script type="module" src="/client.js"></script></body></html>`;
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (req) => new URL(req.url).pathname === "/client.js" ? new Response(Bun.file(join(dir, "assets/client.js")), { headers: { "content-type": "text/javascript" } }) : new Response(html, { headers: { "content-type": "text/html" } }) });
  const page = await launch();
  try {
    for (const width of [390, 360]) {
      await page.viewport(width, 900, true);
      await page.goto(`http://127.0.0.1:${server.port}/`);
      await page.sleep(500);
      for (let step = 0; step < 3; step++) {
        for (const id of ["still", "animated"]) {
          const b = await page.eval<{ char: number; left: number; right: number; gutter: number; numberLeft: number; numberRight: number; scroll: number }>(`(() => {
            const pre = document.querySelector('#${id} pre'), focus = pre.querySelector('[data-focus=true]');
            const walker = document.createTreeWalker(focus, NodeFilter.SHOW_TEXT); let node; let range;
            while (node = walker.nextNode()) { const i = node.textContent.search(/\\S/); if (i < 0) continue; range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + 1); break; }
            const b = pre.getBoundingClientRect(), r = range.getBoundingClientRect(), g = focus.closest('.ch-row').querySelector('.ch-ln').getBoundingClientRect();
            return { char: r.left, left: b.left, right: b.right, gutter: g.width, numberLeft: g.left, numberRight: g.right, scroll: pre.scrollLeft };
          })()`);
          expect(b.char).toBeGreaterThanOrEqual(b.left + b.gutter);
          expect(b.char).toBeLessThan(b.right - 20);
          expect(b.numberLeft).toBeGreaterThanOrEqual(b.left - 1);
          expect(b.numberRight).toBeLessThan(b.right);
          if (step < 2) expect(b.scroll).toBeGreaterThan(100);
          if (step < 2) await page.eval(`document.querySelector('#${id} .btn-go').click()`);
        }
        await page.sleep(800);
      }
    }
  } finally { await page.close(); server.stop(true); rmSync(dir, { recursive: true, force: true }); }
}, 60_000);

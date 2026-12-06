// A hover card opened by the tap that focused its thing stays open when that tap's click comes late (pass 17, phone review).
// A browser focuses a button at the press and clicks at the release; a press held 900 ms (or WebKit's late click, seen at
// about 800 ms) used to close the card the same tap had just opened, so "every second tap worked". The next tap closes it,
// and a keyboard Enter on a card that has been open a while still closes it. Real browser (hydrated); skipped when
// google-chrome is not installed, or with DH_CDP_TEST=0.
import React from "react";
import { expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { renderToString } from "react-dom/server";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { documentJson } from "../src/react/hydrate";
import { buildCss } from "../scripts/build-css";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const root = resolve(import.meta.dir, "..");
const SRC = '# Queues\n\n```compare title="Which queue?"\noptions: Redis Streams, Kafka, SQS\nOrdering: yes, yes, partial (FIFO queues only)\nRuns itself: no, no, yes\n```\n';

test.skipIf(!withBrowser)("a long press opens the card and keeps it open; the next tap closes it; Enter after a while closes it", async () => {
  const doc = parse(SRC, { path: "p.dh.md" });
  const dir = mkdtempSync(join(tmpdir(), "dh-pop-press-"));
  let page: Page | undefined, server: ReturnType<typeof Bun.serve> | undefined;
  try {
    const built = await Bun.build({ entrypoints: [join(root, "example/client.tsx")], outdir: dir, target: "browser", format: "esm", splitting: true, minify: true, naming: { entry: "[name].[ext]", chunk: "c-[hash].[ext]" }, define: { "process.env.NODE_ENV": '"production"' } });
    expect(built.success).toBe(true);
    const css = buildCss() + readFileSync(join(root, "example/site.css"), "utf8");
    const html = `<!doctype html><html class="fonts-ready"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><script type="module" src="/client.js"></script></head><body><main class="ex-main"><div id="dh-root">${renderToString(<DhDocument doc={doc} />)}</div></main><script type="application/json" id="dh-doc">${documentJson(doc)}</script></body></html>`;
    server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
      const path = new URL(req.url).pathname;
      const headers = { "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'" };
      if (path === "/") return new Response(html, { headers: { ...headers, "content-type": "text/html" } });
      if (path === "/style.css") return new Response(css, { headers: { ...headers, "content-type": "text/css" } });
      if (/^\/[a-z0-9-]+\.js$/.test(path)) return new Response(Bun.file(join(dir, path.slice(1))), { headers: { ...headers, "content-type": "text/javascript" } });
      return new Response(null, { status: 404 });
    } });
    const { launch } = await import("../scripts/cdp");
    page = await launch();
    await page.viewport(1280, 900);
    await page.goto("http://127.0.0.1:" + server.port + "/");
    await page.eval(`new Promise((r) => { const t0 = Date.now(); const go = () => document.querySelector('#dh-root .cmp-note') && document.querySelector('#dh-root')._reactRootContainer !== undefined || Date.now() - t0 > 3000 ? r(true) : setTimeout(go, 50); go(); })`);
    await page.sleep(800); // hydration
    const r = await page.eval<{ x: number; y: number }>(`(() => { const b = document.querySelector('.cmp-note').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    const isOpen = () => page!.eval<boolean>(`!!document.querySelector('.dh-pop')`);
    // a press held 900 ms: focus (which opens the card) at the press, the click at the release
    await page.mouse("mousePressed", r.x, r.y, "left", 1);
    await page.sleep(900);
    await page.mouse("mouseReleased", r.x, r.y, "left", 0);
    await page.sleep(200);
    expect(await isOpen()).toBe(true);
    // the next tap on the same thing closes it
    await page.mouse("mousePressed", r.x, r.y, "left", 1); await page.mouse("mouseReleased", r.x, r.y, "left", 0);
    await page.sleep(200);
    expect(await isOpen()).toBe(false);
    // keyboard: focus opens it; Enter a while later closes it (the 500 ms rule is kept for keys)
    await page.eval(`document.body.focus(); document.activeElement.blur(); document.querySelector('.cmp-note').focus()`);
    await page.sleep(100);
    expect(await isOpen()).toBe(true);
    await page.sleep(700);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await page.sleep(200);
    expect(await isOpen()).toBe(false);
  } finally { await page?.close(); server?.stop(true); rmSync(dir, { recursive: true, force: true }); }
}, 120000);

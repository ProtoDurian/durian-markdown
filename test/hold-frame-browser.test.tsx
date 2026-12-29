// The default Frame puts the Turn marker first. A custom prefix is host chrome and stays visible during hold.
import React from "react";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { which } from "bun";
import { parse } from "../src/index";
import { DhDocument, type Slots } from "../src/react/index";
import { TurnContext } from "../src/react/hydrate";
import { buildCss } from "../scripts/build-css";
import { launch, type Page } from "../scripts/cdp";

const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
let page: Page | undefined, server: ReturnType<typeof Bun.serve> | undefined;
const Frame: Slots["Frame"] = ({ block, children }) => <figure className="part" data-dh-part={block.type}>
  <figcaption id="host-prefix">Host caption before the children</figcaption>
  {children}
  <p id="host-suffix">Host caption after the children</p>
</figure>;
beforeAll(async () => {
  if (!enabled) return;
  const html = renderToString(<TurnContext.Provider value={null}><DhDocument doc={parse('```terminal\n$ echo ready\nready\n```\n')} slots={{ Frame }} /></TurnContext.Provider>);
  const css = buildCss();
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch() { return new Response(`<!doctype html><html><head><style>${css}</style></head><body>${html}</body></html>`, { headers: { "Content-Type": "text/html" } }); } });
  page = await launch();
}, 120000);
afterAll(async () => { await page?.close(); server?.stop(true); });

test.skipIf(!enabled)("a prefix before custom Frame children stays visible while following content is held", async () => {
  await page!.goto(`http://127.0.0.1:${server!.port}/`);
  const first = await page!.eval(`(() => { const f=document.querySelector('figure.part'),m=f.querySelector(':scope > .dh-turn'),suffix=document.getElementById('host-suffix');return {kind:f.dataset.dhPart,markerAfterCaption:m.previousElementSibling.id==='host-prefix',prefix:getComputedStyle(document.getElementById('host-prefix')).visibility,suffix:getComputedStyle(suffix).visibility,fallback:getComputedStyle(suffix).animationName};})()`);
  expect(first).toEqual({ kind: "terminal", markerAfterCaption: true, prefix: "visible", suffix: "hidden", fallback: "dh-late" });
  await page!.eval(`document.querySelector('figure.part').setAttribute('data-dh-shown','live')`);
  expect(await page!.eval<string>(`getComputedStyle(document.getElementById('host-suffix')).visibility`)).toBe("visible");
});

test.skipIf(!enabled)("with browser scripting disabled, pending content is visible immediately", async () => {
  try {
    await page!.send("Emulation.setScriptExecutionDisabled", { value: true });
    await page!.goto(`http://127.0.0.1:${server!.port}/`);
    await page!.send("DOM.enable"); await page!.send("CSS.enable");
    const { root } = await page!.send("DOM.getDocument");
    const { nodeId } = await page!.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#host-suffix" });
    expect(nodeId).toBeGreaterThan(0);
    const { computedStyle } = await page!.send("CSS.getComputedStyleForNode", { nodeId });
    expect(computedStyle.find((p: { name: string }) => p.name === "visibility")?.value).toBe("visible");
  } finally { await page!.send("Emulation.setScriptExecutionDisabled", { value: false }); }
});

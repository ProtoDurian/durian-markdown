import React from "react";
import { renderToString } from "react-dom/server";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { TurnContext } from "../src/react/hydrate";
import { taskBlock } from "../example/host-block";

async function inspect(html: string) {
  let markers = 0, prefixes = 0, markerChildren = 0, directKeys = 0;
  await new HTMLRewriter()
    .on("figure.part > .dh-turn", { element() { markers++; } })
    .on("figure.part > .dh-turn:not(:first-child)", { element() { prefixes++; } })
    .on("figure.part > .dh-turn > *", { element() { markerChildren++; } })
    .on("figure.part > .chart-mark-key", { element() { directKeys++; } })
    .transform(new Response(html)).text();
  if (prefixes || markerChildren || directKeys) throw new Error(`hold marker contract: ${prefixes} prefixes, ${markerChildren} marker children, ${directKeys} unwrapped keys`);
  return markers;
}

test("the built-in frame contract detects a planted prefix", async () => {
  expect(await inspect('<figure class="part"><span class="dh-turn"></span><div>drawing</div></figure>')).toBe(1);
  await expect(inspect('<figure class="part"><figcaption>prefix</figcaption><span class="dh-turn"></span><div>drawing</div></figure>')).rejects.toThrow("hold marker contract");
});

test("built-in frames keep the empty marker first and legend keys inside the drawing in every fixture", async () => {
  const root = join(import.meta.dir, "../fixtures"), all = [...new Bun.Glob("**/*.md").scanSync({ cwd: root })].sort();
  const only = process.env.DH_FRAME_FIXTURE ? new RegExp(process.env.DH_FRAME_FIXTURE) : null;
  const selected = all.filter((name) => !only || only.test(name));
  let markers = 0;
  for (const name of selected) {
    const doc = parse(readFileSync(join(root, name), "utf8"), { blocks: [taskBlock] });
    const html = renderToString(<TurnContext.Provider value={null}><DhDocument doc={doc} blocks={[taskBlock]} /></TurnContext.Provider>);
    try { markers += await inspect(html); } catch (error) { throw new Error(`${name}: ${String(error)}`); }
  }
  console.log(JSON.stringify({ frameFixtures: selected.length, discoveredFixtures: all.length, markers }));
  expect(selected.length).toBeGreaterThan(0);
  expect(markers).toBeGreaterThan(only ? 0 : 20);
}, 180000);

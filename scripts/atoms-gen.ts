#!/usr/bin/env bun
// Write src/engine/render/atoms.data.ts: the declarations the stage's shapes repeat, each of which becomes a class of the
// package stylesheet (src/engine/render/atoms.ts). The corpus is the package's own fixtures, drawn with no table; a
// declaration used MIN times or more goes in, the most used first (so the class names are stable for a given corpus).
//   bun scripts/atoms-gen.ts
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { DhDocument } from "../src/react/index";
import { parse } from "../src/index";
import { useAtomTable } from "../src/engine/render/atoms";
import { fixtures } from "../test/helpers";

const MIN = 3;
export function corpusDeclarations(): Map<string, number> {
  useAtomTable([]);
  const count = new Map<string, number>();
  try {
    for (const dir of ["", "format"]) for (const f of fixtures(dir)) {
      const h = renderToString(React.createElement(DhDocument, { doc: parse(f.text) as any }));
      for (const svg of h.matchAll(/<svg class="stg-svg[^"]*"[^>]*>([\s\S]*?)<\/svg>/g)) for (const m of svg[1].matchAll(/ style="([^"]*)"/g)) for (const d of m[1].split(/;(?![^()]*\))/)) if (d) count.set(d, (count.get(d) ?? 0) + 1);
    }
  } finally { useAtomTable(null); }
  return count;
}
if (import.meta.main) {
  const list = [...corpusDeclarations()].filter(([, n]) => n >= MIN).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([d]) => d.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&"));
  const body = `// made by scripts/atoms-gen.ts: do not edit by hand\nexport const ATOMS: readonly string[] = [\n${list.map((d) => `  ${JSON.stringify(d)},`).join("\n")}\n];\n`;
  writeFileSync(join(resolve(import.meta.dir, ".."), "src/engine/render/atoms.data.ts"), body);
  console.log(`${list.length} declarations`);
}

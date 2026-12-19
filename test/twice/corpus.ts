import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import type { ParseOptions } from "../../src/index";

export const ROOT = resolve(import.meta.dir, "../..");
const read = (file: string) => readFileSync(resolve(ROOT, file), "utf8");
export interface TwiceCase { name: string; source: string; file?: string; options?: ParseOptions }
const fixture = (name: string, file: string): TwiceCase => ({ name, file, source: read(file) });
/** Real author samples, plus the Format fixtures for the built-in parts. */
export function corpus(): TwiceCase[] {
  const folders = readdirSync(resolve(ROOT, "src/parts"), { withFileTypes: true })
    .filter(e => e.isDirectory() && !["kit", "generated"].includes(e.name))
    .map(e => fixture(e.name, `src/parts/${e.name}/sample.md`));
  const format: Record<string, string> = {
    tabs: "05-tabs", accordion: "06-accordion", human: "07-human-only-segment",
    chart: "31-chart-with-controls", tierlist: "32-tier-list", alignment: "35-alignment-grid",
    filetree: "40-file-tree-with-steps", editor: "42-editor", terminal: "43-terminal",
    codewalk: "44-code-walk-with-inline-code", animation: "47-animation-the-engine",
    stage: "60-animation-by-a-new-author-a-queue-with-workers",
    state: "90-state-diagram", class: "91-class-diagram", er: "92-er-diagram",
    toc: "04-table-of-contents", "chart-steps": "74-chart-steps",
  };
  return [...folders, ...Object.entries(format).map(([name, file]) => fixture(name, `fixtures/format/${file}.dh.md`)),
    { name: "columns", source: ":::columns\n## Left\nOne\n## Right\nTwo\n:::\n" },
    { name: "markdown", source: "# Same heading\n\n[Jump](#same-heading)\n\n## Same heading\n\n| Name | Value |\n|---|---|\n| A | 1 |\n\nFootnote[^one].\n\n[^one]: A footnote.\n" },
    { name: "human-id", source: ":::human #person\nA person.\n:::\n" },
    { name: "svg", source: '[[svg:sample "A drawing"]]', options: { resolveReference: () => ({ state: "ready", part: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect id="box" width="100" height="60" fill="green"/></svg>' }) } },
    { name: "interactive", source: '[[interactive:counter "Counter"]]', options: { resolveReference: () => ({ state: "ready", part: '@html\n<button id="counter">0</button>\n@script\nconst counter = document.getElementById("counter"); counter.onclick = () => { counter.textContent = String(Number(counter.textContent) + 1); };\n@fallback\nA counter.' }) } },
    { name: "llm", source: 'Visible.\n\n:::llm\nOnly a model reads this.\n:::\n' },
    { name: "media-loader", source: '![A host image](media:twice.png)', options: { mediaPrefixes: ["media:"] } },
  ];
}

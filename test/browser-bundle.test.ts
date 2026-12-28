// What a page that only shows a document loads. The server parses and draws; the page script hydrates the finished document, so
// it needs neither the Markdown reader nor KaTeX (a formula is parsed into a tree on the server). One import from
// markdown.ts, or a name taken from the package's root, once brought both: 200 KB gzipped, about a fifth of the first load.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { passOn } from "../scripts/re-export";

const PKG = resolve(import.meta.dir, "..");
const HOSTED = ["react", "react-dom", "react/jsx-runtime", "react-dom/client", "leaflet", "maplibre-gl", "@googlemaps/js-api-loader", "kokoro-js"];
let dir = "";
beforeAll(async () => {
  dir = mkdtempSync(join(PKG, "node_modules/.cache-bundle-"));   // inside the package, so that its dependencies are found
  const built = Bun.spawnSync([process.execPath, "scripts/build.ts", "--out", join(dir, "dist")], { cwd: PKG, stderr: "pipe" });
  if (!built.success) throw new Error(built.stderr.toString());
}, 120_000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

/** the files a page loads at once (not what a part loads later), as one text */
async function firstLoad(code: string): Promise<string> {
  const entry = join(dir, "page.ts");
  writeFileSync(entry, code);
  const r = await Bun.build({ entrypoints: [entry], splitting: true, format: "esm", minify: true, target: "browser", external: HOSTED, define: { "process.env.NODE_ENV": '"production"' } });
  if (!r.success) throw new Error(r.logs.join("\n"));
  const files = new Map<string, string>();
  for (const o of r.outputs) files.set(o.path.split("/").pop()!, await o.text());
  const seen = new Set<string>(), visit = (f: string) => {
    if (seen.has(f) || !files.has(f)) return;
    seen.add(f);
    for (const m of files.get(f)!.matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[^"';()]*?\s*from\s*)?["']\.\/([^"']+)["']/g)) visit(m[1]);
  };
  visit("page.js");
  return [...seen].map((f) => files.get(f)!).join("\n");
}
const KATEX = "KaTeX parse error", READER = "html_inline";   // words only the maths library and only the Markdown reader hold

describe("the first load of a page that shows a finished document", () => {
  // src: what Bun takes; dist: what every other bundler takes, and Bun for a browser
  for (const [label, at] of [["src", () => join(PKG, "src")], ["dist", () => join(dir, "dist")]] as const) {
    const page = (names: string) => `import { hydrateDocument } from ${JSON.stringify(join(at(), "react/hydrate"))}; ${names ? `import { ${names} } from ${JSON.stringify(join(at(), "index"))};` : ""} console.log(hydrateDocument${names ? ", " + names : ""});`;
    test(`${label}: hydration alone, and with a host's helpers from the package's root, has no Markdown reader and no KaTeX`, async () => {
      for (const names of ["", "defineBlock, defineInline, defaultUrlPolicy, inlineText, VERSION"]) {
        const js = await firstLoad(page(names));
        expect(js.length, names).toBeGreaterThan(500_000);     // the parts are there
        expect(js.includes(KATEX), names).toBe(false);
        expect(js.includes(READER), names).toBe(false);
      }
    }, 60_000);
    test(`${label}: a page that parses still has both`, async () => {
      const js = await firstLoad(page("parse"));
      expect(js.includes(KATEX)).toBe(true);
      expect(js.includes(READER)).toBe(true);
    }, 60_000);
  }
  test("dist/index.js gives the names src/index.ts gives", async () => {
    const [a, b] = await Promise.all([import(join(PKG, "src/index.ts")), import(join(dir, "dist/index.js"))]);
    expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
    expect(b.PART_NAMES).toEqual(a.PART_NAMES);
  });
});

describe("passOn: an entry's passed-on names", () => {
  test("a name the entry only passes on is exported from its file; one it uses, and one under two names, stay right", () => {
    expect(passOn('import { a2, b2 } from "./c.js";\nimport"./d.js";\nexport { a2 as a, b2 as b };\n')).toBe('export { a2 as a, b2 as b } from "./c.js";\nimport"./d.js";\n\n');
    expect(passOn('import { a2, b2 } from "./c.js";\nvar x = [...a2];\nexport { x, a2 as a, b2 as b };\n')).toBe('import { a2 } from "./c.js";\nexport { b2 as b } from "./c.js";\nvar x = [...a2];\nexport { x, a2 as a };\n');
    expect(passOn('import { a2 } from "./c.js";\nexport { a2 as a, a2 as z };\n')).toBe('export { a2 as a, a2 as z } from "./c.js";\n\n');
  });
  test("a package's name and a file with no exports stay as they are", () => {
    for (const s of ['import { a } from "react";\nexport { a };\n', 'import { a } from "./c.js";\na();\n']) expect(passOn(s)).toBe(s);
  });
});

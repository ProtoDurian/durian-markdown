// Build one proof site with all Suspense boundaries ready, using the same pattern as src/diff/html.ts.
// The temporary builder lives beside example/build.tsx so all relative paths stay unchanged.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const [root, output] = process.argv.slice(2).map(p => resolve(p));
if (!root || !output) throw Error("expected repository root and output directory");
const source = readFileSync(join(root, "example/build.tsx"), "utf8").replace(/^#![^\n]*\n/, "");
const match = /const html = renderToString\((<DhDocument[^;]+\/>)\);/.exec(source);
if (!match) throw Error("the example HTML render site changed");
const warm = `
async function proofWarm(element: React.ReactElement) {
  const server: any = await import("react-dom/server");
  const errors: string[] = [];
  const options = { onError(error: unknown) { console.error("proof SSR error", error); errors.push(String(error)); } };
  if (typeof server.renderToPipeableStream === "function") {
    const { Writable } = await import("node:stream");
    await new Promise<void>((resolve, reject) => {
      const pipe = server.renderToPipeableStream(element, { ...options,
        onAllReady() { pipe.pipe(new Writable({write(_c,_e,cb){cb();}})); resolve(); }, onShellError: reject });
    });
  } else {
    const stream = await server.renderToReadableStream(element, options);
    await stream.allReady; await stream.cancel?.();
  }
  if (errors.length) throw Error("proof SSR failed: " + errors.join("; "));
}
`;
const temporary = join(root, "example/.css-rule-tails-proof-build.tsx");
try {
  writeFileSync(temporary, warm + source.replace(match[0], `await proofWarm(${match[1]});\n  ${match[0]}`));
  const result = Bun.spawnSync([process.execPath, "--preload", join(import.meta.dir, "css-rule-tails-proof-seed.ts"), temporary, output], {
    // Earlier development tests may have populated Bun's shared TSX cache with jsxDEV imports.
    env: { ...process.env, NODE_ENV: "production", BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0" }, stdout: "inherit", stderr: "inherit",
  });
  process.exitCode = result.exitCode ?? 1;
} finally {
  rmSync(temporary, { force: true });
}

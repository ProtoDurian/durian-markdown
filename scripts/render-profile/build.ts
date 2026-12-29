import { resolve } from "node:path";
const target = resolve(process.argv[2]);
const build = await Bun.build({
  entrypoints: [resolve(target, "scripts/render-profile/entry.tsx")],
  outdir: resolve(target, "dist/render-profile"),
  naming: "entry.js", target: "browser", minify: false,
  jsx: { runtime: "automatic", development: false },
  define: { "process.env.NODE_ENV": '"production"' },
});
if (!build.success) throw Error(build.logs.join("\n"));

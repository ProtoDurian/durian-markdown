// Build the base revision's stylesheet from its own inputs, and the candidate from this checkout.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildCss } from "../build-css";

const root = resolve(import.meta.dir, "../.."), out = resolve("css-gate-out");
const base = process.env.CSS_BASE_REF ?? "origin/main";
const run = (args: string[]) => {
  const result = Bun.spawnSync(["git", "-C", root, ...args], { stdout: "pipe", stderr: "inherit" });
  if (result.exitCode) throw new Error(`git ${args[0]} failed`);
  return result.stdout.toString().trim();
};
const files = run(["ls-tree", "-r", "--name-only", base, "scripts/build-css.ts", "src"]).split("\n")
  .filter((f) => /(^scripts\/build-css.ts$|\.css$|\/generated\/css\.ts$|\/atoms(?:\.data)?\.ts$)/.test(f));
const temp = mkdtempSync(join(tmpdir(), "dh-css-base-"));
try {
  // A tar reader can exit before consuming archive padding. Passing a live Bun stream can then raise EPIPE after
  // a successful extraction; use a complete file so producer/consumer scheduling cannot fail the CI setup.
  const archive = join(temp, "base.tar");
  run(["archive", "--format=tar", `--output=${archive}`, base, ...files]);
  const extract = Bun.spawnSync(["tar", "-xf", archive, "-C", temp], { stdout: "inherit", stderr: "inherit" });
  if (extract.exitCode) throw new Error("base CSS inputs could not be extracted");
  const previous = await import(join(temp, "scripts/build-css.ts"));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "before.css"), previous.buildCss());
  writeFileSync(join(out, "after.css"), buildCss());
  writeFileSync(join(out, "revisions.json"), JSON.stringify({ base: run(["rev-parse", base]), head: run(["rev-parse", "HEAD"]) }, null, 2) + "\n");
} finally {
  rmSync(temp, { recursive: true, force: true });
}

// Runs one shard of the test suite: `bun scripts/test-shard.ts <index> <count>` (index from 1). The same files as
// `bun run test`. Files are dealt by weight so the shards take about the same time: the slow files (seconds measured in
// CI, below) go first, each to the lightest shard, then every other file (weight 2) the same way. Ties go to the lower
// shard and the files are sorted first, so the deal is the same on every machine. CI runs the shards side by side.
const [index, count] = process.argv.slice(2).map(Number);
export {};
if (!Number.isInteger(index) || !Number.isInteger(count) || index < 1 || index > count) {
  console.error("usage: bun scripts/test-shard.ts <index> <count>   (1 <= index <= count)");
  process.exit(2);
}
// seconds per file in CI (Dec 2026); a file not listed counts 2. Update when a file gets much slower.
const SLOW: Record<string, number> = {
  "./test/engine/polish/place-p21c-graph.test.tsx": 520, "./test/engine/polish/place-p21c-graph-stage.test.tsx": 245,
  "./test/engine/polish/place-p21b-cards.test.tsx": 240, "./test/engine/lanes/chips-off-lines.test.ts": 106,
  "./test/media-phone-browser.test.ts": 102, "./test/engine/render/appear-before-move.test.tsx": 102,
  "./test/diff/view-round3-browser.test.ts": 102, "./src/parts/sankey/labels.test.tsx": 74,
  "./test/diff/view-browser.test.ts": 59, "./test/engine/polish/place-p21-gap.test.tsx": 58,
  "./test/diff/view-split-fit-browser.test.ts": 53, "./test/engine/render/say-off-lines.test.tsx": 50,
  "./test/engine/render/appear-before-move-3d.test.ts": 45, "./test/engine/lanes/wires-apart.test.ts": 45,
  "./test/cdp.test.ts": 44, "./test/match-engine-llm.test.ts": 42, "./test/p18-lane-a2-browser.test.tsx": 41,
  "./test/engine/css-sinks-engine.test.tsx": 38, "./test/media-loader-browser.test.ts": 37,
  "./test/pdf-edit-browser.test.ts": 32, "./test/diff/view-split-browser.test.ts": 32,
  "./test/late-net-browser.test.ts": 90,
};
const roots = ["test", "src/parts", "src/node"];
const files: string[] = [];
for (const root of roots)
  for await (const f of new Bun.Glob("**/*.test.{ts,tsx}").scan({ cwd: root })) files.push(`./${root}/${f}`);
files.sort();
const weight = (f: string) => SLOW[f] ?? 2;
const order = [...files].sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1));
const load = new Array<number>(count).fill(0), deal = new Map<string, number>();
for (const f of order) { let k = 0; for (let i = 1; i < count; i++) if (load[i] < load[k]) k = i; load[k] += weight(f); deal.set(f, k); }
const mine = files.filter((f) => deal.get(f) === index - 1);
console.log(`shard ${index}/${count}: ${mine.length} of ${files.length} test files (weight ${load[index - 1]} of ${load.reduce((a, b) => a + b, 0)})`);
const run = Bun.spawnSync(["bun", "test", ...mine], { stdout: "inherit", stderr: "inherit" });
process.exit(run.exitCode ?? 1);

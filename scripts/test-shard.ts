// Runs one shard of the test suite: `bun scripts/test-shard.ts <index> <count>` (index from 1). The same files as
// `bun run test`, sorted, dealt round robin so slow fixture files spread out. CI runs the shards side by side.
const [index, count] = process.argv.slice(2).map(Number);
export {};
if (!Number.isInteger(index) || !Number.isInteger(count) || index < 1 || index > count) {
  console.error("usage: bun scripts/test-shard.ts <index> <count>   (1 <= index <= count)");
  process.exit(2);
}
const roots = ["test", "src/parts", "src/node"];
const files: string[] = [];
for (const root of roots)
  for await (const f of new Bun.Glob("**/*.test.{ts,tsx}").scan({ cwd: root })) files.push(`./${root}/${f}`);
files.sort();
const mine = files.filter((_, i) => i % count === index - 1);
console.log(`shard ${index}/${count}: ${mine.length} of ${files.length} test files`);
const run = Bun.spawnSync(["bun", "test", ...mine], { stdout: "inherit", stderr: "inherit" });
process.exit(run.exitCode ?? 1);

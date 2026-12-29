// Runs one shard of the test suite: `bun scripts/test-shard.ts <index> <count>` (index from 1). The same files as
// `bun run test`. Files are dealt by weight so the shards take about the same time: the slow files (seconds measured in
// CI, below) go first, each to the lightest shard, then every other file (weight 0.5) the same way. Ties go to the lower
// shard and the files are sorted first, so the deal is the same on every machine. CI runs the shards side by side.
// With `--list` it only prints the files of the shard, and runs nothing.
const args = process.argv.slice(2), list = args.includes("--list"), [index, count] = args.filter((a) => a !== "--list").map(Number);
export {};
if (!Number.isInteger(index) || !Number.isInteger(count) || index < 1 || index > count) {
  console.error("usage: bun scripts/test-shard.ts <index> <count> [--list]   (1 <= index <= count)");
  process.exit(2);
}
// seconds per file in CI: the middle of four runs on 28 Dec 2026, from the time stamps in their logs. Every file from 5 s up is
// here; the others take 0.5 s on average. Update when a file gets much slower or a new slow one comes, or one shard waits for it.
const SLOW: Record<string, number> = {
  "./test/engine/polish/place-p21c-graph.test.tsx": 335, "./test/engine/polish/place-p21c-graph-stage.test.tsx": 234,
  "./test/pie-click-browser.test.ts": 203, "./test/band/writer-camera-browser.test.ts": 145, "./test/band/speed-browser.test.ts": 14, "./test/band/player-browser.test.ts": 180,
  "./test/wake-near-browser.test.ts": 156, "./test/funnel-style-browser.test.ts": 146,
  "./test/first-paint-final-browser.test.ts": 141, "./test/engine/polish/place-p21b-cards.test.tsx": 116,
  "./test/late-net-browser.test.ts": 109, "./test/media-phone-browser.test.ts": 105,
  "./test/diff/view-round3-browser.test.ts": 101, "./test/band/caption-loop-browser.test.ts": 83,
  "./test/funnel-phone-browser.test.ts": 75, "./test/engine/render/appear-before-move.test.tsx": 71, "./test/engine/render/still-words.test.ts": 70,
  "./src/parts/sankey/labels.test.tsx": 70, "./test/engine/lanes/chips-off-lines.test.ts": 67,
  "./test/tooltip-clear-browser.test.ts": 62, "./test/media-viewer-browser.test.ts": 61,
  "./test/diff/view-browser.test.ts": 60, "./test/diff/view-split-fit-browser.test.ts": 53,
  "./test/step-row-fit-browser.test.ts": 53, "./test/engine/css-sinks-engine.test.tsx": 52,
  "./test/match-engine-llm.test.ts": 52, "./test/cdp.test.ts": 44, "./test/p18-lane-a2-browser.test.tsx": 43,
  "./test/media-loader-browser.test.ts": 39, "./test/fold-layouts-browser.test.ts": 38,
  "./test/fold-widths-browser.test.ts": 35, "./test/pdf-edit-browser.test.ts": 34,
  "./test/diff/view-split-browser.test.ts": 33, "./test/font-late-browser.test.ts": 33,
  "./test/example-views.test.ts": 32, "./test/annot-pins-browser.test.ts": 31,
  "./test/engine/polish/place-p21-gap.test.tsx": 31, "./test/gallery-carousel-browser.test.ts": 31,
  "./test/p21j-ui-browser.test.ts": 31, "./test/engine/render/appear-before-move-3d.test.ts": 30,
  "./test/example-media.test.ts": 29, "./test/mermaid-removed.test.tsx": 29,
  "./test/engine/render/say-off-lines.test.tsx": 28, "./test/p18-lane-a-browser.test.tsx": 25,
  "./test/audio-seek.test.tsx": 21, "./test/engine/lanes/wires-apart.test.ts": 21,
  "./test/funnel-card-title-browser.test.ts": 21, "./test/slim-tap-browser.test.tsx": 21,
  "./test/diff/view-pair-browser.test.ts": 20, "./test/engine/polish/place-p21-lanes.test.tsx": 20,
  "./test/wake-tap-target-browser.test.ts": 19, "./test/calculator-label-browser.test.ts": 18,
  "./test/log-options-browser.test.ts": 18, "./test/data-viewers-browser.test.ts": 17,
  "./test/anim-appear-before-move.test.tsx": 16, "./test/engine/render/step-follow.test.tsx": 16,
  "./test/map-gesture-browser.test.ts": 16, "./test/weight-hydration-json.test.tsx": 15,
  "./test/codewalk-wrap-browser.test.ts": 14, "./test/engine/lanes/chip-key.test.tsx": 14,
  "./test/p19-e-compare-browser.test.tsx": 14, "./test/calculator-phone-browser.test.ts": 13,
  "./test/engine/render/glide-ends.test.tsx": 12, "./test/engine/render/play-no-follow.test.tsx": 12,
  "./test/engine/render/zoom3d.test.tsx": 12, "./test/p18-f2-browser.test.tsx": 12, "./test/render.test.tsx": 12,
  "./test/stage/package-stage.test.ts": 12, "./test/engine/core-charts/p19-tags.test.ts": 11,
  "./test/file-badges.test.tsx": 11, "./test/sankey-hover-browser.test.ts": 11, "./test/anim-budget.test.ts": 10,
  "./test/engine/lanes/lanes.test.ts": 10, "./test/engine/lanes/model-words.test.ts": 10,
  "./test/engine/parse/migrate-compile.test.ts": 10, "./test/engine/render/camera-glide.test.tsx": 10,
  "./test/map-globe-switch-browser.test.ts": 10, "./test/calculator-browser.test.ts": 9,
  "./test/chart-kinds-reduced-browser.test.ts": 9, "./test/columns-browser.test.ts": 9,
  "./test/engine/core-charts/p20-annot.test.ts": 8, "./test/engine/render/codewalk-phone.test.tsx": 8,
  "./test/grids-browser.test.ts": 8, "./test/lottie-host.test.ts": 8, "./test/popover-long-press.test.tsx": 8,
  "./test/print-example.test.tsx": 8, "./test/twice/ids.test.tsx": 8, "./test/animation-v10.test.ts": 7,
  "./test/calendar-readable.test.tsx": 7, "./test/engine/lanes/chips.test.ts": 7,
  "./test/engine/polish/place-p21-svg.test.tsx": 7, "./test/fishbone-paint.test.tsx": 7,
  "./test/math-fonts.test.tsx": 7, "./test/table-breakout.test.ts": 7, "./test/weather-fit.test.tsx": 7,
  "./test/cite-card-place-browser.test.tsx": 6, "./test/diff-views-browser.test.ts": 6,
  "./test/engine/gate2/print.test.tsx": 6, "./test/linear.test.ts": 6, "./test/media-selector-browser.test.ts": 6,
  "./test/shade3d-browser.test.tsx": 6, "./test/slots.test.tsx": 6, "./test/stage/v11-stage-budget-perstage.test.ts": 6,
  "./test/stage/v11-stage-route-budget.test.ts": 6, "./test/calculator-compact-browser.test.ts": 5,
  "./test/diff-http-browser.test.ts": 5, "./test/engine/marks-browser.test.tsx": 5, "./test/flame-browser.test.ts": 5,
  "./test/legend-tap-browser.test.ts": 5, "./test/map-backdrop-browser.test.ts": 5, "./test/markdown-work.test.ts": 5,
  "./test/print-panels.test.ts": 5,
};
const roots = ["test", "src/parts", "src/node"];
const files: string[] = [];
for (const root of roots)
  for await (const f of new Bun.Glob("**/*.test.{ts,tsx}").scan({ cwd: root })) files.push(`./${root}/${f}`);
files.sort();
const weight = (f: string) => SLOW[f] ?? 0.5;
const order = [...files].sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1));
const load = new Array<number>(count).fill(0), deal = new Map<string, number>();
for (const f of order) { let k = 0; for (let i = 1; i < count; i++) if (load[i] < load[k]) k = i; load[k] += weight(f); deal.set(f, k); }
const mine = files.filter((f) => deal.get(f) === index - 1);
if (list) { console.log(mine.join("\n")); process.exit(0); }
console.log(`shard ${index}/${count}: ${mine.length} of ${files.length} test files (weight ${load[index - 1]} of ${load.reduce((a, b) => a + b, 0)})`);
const run = Bun.spawnSync(["bun", "test", ...mine], { stdout: "inherit", stderr: "inherit" });
process.exit(run.exitCode ?? 1);

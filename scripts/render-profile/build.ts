import { resolve } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";
const target = resolve(process.argv[2]);
const detailed = process.argv[3] === "profile", instrumented: Record<string, number> = {};
const labels: Record<string, Record<string, string>> = {
  "src/react/document.tsx": { DocumentView: "document.render", Blocks: "blocks.render" },
  "src/react/markdown.tsx": { Md: "markdown.render", Inline: "inline.render" },
  "src/ui/speed.ts": { SpeedScope: "speed.scope" },
  "src/ui/frame-box.ts": { roomOf: "room.measure" },
  "src/ui/measure.ts": { nextFrame: "frame.schedule" },
};
const plugins: Bun.BunPlugin[] = detailed ? [{ name: "explicit-profile-intervals", setup(build) {
  build.onLoad({ filter: /[/\\]src[/\\](react[/\\](document|markdown|table-more|pause-away)\.tsx?|ui[/\\](speed|frame-box|measure)\.tsx?)$/ }, args => {
    let source = readFileSync(args.path, "utf8");
    const name = args.path.slice(target.length + 1).replaceAll("\\", "/"), file = ts.createSourceFile(args.path, source, ts.ScriptTarget.Latest, true, args.path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const edits: { start: number; end: number; text: string }[] = [];
    const wrap = (body: ts.ConciseBody, label: string) => {
      instrumented[label] = (instrumented[label] ?? 0) + 1;
      const start = body.getStart(file), end = body.end, inner = ts.isBlock(body) ? source.slice(start + 1, end - 1) : `return (${source.slice(start, end)});`;
      edits.push({ start, end, text: `{ const __dmStart = performance.now(); try { ${inner} } finally { const __dmEnd = performance.now(); (globalThis as any).__dmIntervals?.push({ label: ${JSON.stringify(label)}, start: __dmStart, end: __dmEnd }); } }` });
    };
    const visit = (node: ts.Node) => {
      if (ts.isFunctionDeclaration(node) && node.name && node.body && labels[name]?.[node.name.text]) wrap(node.body, labels[name][node.name.text]);
      if ((name === "src/react/table-more.ts" || name === "src/react/pause-away.ts") && ts.isCallExpression(node) && node.expression.getText(file) === "useEffect") {
        const callback = node.arguments[0];
        if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) wrap(callback.body, name.includes("table-more") ? "table.effect" : "pause.effect");
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    for (const edit of edits.sort((a, b) => b.start - a.start)) source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
    return { contents: source, loader: args.path.endsWith(".tsx") ? "tsx" : "ts" };
  });
} }] : [];
const build = await Bun.build({
  entrypoints: [resolve(target, "scripts/render-profile/entry.tsx")],
  outdir: resolve(target, "dist/render-profile"),
  naming: detailed ? "entry-profile.js" : "entry.js", target: "browser", minify: false,
  jsx: { runtime: "automatic", development: false },
  define: { "process.env.NODE_ENV": '"production"' },
  plugins,
});
if (!build.success) throw Error(build.logs.join("\n"));
if (detailed) writeFileSync(resolve(target, "dist/render-profile/instrumentation.json"), JSON.stringify(instrumented, null, 2));

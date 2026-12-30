// places.ts: what a change does to the drawings of this repository's pages, at the 14 widths a browser draws at (src/ui/stage.tsx SSR_W: a screen's
// width is always taken to one of them, so another width shows what no reader sees).
//   bun scripts/places.ts write <out.json>            in each of the two checkouts: every place and every word of every frame
//   bun scripts/places.ts compare <before> <after>    which drawings differ, at which widths, and by how much; red (exit 1) when words are lost
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "../src/index";
import { pageBudget, withBudget } from "../src/core/budget";
import { engineSrcOf } from "../src/engine/bridge";
import { compile, compilePlayer } from "../src/engine/pipeline";
import { SSR_W } from "../src/ui/stage";

type Bit = { key: string; rect?: { x: number; y: number; w: number; h: number }; lines?: string[]; words?: string };
type Rows = Record<string, [number, number, Bit[]] | "ERR">;
const [how, one, two] = process.argv.slice(2);
const find = (n: unknown, out: { anim?: unknown }[] = []): { anim?: unknown }[] => { if (Array.isArray(n)) n.forEach((x) => find(x, out)); else if (n && typeof n === "object") { if ("anim" in n && n.anim) out.push(n); for (const v of Object.values(n)) if (v && typeof v === "object") find(v, out); } return out; };

if (how === "write" && one) {
  const rows: Rows = {}, files = Bun.spawnSync(["git", "ls-files", "*.md"]).stdout.toString().trim().split("\n").filter((f) => !/^(SPEC|CHANGELOG)\.md$/.test(f)); let drawings = 0;
  for (const f of files) for (const [i, b] of find(parse(readFileSync(f, "utf8"))).entries()) for (const w of SSR_W) withBudget(pageBudget(), () => { // (each drawing and width on a budget of its own)
    try { const src = engineSrcOf(b as Parameters<typeof engineSrcOf>[0]), c = compilePlayer(compile(src), src), p = c.plan(w); if (w === SSR_W[0]) drawings++; for (let k = 0; k < c.states.length; k++) rows[`${f}#${i + 1} w${w} k${k}`] = [p.w, p.h, p.frame(k) as Bit[]]; } catch { rows[`${f}#${i + 1} w${w} k0`] = "ERR"; }
  });
  writeFileSync(one, JSON.stringify(rows)); console.log(`${files.length} pages, ${drawings} drawings, ${Object.keys(rows).length} frames, ${Object.values(rows).filter((r) => r === "ERR").length} not drawn`);
} else if (how === "compare" && one && two) {
  const [a, b] = [one, two].map((f) => JSON.parse(readFileSync(f, "utf8")) as Rows) as [Rows, Rows], text = (r: Rows[string]) => (r === "ERR" ? "" : r[2].flatMap((p) => [...(p.lines ?? []), p.words ?? ""]).join(" ").replace(/[\s…]+/g, "")), sorted = (s: string) => [...s].sort().join("");
  const seen = new Map<string, { frames: number; high: number; lost: number }>(); let frames = 0, words = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const x = a[k], y = b[k]; if (JSON.stringify(x) === JSON.stringify(y)) continue; frames++; const at = k.replace(/ k\d+$/, ""), o = seen.get(at) ?? { frames: 0, high: 0, lost: 0 }; o.frames++;
    if (!x || !y || x === "ERR" || y === "ERR") o.lost++; else { o.high = Math.max(Math.abs(o.high), Math.abs(y[1] - x[1])) * (y[1] < x[1] ? -1 : 1); if (sorted(text(x)) !== sorted(text(y)) && text(y).length < text(x).length) o.lost++; } words += o.lost ? 1 : 0; seen.set(at, o); }
  console.log(`${Object.keys(b).length} frames, ${frames} different, in ${new Set([...seen.keys()].map((k) => k.replace(/ w\d+$/, ""))).size} drawings`);
  for (const [k, o] of seen) console.log(`${k}: ${o.frames} frames${o.high ? `, the picture ${o.high > 0 ? "higher" : "lower"} by ${Math.abs(o.high)} px` : ""}${o.lost ? `, FEWER WORDS in ${o.lost}` : ""}`);
  if (words) process.exit(1);
} else { console.log("usage: bun scripts/places.ts write <out.json> | compare <before.json> <after.json>"); process.exit(2); }

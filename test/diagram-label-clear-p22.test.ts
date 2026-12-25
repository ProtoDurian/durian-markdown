// Pass 22 (lane diagfix): the diff sample's state diagram (test/diff/samples/diagram-change.new.dh.md) drew "check out" across the
// line of "card declined" at every width that takes the top-to-bottom layout (272 to 992 px): cart -> paying and paying -> cart run
// as two upright lines 16 px apart, and a spot clear of both sticks out past the boxes, which the placer charged more for than a
// crossing. A connector's words keep 2 px clear of every line (pass 21 rule), at every layout width a diagram can be given.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { frameLines, type Compiled } from "../src/core/scene";
import { diagramOf } from "../src/core/diagrams";
import { parseDoc, type PartNode } from "../src/core/dh-lib";
import { wholeLayout } from "../src/core/whole";
import { stageScene } from "../src/core/readable";
import type { Pt, Rect } from "../src/core/scene";

// every layout width (16 px steps, core/whole.ts layoutWidth) a page column from a phone to a laptop gives a diagram
const WIDTHS = Array.from({ length: 60 }, (_, i) => 272 + 16 * i);
// how far a rectangle is from a polyline (negative: the line runs inside it, by that much)
const gap = (pts: Pt[], r: Rect) => {
  let m = Infinity;
  for (let i = 1; i < pts.length; i++) for (let u = 0; u <= 40; u++) {
    const x = pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * u) / 40, y = pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * u) / 40;
    const inside = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    m = Math.min(m, inside ? -Math.min(x - r.x, r.x + r.w - x, y - r.y, r.y + r.h - y) : Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)));
  }
  return m;
};
const diagrams = (src: string): Compiled[] => parseDoc("x.dh.md", src).body.filter((n): n is PartNode => n.kind === "part" && ["state", "class", "er"].includes((n as PartNode).name)).map((p) => stageScene(diagramOf(p).src));
const hits = (wide: Compiled, name: string): string[] => {
  const rows: string[] = [];
  for (const px of WIDTHS) {
    const c = wholeLayout(wide, px, true);
    for (const [k, f] of c.frames.entries()) {
      const lines = frameLines(f);
      for (const [i, e] of f.edges.entries()) if (e.lr) {
        const gs = lines.map((ln) => gap(ln.pts, e.lr!));
        for (const [j, g] of gs.entries()) if (g < 2) rows.push(`${name} w${px} frame ${k + 1}: "${e.label}" ${g.toFixed(1)} px from line ${j}`);
        // read as its own line's: no other line nearer it (jeanetta: "check out" sat by card declined's line and read swapped)
        for (const [j, g] of gs.entries()) if (j !== i && g < gs[i]) rows.push(`${name} w${px} frame ${k + 1}: "${e.label}" nearer line ${j} (${g.toFixed(1)}) than its own (${gs[i].toFixed(1)})`);
      }
    }
  }
  return rows;
};

describe("a diagram's connector words keep 2 px clear of every line, nearest their own, at every layout width", () => {
  for (const side of ["old", "new"]) test(`diff sample diagram-change (${side})`, () => {
    const ds = diagrams(readFileSync(join(import.meta.dir, `diff/samples/diagram-change.${side}.dh.md`), "utf8"));
    expect(ds.length).toBe(1);
    expect(hits(ds[0], side)).toEqual([]);
  }, 60000);
  // the Format page's own diagrams hold to it too
  for (const file of ["90-state-diagram.dh.md", "91-class-diagram.dh.md", "92-er-diagram.dh.md"]) test(`fixtures/format/${file}`, () => {
    const ds = diagrams(readFileSync(join(import.meta.dir, "../fixtures/format", file), "utf8"));
    expect(ds.length).toBeGreaterThan(0);
    expect(ds.flatMap((d, n) => hits(d, `${file}#${n + 1}`))).toEqual([]);
  }, 120000);
});

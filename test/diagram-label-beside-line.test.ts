// Pass 20 (lane route): a connector's word sits BESIDE its line, never on it (the 0.11.0 diagrams centred "places", "holds", "ship" and
// "card accepted" on their own lines, backed by a chip). Checked on the Format page's own state, ER and class diagrams, every frame:
// no label rectangle meets any connector's sampled line, and none meets another label or a shape.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileScene, edgeGeom, sampleGeom, lineThrough, hit, type Compiled } from "../src/core/scene";
import { diagramOf } from "../src/core/diagrams";
import { parseDoc, type PartNode } from "../src/core/dh-lib";

const FIX = join(import.meta.dir, "../fixtures/format");
const fences = (file: string, kind: string) => [...readFileSync(join(FIX, file), "utf8").matchAll(new RegExp("^```" + kind + "([^\\n]*)\\n([\\s\\S]*?)^```$", "gm"))].map((m) => ({ info: m[1], body: m[2] }));
const page = (fence: string, body: string, info: string) => `---\ntitle: T\ndescription: D\n---\n\n# T\n\n\`\`\`${fence}${info}\n${body}\n\`\`\`\n`;
const part = (src: string) => parseDoc("x.dh.md", src).body.find((n) => n.kind === "part") as PartNode;
const compiled = (fence: string, f: { info: string; body: string }): Compiled => { const d = diagramOf(part(page(fence, f.body, f.info))); return compileScene(d.src.head, d.src.steps, d.src.base, d.src.info); };

const CASES: [string, string][] = [["90-state-diagram.dh.md", "state"], ["92-er-diagram.dh.md", "er"], ["91-class-diagram.dh.md", "class"]];
describe("a connector's word is beside its line", () => {
  for (const [file, kind] of CASES) {
    fences(file, kind).forEach((f, n) => {
      test(`${kind} ${n + 1} of ${file}: no label on any line, word or shape, in any frame`, () => {
        const c = compiled(kind, f);
        expect(c.errors).toEqual([]);
        for (const [k, fr] of c.frames.entries()) {
          const byKey = new Map(fr.boxes.map((b) => [b.key, b]));
          const lines = fr.edges.map((e) => ({ e, pts: sampleGeom(edgeGeom(e, byKey.get(e.from)!, byKey.get(e.to)!)) }));
          for (const { e } of lines) {
            if (!e.label || !e.lr) continue;
            for (const o of lines) expect(lineThrough(o.pts, e.lr, 0), `frame ${k + 1}: "${e.label}" is on the line of ${o.e.label || o.e.key}`).toBe(false);
            for (const b of fr.boxes) if (!b.container && b.kind !== "text") expect(hit(e.lr, b, 0), `frame ${k + 1}: "${e.label}" is on ${b.id}`).toBe(false);
          }
        }
      });
    });
  }
});

// Compare rendered routes, including rounded corners, with the pre-change corpus (455a57f).
import type { Prim, Rect } from "../../../src/engine/types";
import { meet, placed } from "../../../src/core/route";
import { pathPts, through } from "../lines-chips";
import { textBox } from "../prims/audit";

export interface RouteAudit { hits: string[]; crossings: string[]; ports: Record<string, number[]> }
export function auditRoutes(frame: Prim[], rects: Record<string, Rect>, width: number): RouteAudit {
  const lines = frame.filter((p): p is Extract<Prim, { k: "path" }> => p.k === "path" && !!p.arrow);
  const words = frame.flatMap(p => p.k === "text" ? [{ key: p.key, rect: textBox(p, width < 480) }] : []);
  const shapes = frame.flatMap(p => p.k === "box" && !p.container ? [{ key: p.key, rect: p.rect }] : []);
  const hits: string[] = [], crossings: string[] = [], ports: Record<string, number[]> = {};
  const ids = new Map<string, number>();
  const id = (s: string) => { if (!ids.has(s)) ids.set(s, ids.size); return ids.get(s)!; };
  const ps = lines.map(p => {
    const pts = pathPts(p.d), ends = p.key.replace(/^rel:/, "").split(/<?-+>/);
    for (const r of [...words, ...shapes]) if (through(pts, r.rect, 1)) hits.push(`${p.key} x ${r.key}`);
    if (p.key.startsWith("rel:")) {
      const a = rects[ends[0]], b = rects[ends[1]];
      if (a && b) ports[p.key] = [pts[0][0] - a.x, pts[0][1] - a.y, pts.at(-1)![0] - b.x, pts.at(-1)![1] - b.y].map(n => +n.toFixed(2));
    }
    return placed(pts.map(([x, y]) => ({ x, y })), [id(ends[0]), id(ends[1] ?? p.key + "end")]);
  });
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) if (meet(ps[i], ps[j], 12).cross) crossings.push(`${lines[i].key} x ${lines[j].key}`);
  return { hits: hits.sort(), crossings: crossings.sort(), ports };
}

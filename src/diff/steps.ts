// The shared timeline of a diff split (package 0.12.0, pass 21g item 10). Two copies of a stepped part (an animation, a
// state / class / ER diagram, a kit player) are drawn side by side with ONE control row. The two copies may not have the
// same steps: a step can be added, removed or renamed. alignSteps matches the steps by title and gives the rows of the
// one timeline; heldOf says which step each side shows on a row (a side with no step on that row holds its last one).
// Pure: no DOM, no React.
import type { Block } from "../types";
import { sceneStart, type StartFrame } from "../core/start";
import { tryEngine } from "../engine/bridge";

export type StepOp = "same" | "changed" | "added" | "removed";
/** one position of the shared timeline: the old step (0-based) and the new step on it, null where that side has none */
export interface StepRow { old: number | null; new: number | null; op: StepOp }
/** two titles whose word overlap (shared / all different words) is at least this are the same step, renamed */
export const STEP_SIM = 0.5;

const words = (t: string) => new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
/** word overlap of two titles, 0 to 1 (two titles with no words: 1 when equal, else 0) */
export function titleSim(a: string, b: string): number {
  if (a === b) return 1;
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both);
}

/** The timeline rows for two lists of step titles. Exact titles pair first (in order, longest common run), then in each
 *  gap between them a changed title pairs with the one it most resembles (order kept, similarity at least STEP_SIM). What
 *  is left is "removed" (old only) or "added" (new only). If nothing at all pairs, the steps pair by position.
 *  starts: the first frame of both sides is their start (core/start.ts); the two starts are always one row. */
export function alignSteps(oldTitles: readonly string[], newTitles: readonly string[], starts = false): StepRow[] {
  if (starts && oldTitles.length && newTitles.length) return [{ old: 0, new: 0, op: oldTitles[0] === newTitles[0] ? "same" : "changed" }, ...(oldTitles.length > 1 || newTitles.length > 1 ? alignSteps(oldTitles.slice(1), newTitles.slice(1)).map((r) => ({ ...r, old: r.old === null ? null : r.old + 1, new: r.new === null ? null : r.new + 1 })) : [])];
  const n = oldTitles.length, m = newTitles.length;
  if (!n || !m) return [...oldTitles.map((_, i): StepRow => ({ old: i, new: null, op: "removed" })), ...newTitles.map((_, j): StepRow => ({ old: null, new: j, op: "added" }))];
  // 1. exact titles, longest common subsequence
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = oldTitles[i] === newTitles[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const exact: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (oldTitles[i] === newTitles[j]) { exact.push([i, j]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  // 2. gap by gap: the best in-order pairing of the leftovers by title similarity
  const rows: StepRow[] = [];
  let paired = 0;
  const gap = (o0: number, o1: number, n0: number, n1: number) => {
    const a = o1 - o0, b = n1 - n0;
    const best: number[][] = Array.from({ length: a + 1 }, () => new Array<number>(b + 1).fill(0));
    const sim = (i: number, j: number) => { const s = titleSim(oldTitles[o0 + i], newTitles[n0 + j]); return s >= STEP_SIM ? s : 0; };
    for (let i = a - 1; i >= 0; i--) for (let j = b - 1; j >= 0; j--) { const s = sim(i, j); best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], s ? best[i + 1][j + 1] + s : 0); }
    let i = 0, j = 0;
    while (i < a || j < b) {
      const s = i < a && j < b ? sim(i, j) : 0;
      if (s && best[i][j] === best[i + 1][j + 1] + s) { rows.push({ old: o0 + i, new: n0 + j, op: "changed" }); paired++; i++; j++; }
      else if (i < a && (j >= b || best[i][j] === best[i + 1][j])) rows.push({ old: o0 + i++, new: null, op: "removed" });
      else rows.push({ old: null, new: n0 + j++, op: "added" });
    }
  };
  let oi = 0, ni = 0;
  for (const [i, j] of exact) { gap(oi, i, ni, j); rows.push({ old: i, new: j, op: "same" }); paired++; oi = i + 1; ni = j + 1; }
  gap(oi, n, ni, m);
  if (paired) return rows;
  // 3. nothing matched: by position, the longer side's extra steps stand alone
  const out: StepRow[] = [];
  for (let k = 0; k < Math.max(n, m); k++) out.push(k < n && k < m ? { old: k, new: k, op: "changed" } : k < n ? { old: k, new: null, op: "removed" } : { old: null, new: k, op: "added" });
  return out;
}

/** What one side shows on timeline row `at`: its own step, or (a row where it has none) the last step it had, `held`.
 *  A side with no step before that row holds its first one; a side with no steps at all shows null. */
export function heldOf(rows: readonly StepRow[], side: "old" | "new", at: number): { step: number; held: boolean } | null {
  const row = rows[Math.max(0, Math.min(at, rows.length - 1))];
  if (!row) return null;
  if (row[side] != null) return { step: row[side]!, held: false };
  for (let i = Math.min(at, rows.length - 1); i >= 0; i--) if (rows[i][side] != null) return { step: rows[i][side]!, held: true };
  for (const r of rows) if (r[side] != null) return { step: r[side]!, held: true };
  return null;
}

/** The step titles of a part block (animation, state / class / ER: anim.steps; any part with a `steps` list of titled steps), or null for a part with no steps */
export function stepTitlesOf(block: Block | undefined | null): string[] | null {
  const b = block as any;
  const list: unknown = b?.anim?.steps ?? b?.steps ?? b?.data?.steps;
  if (!Array.isArray(list) || !list.length) return null;
  const first = startOf(b);
  const titles = list.map((s, i) => (s && typeof (s as any).title === "string" ? (s as any).title : `Step ${i + 1}`));
  return first?.own ? [first.words, ...titles] : titles;
}
/** the start frame of a stepped part (core/start.ts), as its player has it; null for a part whose steps are states */
export function startOf(b: any): StartFrame | null {
  if (b?.type === "animation") return tryEngine(b).c?.start ?? (b.stage ? null : sceneStart(b.anim));
  if (b?.anim?.steps) return sceneStart(b.anim);
  return b?.data?.first ?? null;
}

// Pass 21j: every part's reads run before any part's writes, so the browser lays the page out once for all of them (src/ui/measure.ts).
import { expect, test } from "bun:test";
import { runJobs, setMore, setVar, type Job } from "../src/ui/measure";

test("all the reads, then all the writes, then the reads the writes asked for", () => {
  const log: string[] = [], job = (n: string, again?: Job): Job => () => { log.push("read " + n); return () => { log.push("write " + n); return again; }; };
  runJobs([job("a", job("a2")), () => { log.push("read only"); }, job("b", job("b2"))]);
  expect(log).toEqual(["read a", "read only", "read b", "write a", "write b", "read a2", "read b2", "write a2", "write b2"]);
});
test("a job that asks for itself for ever ends", () => {
  let n = 0; const loop: Job = () => () => { n++; return loop; };
  runJobs([loop]); expect(n).toBe(4);
});
test("one job's error does not stop the others", () => {
  const seen: string[] = [], real = globalThis.queueMicrotask, thrown: (() => void)[] = [];
  globalThis.queueMicrotask = (f) => { thrown.push(f); };
  try { runJobs([() => { throw new Error("no"); }, () => () => { seen.push("b"); }]); } finally { globalThis.queueMicrotask = real; }
  expect(seen).toEqual(["b"]); expect(thrown.length).toBe(1); expect(thrown[0]).toThrow("no");
});
test("a value that did not change is not written", () => {
  let writes = 0; const props = new Map<string, string>();
  const el = { style: { getPropertyValue: (k: string) => props.get(k) ?? "", setProperty: (k: string, v: string) => { writes++; props.set(k, v); }, removeProperty: (k: string) => { writes++; props.delete(k); } }, dataset: new Proxy({} as Record<string, string>, { set: (o, k: string, v) => { writes++; o[k] = v; return true; }, deleteProperty: (o, k: string) => { writes++; delete o[k]; return true; } }) } as unknown as HTMLElement;
  setVar(el, "--a", null); setMore(el, ""); expect(writes).toBe(0);
  setVar(el, "--a", "1px"); setVar(el, "--a", "1px"); setMore(el, "r"); setMore(el, "r"); expect(writes).toBe(2);
  setVar(el, "--a", null); setMore(el, ""); expect(writes).toBe(4); expect(el.dataset.more).toBeUndefined();
});

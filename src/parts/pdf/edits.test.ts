// pass 19, S11 + S12: the key one file's edits are kept under, the caps, the newest files, and two viewers of one file.
import { beforeEach, expect, test } from "bun:test";
import { MAX_EDIT_BYTES, MAX_FILES, MAX_MARKS, editKey, emptyEdits, loadEdits, mergeEdits, saveEdits, type Edits, type Highlight, type Note } from "./edits";

class Store {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
beforeEach(() => { (globalThis as any).localStorage = new Store(); });
const store = () => (globalThis as any).localStorage as Store;
const hl = (id: string, text = "word"): Highlight => ({ id, kind: "hl", page: 1, color: "yellow", boxes: [[10, 10, 50, 20]], text });
const note = (id: string, value = "hi"): Note => ({ id, kind: "note", page: 1, x: 5, y: 5, w: 80, value, size: 12 });
const ed = (marks: Highlight[] | (Highlight | Note)[], fields: Record<string, unknown> = {}): Edits => ({ v: 1, fields, marks });

test("S11: the key holds every fingerprint and the byte length", () => {
  expect(editKey(["aaa", "bbb"], 1234)).toBe("aaa|bbb:1234");
  expect(editKey(["aaa", "bbb"], 1234)).not.toBe(editKey(["aaa", "bbb"], 1300));      // a revised file or the edited copy: other bytes
  expect(editKey(["aaa", "bbb"], 1234)).not.toBe(editKey(["aaa", "ccc"], 1234));      // same permanent ID, other changing ID
  expect(editKey(["aaa"], 10)).not.toBe(editKey(["aaa", "bbb"], 10));
  expect(editKey([], 5)).toBe(""); expect(editKey(undefined, 5)).toBe(""); expect(editKey([null, ""], 5)).toBe("");
});

test("S12: one file keeps at most MAX_MARKS marks and MAX_EDIT_BYTES; the older saved edits stay", () => {
  const ok = saveEdits("a:1", ed([hl("m1")]));
  expect(ok.ok).toBe(true);
  const many = ed(Array.from({ length: MAX_MARKS + 1 }, (_, i) => hl("m" + i)));
  const r = saveEdits("a:1", many);
  expect(r.ok).toBe(false); expect(r.why).toBe("big");
  expect(loadEdits("a:1").marks.map((m) => m.id)).toEqual(["m1"]);
  const fat = ed([], { f: "x".repeat(MAX_EDIT_BYTES) });
  expect(saveEdits("b:1", fat)).toMatchObject({ ok: false, why: "big" });
  expect(store().getItem("dh-pdf-edits:1:b:1")).toBeNull();
  expect(saveEdits("a:1", ed(Array.from({ length: MAX_MARKS }, (_, i) => hl("n" + i)))).ok).toBe(true);
});

test("S12: a stored value over the cap is not read back", () => {
  store().setItem("dh-pdf-edits:1:c:1", JSON.stringify(ed([], { f: "x".repeat(MAX_EDIT_BYTES + 10) })));
  expect(loadEdits("c:1")).toEqual(emptyEdits());
});

test("S12: only the newest MAX_FILES files are kept", () => {
  const t0 = Date.now(); let t = t0;
  const realNow = Date.now; Date.now = () => ++t;
  try { for (let i = 0; i < MAX_FILES + 5; i++) saveEdits(`f${i}:1`, ed([hl("m" + i)])); } finally { Date.now = realNow; }
  const kept = [...store().m.keys()].filter((k) => k.startsWith("dh-pdf-edits:1:")).map((k) => k.slice("dh-pdf-edits:1:".length));
  expect(kept.length).toBe(MAX_FILES);
  expect(kept).not.toContain("f0:1"); expect(kept).not.toContain("f4:1"); expect(kept).toContain("f5:1"); expect(kept).toContain(`f${MAX_FILES + 4}:1`);
  // saving an old file again makes it the newest
  Date.now = () => ++t; try { saveEdits("f5:1", ed([hl("m5"), hl("z")])); saveEdits("g:1", ed([hl("g")])); } finally { Date.now = realNow; }
  const kept2 = [...store().m.keys()].filter((k) => k.startsWith("dh-pdf-edits:1:"));
  expect(kept2).toContain("dh-pdf-edits:1:f5:1"); expect(kept2).not.toContain("dh-pdf-edits:1:f6:1");
});

test("S12: files the index does not know are the oldest and go first; emptying a file drops it", () => {
  for (let i = 0; i < MAX_FILES; i++) store().setItem(`dh-pdf-edits:1:orphan${i}`, JSON.stringify(ed([hl("o" + i)])));
  saveEdits("new:1", ed([hl("n")]));
  const keys = [...store().m.keys()].filter((k) => k.startsWith("dh-pdf-edits:1:"));
  expect(keys.length).toBe(MAX_FILES); expect(keys).toContain("dh-pdf-edits:1:new:1");
  saveEdits("new:1", emptyEdits());
  expect(store().getItem("dh-pdf-edits:1:new:1")).toBeNull();
  expect(JSON.parse(store().getItem("dh-pdf-edits-index:1") ?? "{}")["new:1"]).toBeUndefined();
});

test("S12: two viewers of one file keep each other's edits (re-read before write)", () => {
  // both viewers opened the file with no edits
  const base = emptyEdits();
  const a = ed([hl("a1", "from A")], { fa: 1 }), b = ed([note("b1", "from B")], { fb: 2 });
  const ra = saveEdits("same:1", a, base);
  expect(ra.edits.marks.map((m) => m.id)).toEqual(["a1"]);
  const rb = saveEdits("same:1", b, base);                      // B did not see A's write: its base is still empty
  expect(rb.edits.marks.map((m) => m.id).sort()).toEqual(["a1", "b1"]);
  expect(rb.edits.fields).toEqual({ fa: 1, fb: 2 });
  const stored = loadEdits("same:1");
  expect(stored.marks.map((m) => m.id).sort()).toEqual(["a1", "b1"]); expect(stored.fields).toEqual({ fa: 1, fb: 2 });
  // A removes its own mark afterwards (its base is what it last wrote): B's mark stays
  const r2 = saveEdits("same:1", ed([], { fa: 1 }), ra.edits);
  expect(r2.edits.marks.map((m) => m.id)).toEqual(["b1"]);
  // without a base the write stays a plain overwrite (nothing to merge with)
  expect(saveEdits("same:1", ed([hl("only")])).edits.marks.map((m) => m.id)).toEqual(["only"]);
});

test("S12: mergeEdits: a change of ours wins, what we did not touch follows the other side", () => {
  const base = ed([note("n", "old"), hl("h")], { x: 1, y: 1 });
  const mine = ed([note("n", "mine"), hl("h")], { x: 5, y: 1 });
  const theirs = ed([note("n", "old"), hl("t")], { x: 1, y: 9 });          // they removed h, added t, changed y
  const m = mergeEdits(base, mine, theirs);
  expect(m.marks.map((k) => k.id).sort()).toEqual(["n", "t"]);
  expect((m.marks.find((k) => k.id === "n") as Note).value).toBe("mine");
  expect(m.fields).toEqual({ x: 5, y: 9 });
});

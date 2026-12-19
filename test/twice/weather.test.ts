import { expect, test } from "bun:test";
import { documentUnitsStore } from "../../src/parts/weather/units";

test("weather units synchronize within each document, while a sibling keeps its units", () => {
  const old = {}, next = {}, a = documentUnitsStore(old), b = documentUnitsStore(next);
  expect(documentUnitsStore(old)).toBe(a);
  let oldChanges = 0, nextChanges = 0;
  const offA = a.subscribe(() => { oldChanges++; }), offB = b.subscribe(() => { nextChanges++; });
  b.get(); a.choose("temp", "f");
  expect(a.get().temp).toBe("f");
  expect(b.get().temp).toBeUndefined();
  expect([oldChanges, nextChanges]).toEqual([1, 0]);
  offA(); offB();
});

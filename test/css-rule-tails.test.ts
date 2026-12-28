import { expect, test } from "bun:test";
import { buildCss } from "../scripts/build-css";
import { hasClassTail, unbucketedSelectors } from "../scripts/css-rule-tails";
const allowed = await Bun.file(new URL("./fixtures/css-rule-tails-allowed.json", import.meta.url)).json() as { reason: string; selectors: string[] }[];

test("new stylesheet rules use a class on the subject, or have an explicit exception", () => {
  const actual = unbucketedSelectors(buildCss());
  const exceptions = allowed.flatMap(group => {
    expect(group.reason.length).toBeGreaterThan(20);
    return group.selectors;
  });
  expect(actual.filter(s => !exceptions.includes(s))).toEqual([]);
  // Removing a broad rule should remove its exception too.
  expect(exceptions.filter(s => !actual.includes(s))).toEqual([]);
});

test("the guard rejects universal, structural, native and functional-only subjects", () => {
  for (const tail of ["*", ":first-child", ":last-child", "p", "button[type]:disabled", ":not(.skip)", ":is(.a,.b)", "*:has(.child)", "::before"])
    expect(hasClassTail(`.dh-doc .parent > ${tail}`)).toBe(false);
  for (const tail of [".child", "button.child", ".child:first-child", ".child:has(> .nested)", ".child::after"])
    expect(hasClassTail(`.dh-doc .parent > ${tail}`)).toBe(true);
});

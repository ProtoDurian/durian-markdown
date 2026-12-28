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
  // Counts matter: an extra broad copy also needs an explicit exception.
  expect(actual).toEqual(exceptions.sort());
});

test("the guard includes scoped/nested selectors and keeps duplicate broad rules", () => {
  expect(unbucketedSelectors('@scope (.box) { p { margin:0; } }')).toEqual(['p']);
  expect(unbucketedSelectors('.box { color:red; & > * { margin:0; } }')).toEqual(['& > *']);
  expect(unbucketedSelectors('.box { --x:.a; button { color:red; } }')).toEqual(['button']);
  expect(unbucketedSelectors('.box { color:red; @media (width > 600px) { .item { color:blue; } } }')).toEqual([]);
  expect(unbucketedSelectors('.box { content:"a;{b}"; background:url("data:x;y{z}"); & > button { color:red; } }')).toEqual(['& > button']);
  expect(unbucketedSelectors('p {color:red} p {color:blue}')).toEqual(['p','p']);
});

test("the guard rejects universal, structural, native and functional-only subjects", () => {
  for (const tail of ["*", ":first-child", ":last-child", "p", "button[type]:disabled", ":not(.skip)", ":is(.a,.b)", "*:has(.child)", "::before"])
    expect(hasClassTail(`.dh-doc .parent > ${tail}`)).toBe(false);
  for (const tail of [".child", "button.child", ".child:first-child", ".child:has(> .nested)", ".child::after"])
    expect(hasClassTail(`.dh-doc .parent > ${tail}`)).toBe(true);
  expect(hasClassTail(String.raw`x\.ghost`)).toBe(false);
});

import { expect, test } from "bun:test";
import { splitSharedFonts } from "../scripts/css-gate/fonts";
const face = '@font-face { font-family: Sample; src: local("Arial"); size-adjust: 101%; }';

test("rule-only swaps retain exactly the same unconditional font faces", () => {
  expect(splitSharedFonts(face + "h1{color:red}", face + "h1{color:blue}")).toEqual({ faces: [face], before: "h1{color:red}", after: "h1{color:blue}" });
  expect(() => splitSharedFonts(face, face.replace("101%", "102%"))).toThrow("font faces differ");
});

test("conditional, moved and unsupported font-face syntax cannot be silently lifted", () => {
  for (const css of [`@media screen {${face}}`, `@media print {${face}}`, `@layer fonts {${face}}`, face.replace("@font-face", "@FONT-FACE"), face.replace("Sample", '"Sample{braces}"')])
    expect(() => splitSharedFonts(css, css)).toThrow();
  expect(() => splitSharedFonts(`@media screen {${face}}`, `@media print {${face}}`)).toThrow();
});

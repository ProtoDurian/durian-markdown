import { rules } from "../build-css";

/** Only byte-identical unconditional faces may survive a rule-only stylesheet swap. */
export function splitSharedFonts(before: string, after: string): { before: string; after: string; faces: string[] } {
  const pattern = /@font-face\s*\{[^{}]*\}/g;
  const facesOf = (css: string): string[] => {
    const faces = css.match(pattern) ?? [];
    const top = rules(css.replace(/\/\*[\s\S]*?\*\//g, "")).filter((r) => /^@font-face$/i.test(r.prelude));
    if ((css.match(/@font-face\b/gi) ?? []).length !== faces.length || top.length !== faces.length || top.some((r) => r.prelude !== "@font-face"))
      throw new Error("font faces must use recognized unconditional top-level syntax");
    return faces;
  };
  const faces = facesOf(before);
  if (JSON.stringify(faces) !== JSON.stringify(facesOf(after)))
    throw new Error("font faces differ: this rule-only gate requires a separate font comparison");
  return { before: before.replace(pattern, ""), after: after.replace(pattern, ""), faces };
}

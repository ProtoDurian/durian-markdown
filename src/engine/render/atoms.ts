// 0.8.1 page weight: the stage's shapes say a paint, a font size or a stroke width with a class of the package stylesheet
// (`ea<N>`, one declaration each) instead of a style attribute. A page of animations wrote the same few hundred long
// declarations (`--ef:var(--lk-fill-band, var(--surface-2))`, `font-size:var(--lk-fs-sub, 12px)`) tens of thousands of times.
// The table (atoms.data.ts, made by scripts/atoms-gen.ts from the fixtures) names every declaration a class stands for.
// A declaration the table does not know (a one-off number, an opacity in the middle of a fade) stays in the style attribute,
// so a value outside the table is still drawn exactly as before. The rules sit at the specificity of a style attribute
// against the stage's own sheets (see atomsCss); an `!important` rule of the sheets wins over both, as it always did.
import type React from "react";
import { ATOMS } from "./atoms.data";

let table: readonly string[] = ATOMS;
let index = new Map(table.map((d, i) => [d, i]));
/** the generator reads the raw declarations: pass [] to draw without classes, null to draw with the package's table again */
export function useAtomTable(list: readonly string[] | null): void { table = list ?? ATOMS; index = new Map(table.map((d, i) => [d, i])); }

// numbers that stay unitless in a style attribute (React's own list, for the properties the stage uses)
const UNITLESS = new Set(["opacity", "fillOpacity", "strokeOpacity", "stopOpacity", "strokeWidth", "fontWeight", "strokeMiterlimit", "lineHeight", "zIndex", "flexGrow", "flexShrink", "order"]);
const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
/** one style entry as React writes it into a style attribute: `font-size:12px`, `--ef:var(--c1)`, `opacity:0.9` */
export function declOf(key: string, v: string | number): string {
  const custom = key.startsWith("--");
  return `${custom ? key : kebab(key)}:${typeof v === "number" && v !== 0 && !custom && !UNITLESS.has(key) ? `${v}px` : String(v)}`;
}
export const atomClassOf = (i: number) => `ea${i}`;

/** the props a shape takes for its style: the class names of the declarations the table knows (after `cls`), and the style
 *  object of the rest (undefined when nothing is left) */
export function atomize(style: React.CSSProperties | undefined | null, cls?: string): { className?: string; style?: React.CSSProperties } {
  if (!style) return cls ? { className: cls } : {};
  const names: string[] = [];
  let rest: Record<string, string | number> | undefined;
  for (const k in style) {
    const v = (style as Record<string, string | number | null | undefined>)[k];
    if (v === undefined || v === null || v === "") continue;
    const at = index.get(declOf(k, v));
    if (at === undefined) (rest ??= {})[k] = v; else names.push(atomClassOf(at));
  }
  const className = names.length ? (cls ? `${cls} ${names.join(" ")}` : names.join(" ")) : cls;
  return { ...(className ? { className } : {}), ...(rest ? { style: rest as React.CSSProperties } : {}) };
}

/** the stylesheet rules of the table (build-css.ts scopes them under .dh-doc, so a rule is six classes deep: .eng and .eng-svg named
 *  twice). They win over the stage's own rules as the style attribute did (no sheet of the stage names six classes), and not over an
 *  !important one, as it did not either. */
export function atomsCss(): string {
  return ATOMS.map((d, i) => `.eng.eng .eng-svg.eng-svg .${atomClassOf(i)} { ${d}; }`).join("\n");
}

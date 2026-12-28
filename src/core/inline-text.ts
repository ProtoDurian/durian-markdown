// A file of its own, because the React layer needs it: imported from markdown.ts it brought the whole parser, KaTeX included,
// into every page's first load (test/browser-bundle.test.ts).
import type { MdInline } from "../markdown";
/** The plain text of an inline tree (what a heading's id is made from; a table cell's label). */
export const inlineText = (c: MdInline[]): string => c.map((x) => (x.t === "ref" ? x.text : x.t === "reference" ? (x.label ?? x.name) : "v" in x ? x.v : "c" in x ? inlineText(x.c) : x.t === "kbd" ? x.label : x.t === "mouse" ? `${x.act} ${x.target}`.trim() : x.t === "img" ? x.alt : "")).join("");

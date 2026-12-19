// durian-markdown/diff/view (package 0.12.0): draw a DiffModel (from durian-markdown/diff).
//   import { renderDiff } from "durian-markdown/diff/view";       // a React element
//   import { renderDiffHtml, hydrate } from "durian-markdown/diff/view";   // static HTML + a small hydrate, no React in the page
//   import "durian-markdown/styles.css";
export { renderDiff, DiffView, WORDS, SPLIT_MIN, CONTEXT_ROWS, layout, type DiffViewOptions, type DiffWords } from "./view";
export { renderDiffHtml, renderDiffHtmlSync, type DiffHtmlOptions } from "./html";
export { hydrate, hydrateReact } from "./hydrate";
export { lineForSelection, type SelectionLine } from "./selection";
export { blockForLine, linesForBlock, rowForBlock } from "./anchors";
export type { DiffModel, DiffBlock, Row } from "./model";

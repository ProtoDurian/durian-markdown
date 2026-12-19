// durian-markdown/diff (package 0.12.0): the diff of two DurianMarkdown documents. Pure: no DOM, JSON-safe, deterministic.
//   import { diffDocuments, blockForLine, linesForBlock } from "durian-markdown/diff";
//   const model = diffDocuments(oldText, newText);           // raw line hunks + both sides parsed + the block diff
//   blockForLine(model, "new", 42);                          // "n7": the block a source line is in
//   linesForBlock(model, "n7");                              // { old: [40, 44], new: [41, 46] }
// Draw it with durian-markdown/diff/view (renderDiff, renderDiffHtml). The shapes: model.ts.
export { diffDocuments, similarity, SIMILARITY, SIM_WINDOW, BLOCK_EDIT, PROSE_SCALE, DIFF_LIMITS, DIFF_UNTRUSTED_LIMITS } from "./match";
export { blockForLine, linesForBlock, rowForBlock } from "./anchors";
export { textOfBlock, textOfInlines, textOfItem, markSegments, CHIP } from "./text";
export type * from "./model";
// package.json lists src/diff/*.ts under sideEffects: Bun 1.3.13's build drops the code of a module it thinks pure when an
// entry only re-exports it (dist/diff/index.js came out as a bare export list); with the entry kept, it builds whole.

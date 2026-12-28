import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

test("every authored selector-row child/control and touch field carries the CSS bucket class", () => {
  const root = join(import.meta.dir, ".."), missing: string[] = [];
  let checked = 0;
  for (const path of new Bun.Glob("src/**/*.tsx").scanSync(root)) {
    const source = readFileSync(join(root, path), "utf8");
    if (!source.includes("<SelectorRow") && !source.includes("<TapField")) continue;
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText(file);
        if (/^[a-z]/.test(tag)) {
          let owner = node.parent, nativeDepth = 0, row = false, tap = false;
          if (ts.isJsxElement(owner) && owner.openingElement === node) owner = owner.parent;
          for (let p: ts.Node | undefined = owner; p; p = p.parent) {
            if (!ts.isJsxElement(p)) continue;
            const parent = p.openingElement.tagName.getText(file);
            if (parent === "SelectorRow") { row = true; break; }
            if (parent === "TapField") { tap = true; break; }
            if (/^[a-z]/.test(parent)) nativeDepth++;
          }
          if ((row && (nativeDepth === 0 || tag === "button" || tag === "label")) || (tap && nativeDepth === 0)) {
            checked++;
            const cls = node.attributes.properties.find(a => ts.isJsxAttribute(a) && a.name.getText(file) === "className");
            if (!cls || !/\bdh-control\b/.test(cls.getText(file))) missing.push(`${path}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  expect(checked).toBeGreaterThan(50);
  expect(missing).toEqual([]);
});

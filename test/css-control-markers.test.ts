import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const token = (s: string) => s.split(/\s+/).includes("dh-control");
function guaranteedMarker(node: ts.Node | undefined): boolean {
  if (!node) return false;
  if (ts.isJsxExpression(node)) return guaranteedMarker(node.expression);
  if (ts.isParenthesizedExpression(node)) return guaranteedMarker(node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return token(node.text);
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken && ts.isStringLiteral(node.right))
    return /^\s/.test(node.right.text) && token(node.right.text);
  if (ts.isConditionalExpression(node)) return guaranteedMarker(node.whenTrue) && guaranteedMarker(node.whenFalse);
  return false;
}

test("marker checks require an exact class token on every branch", () => {
  for (const [value, expected] of [['"dh-control"',true], ['"no-dh-control"',false], ['{on ? "dh-control" : "other"}',false], ['{name + " dh-control"}',true]] as const) {
    const file = ts.createSourceFile("case.tsx", `<button className=${value}/>`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const statement = file.statements[0] as ts.ExpressionStatement;
    const element = statement.expression as ts.JsxSelfClosingElement;
    expect(guaranteedMarker((element.attributes.properties[0] as ts.JsxAttribute).initializer)).toBe(expected);
  }
});

test("every authored selector-row child/control and touch field carries the CSS bucket class", () => {
  const root = join(import.meta.dir, ".."), missing: string[] = [];
  let checked = 0;
  for (const path of new Bun.Glob("{src,test}/**/*.tsx").scanSync(root)) {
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
            const cls = node.attributes.properties.find(a => ts.isJsxAttribute(a) && a.name.getText(file) === "className") as ts.JsxAttribute | undefined;
            if (!guaranteedMarker(cls?.initializer)) missing.push(`${path}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`);
          }
        }
      }
      if (ts.isJsxElement(node) && ["SelectorRow", "TapField"].includes(node.openingElement.tagName.getText(file))) {
        const parentTag = node.openingElement.tagName.getText(file);
        for (const child of node.children) {
          const opening = ts.isJsxElement(child) ? child.openingElement : ts.isJsxSelfClosingElement(child) ? child : null;
          if (opening && /^[A-Z]/.test(opening.tagName.getText(file)))
            missing.push(`${path}: component child of ${parentTag} needs rendered marker coverage`);
          if (ts.isJsxExpression(child) && child.expression) {
            let hasJsx = false;
            const check = (n: ts.Node) => { if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) hasJsx = true; ts.forEachChild(n, check); };
            check(child.expression);
            // This node is a portal into .dh-doc, never a child in the selector row's DOM.
            const portal = path === "src/ui/parts.tsx" && child.expression.getText(file) === "countTip.node";
            if (!hasJsx && !portal) missing.push(`${path}: extracted ${parentTag} child needs rendered marker coverage`);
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

import { expect, test } from "bun:test";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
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

function markerCoverage(root: string) {
  const missing: string[] = [];
  let checked = 0;
  for (const path of new Bun.Glob("{src,test}/**/*.tsx").scanSync(root)) {
    const source = readFileSync(join(root, path), "utf8");
    if (!source.includes("SelectorRow") && !source.includes("TapField")) continue;
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const rows = new Set(["SelectorRow"]), fields = new Set(["TapField"]);
    for (const statement of file.statements) {
      if (!ts.isImportDeclaration(statement)) continue;
      const bindings = statement.importClause?.namedBindings;
      if (!bindings || !ts.isNamedImports(bindings)) continue;
      for (const binding of bindings.elements) {
        const imported = (binding.propertyName ?? binding.name).text;
        if (imported === "SelectorRow") rows.add(binding.name.text);
        if (imported === "TapField") fields.add(binding.name.text);
      }
    }
    const kind = (tag: string) => rows.has(tag) || tag.endsWith(".SelectorRow") ? "SelectorRow" : fields.has(tag) || tag.endsWith(".TapField") ? "TapField" : undefined;
    const visit = (node: ts.Node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText(file);
        if (/^[a-z]/.test(tag)) {
          let owner = node.parent, nativeDepth = 0, row = false, tap = false;
          if (ts.isJsxElement(owner) && owner.openingElement === node) owner = owner.parent;
          for (let p: ts.Node | undefined = owner; p; p = p.parent) {
            if (!ts.isJsxElement(p)) continue;
            const parent = kind(p.openingElement.tagName.getText(file)) ?? p.openingElement.tagName.getText(file);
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
      if (ts.isJsxElement(node) && kind(node.openingElement.tagName.getText(file))) {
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
  return { checked, missing };
}

test("every authored selector-row child/control and touch field carries the CSS bucket class", () => {
  const { checked, missing } = markerCoverage(join(import.meta.dir, ".."));
  expect(checked).toBeGreaterThan(50);
  expect(missing).toEqual([]);
});

test("a newly added part is discovered without a file list, including aliased helpers", () => {
  const root = mkdtempSync(join(tmpdir(), "dh-marker-"));
  const folder = join(root, "src/parts/new-widget"), file = join(folder, "view.tsx");
  try {
    mkdirSync(folder, { recursive: true });
    const source = 'import { SelectorRow as Choices } from "../kit/selector"; import { TapField as Field } from "../kit/tap"; const row = <Choices><button>Choose</button></Choices>; const field = <Field><input /></Field>;';
    writeFileSync(file, source);
    expect(markerCoverage(root).checked).toBe(2);
    expect(markerCoverage(root).missing).toHaveLength(2);
    expect(markerCoverage(root).missing.every(path => path.startsWith("src/parts/new-widget/view.tsx:"))).toBe(true);
    writeFileSync(file, source.replace("<button>", '<button className="dh-control">').replace("<input />", '<input className="dh-control" />'));
    expect(markerCoverage(root).missing).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

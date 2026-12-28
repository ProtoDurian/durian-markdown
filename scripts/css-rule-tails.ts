import { splitSel } from "./build-css";

/** A top-level class in the subject gives the browser a class bucket. Classes in :not/:has do not. */
export function hasClassTail(selector: string): boolean {
  let depth = 0, quote = "", tail = "";
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; continue; }
    if (c === "\\") { i++; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === "(" || c === "[") { depth++; continue; }
    if (c === ")" || c === "]") { depth--; continue; }
    if (depth) continue;
    if (/[\s>+~]/.test(c)) tail = "";
    else tail += c;
  }
  return /\.[\w-]+/.test(tail);
}

export function unbucketedSelectors(css: string): string[] {
  const out: string[] = [];
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  // At each nesting level, a top-level semicolon ends a declaration or statement.
  // Quoted strings, attribute selectors and functions may contain either delimiter.
  let start = 0, depth = 0, quote = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "\\") { i++; continue; }
    if (quote) { if (c === quote) quote = ""; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === "(" || c === "[") { depth++; continue; }
    if (c === ")" || c === "]") { depth--; continue; }
    if (depth) continue;
    if (c === ";") { start = i + 1; continue; }
    if (c !== "{") continue;
    const prelude = css.slice(start, i).trim();
    let end = i + 1, braces = 1, innerQuote = "", innerDepth = 0;
    for (; end < css.length && braces; end++) {
      const ch = css[end];
      if (ch === "\\") { end++; continue; }
      if (innerQuote) { if (ch === innerQuote) innerQuote = ""; continue; }
      if (ch === '"' || ch === "'") { innerQuote = ch; continue; }
      if (ch === "(" || ch === "[") { innerDepth++; continue; }
      if (ch === ")" || ch === "]") { innerDepth--; continue; }
      if (!innerDepth) { if (ch === "{") braces++; else if (ch === "}") braces--; }
    }
    const body = css.slice(i + 1, end - 1);
    if (!/^@(?:[\w-]*keyframes|font-face|property|page|counter-style)\b/.test(prelude) && !/^--[\w-]+\s*:/.test(prelude)) {
      if (!prelude.startsWith("@")) out.push(...splitSel(prelude).filter(s => !hasClassTail(s)));
      out.push(...unbucketedSelectors(body));
    }
    i = end - 1; start = end;
  }
  return out.sort();
}

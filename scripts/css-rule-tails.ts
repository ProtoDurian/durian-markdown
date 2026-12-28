import { rules, splitSel } from "./build-css";

/** A top-level class in the subject gives the browser a class bucket. Classes in :not/:has do not. */
export function hasClassTail(selector: string): boolean {
  let depth = 0, quote = "", tail = "";
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; continue; }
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
  for (const rule of rules(css.replace(/\/\*[\s\S]*?\*\//g, ""))) {
    if (/^@(media|supports|container|layer|scope)\b/.test(rule.prelude)) out.push(...unbucketedSelectors(rule.body));
    else if (!rule.prelude.startsWith("@")) {
      out.push(...splitSel(rule.prelude).filter(s => !hasClassTail(s)));
      if (rule.body.includes("{")) out.push(...unbucketedSelectors(rule.body));
    }
  }
  return out.sort();
}

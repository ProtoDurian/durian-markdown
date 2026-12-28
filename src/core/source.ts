/** Code Hike's serialized tokens; consumed as React text nodes, never HTML. */
export type SourceToken = string | [text: string, colour: string, ...rest: unknown[]];
export function sourceLines(hl: unknown): SourceToken[][] | undefined {
  const tokens = (hl as { tokens?: SourceToken[] } | undefined)?.tokens;
  if (!tokens) return;
  const lines: SourceToken[][] = [[]];
  for (const t of tokens) {
    const text = typeof t === "string" ? t : t[0], pieces = text.split("\n");
    pieces.forEach((p, i) => { if (i) lines.push([]); if (p) lines[lines.length - 1].push(typeof t === "string" ? p : [p, t[1]]); });
  }
  return lines;
}

/** A line git writes into a file it could not merge: <<<<<<< ours, ||||||| base, =======, >>>>>>> theirs. */
const CONFLICT = /^(?:<{7}|\|{7}|={7}|>{7})(?: [^\n]*)?\r?$/;
/** The numbers of the conflict marks among a text's lines. Seven = alone also underline a Markdown heading, so a text has marks only if it has a <<<<<<< or a >>>>>>>. */
function conflictLines(text: string): Set<number> | null {
  if (!/^(?:<{7}|>{7})(?: |\r?$)/m.test(text)) return null;
  const at = new Set<number>();
  text.split("\n").forEach((l, i) => { if (CONFLICT.test(l)) at.add(i); });
  return at;
}
/** Colours `text` with its conflict marks left plain. They are no part of any language: a grammar calls them an error, or colours the lines after them wrong, so it is given empty lines in their place. */
export async function colourAroundConflicts<H extends { tokens: unknown }>(text: string, colour: (t: string) => Promise<H>): Promise<H> {
  const marks = conflictLines(text);
  if (!marks) return colour(text);
  const src = text.split("\n"), h = await colour(src.map((l, i) => (marks.has(i) ? "" : l)).join("\n"));
  const out: SourceToken[] = marks.has(0) ? [src[0]] : [];
  let line = 0;
  for (const t of h.tokens as SourceToken[]) {
    const pieces = (typeof t === "string" ? t : t[0]).split("\n");
    pieces.forEach((p, i) => {
      if (i) { line++; out.push("\n"); if (marks.has(line)) out.push(src[line]); }
      if (p) out.push(typeof t === "string" ? p : [p, ...(t.slice(1) as [string, ...unknown[]])]);
    });
  }
  return { ...h, code: text, value: text, tokens: out };
}

const keywords = new Set("true false null nil none undefined select from where order by group having limit offset as and or not in is like between distinct asc desc count sum avg min max case when then else end join on union all const let var function return if for while class import export async await new throw try catch def lambda print public private static void package func type struct interface extends implements this self".split(" "));
/** Small linear fallback for live reader text (SQL, curl, logfmt) and unhighlighted documents.
 * Authored code continues to use Code Hike's full grammars on the server. No browser WASM or HTML sinks. */
export function sourceTokens(text: string, lang = "text"): SourceToken[] {
  if (!lang || /^(text|plain|plaintext)$/.test(lang) || CONFLICT.test(text)) return [text];
  if (lang === "csv") {
    // A quoted field may contain commas and escaped quotes. Keep every byte as written.
    const out: SourceToken[] = []; let at = 0, col = 0, quoted = false;
    for (let i = 0; i <= text.length; i++) {
      if (text[i] === '"') { if (quoted && text[i + 1] === '"') i++; else quoted = !quoted; }
      if (i === text.length || (!quoted && (text[i] === ',' || text[i] === '\n'))) {
        if (i > at) out.push([text.slice(at, i), `var(--syntax-${col % 2 ? "string" : "key"})`]);
        if (i < text.length) out.push(text[i]);
        col = text[i] === '\n' ? 0 : col + 1; at = i + 1;
      }
    }
    return out;
  }
  const out: SourceToken[] = [];
  // Every alternative consumes text; bounded matches and one forward scan keep hostile input linear.
  const re = /("(?:\\[\s\S]|[^"\\])*"|'(?:''|\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`)|(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|#[^\n]*|--[^\n]*)|\b(0x[\da-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b|([\p{L}_$][\p{L}\p{N}_$.-]*)|([^\p{L}\p{N}_$"'`/#-]+|[\s\S])/gu;
  for (const m of text.matchAll(re)) {
    const s = m[0], tail = text.slice(m.index! + s.length, m.index! + s.length + 100);
    let kind = m[1] ? (/^\s*:/.test(tail) ? "key" : "string") : m[2] ? "comment" : m[3] ? "number" : m[4] ? keywords.has(s.toLowerCase()) ? "keyword" : /^\s*[:=]/.test(tail) ? "key" : /^\s*\(/.test(tail) ? "function" : "" : "";
    // Diff source still conveys add/delete and hunk structure when a malformed diff stays raw.
    if (!kind && lang === "diff" && /^[+@-]/.test(s)) kind = s[0] === '+' ? "string" : s[0] === '-' ? "keyword" : "key";
    out.push(kind ? [s, `var(--syntax-${kind})`] : s);
  }
  return out;
}


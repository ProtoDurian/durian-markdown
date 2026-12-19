import React from "react";
import {sourceTokens, type SourceToken} from "../core/source";
export {sourceLines, sourceTokens, type SourceToken} from "../core/source";

/** Word marks are split at token boundaries, preserving syntax colour, exact text and search/diff highlights. */
export function SourceTokens({ text, lang, tokens, marks = [], markClass = "" }: { text: string; lang: string; tokens?: SourceToken[]; marks?: [number, number][]; markClass?: string }) {
  const ts = tokens ?? sourceTokens(text, lang), out: React.ReactNode[] = [];
  let at = 0, mi = 0;
  for (const t of ts) {
    const value = typeof t === "string" ? t : t[0], end = at + value.length;
    let from = at;
    while (mi < marks.length && marks[mi][1] <= from) mi++;
    while (from < end) {
      const m = marks[mi], marked = !!m && m[0] <= from && m[1] > from;
      const to = m ? Math.min(end, marked ? m[1] : Math.max(from + 1, m[0])) : end;
      const part = value.slice(from - at, to - at);
      out.push(typeof t === "string" && !marked ? <React.Fragment key={out.length}>{part}</React.Fragment> : <span key={out.length} style={typeof t === "string" ? undefined : { color: t[1] }} className={marked ? markClass : undefined}>{part}</span>);
      from = to; if (m && from >= m[1]) mi++;
    }
    at = end;
  }
  return <>{out}</>;
}

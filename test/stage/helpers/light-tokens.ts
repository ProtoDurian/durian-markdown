// The built stylesheet's tokens for the light page (every top-level `.dh-doc` / `:root` block in cascade order, plus the chart
// engine's own sheets), with `var()` and `color-mix()` resolved to colours: what the light-mode tests pair. `darkTok` overlays
// the `:root[data-theme="dark"]` block of theme.css (the dark page's own values) on the same set.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCss } from "../../../scripts/build-css";
import { mixOklab, parseHex, type RGB } from "./colour-maths";

const css = buildCss().replace(/\/\*[\s\S]*?\*\//g, "");
function topLevelBlocks(src: string): { sel: string; body: string }[] {
  const out: { sel: string; body: string }[] = []; let i = 0;
  while (i < src.length) {
    const o = src.indexOf("{", i); if (o < 0) break;
    let d = 1, k = o + 1; while (k < src.length && d > 0) { if (src[k] === "{") d++; else if (src[k] === "}") d--; k++; }
    out.push({ sel: src.slice(i, o).trim(), body: src.slice(o + 1, k - 1) }); i = k;
  }
  return out;
}
export const TOK: Record<string, string> = {};
const take = (src: string, only: boolean) => { for (const b of topLevelBlocks(src)) {
  if (b.sel.startsWith("@")) continue;
  if (!b.sel.split(",").every((x) => /^(:root|\.dh-doc)$/.test(x.trim()))) continue;
  for (const m of b.body.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)[;}]?/g)) if (!only || TOK[m[1]] === undefined) TOK[m[1]] = m[2].trim();
} };
take(css, false);
// light tokens of the stylesheets the package build leaves out of the one sheet (the chart engine's own)
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".css") ? [join(d, e.name)] : []));
for (const f of walk(join(import.meta.dir, "../../../src"))) take(readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, ""), true);
const NAMED: Record<string, RGB> = { white: [255, 255, 255], black: [0, 0, 0] };
export function resolve(v: string, d = 0, T: Record<string, string> = TOK): RGB | null {
  v = v.trim(); if (d > 24) return null;
  if (/^#[0-9a-f]{6}$/i.test(v)) return parseHex(v);
  if (NAMED[v]) return NAMED[v];
  const vr = /^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/.exec(v);
  if (vr) return T[vr[1]] !== undefined ? resolve(T[vr[1]], d + 1, T) : vr[2] ? resolve(vr[2], d + 1, T) : null;
  const cm = /^color-mix\(\s*in\s+(oklab|srgb)\s*,\s*([\s\S]+)\)$/.exec(v);
  if (cm) {
    const parts: string[] = []; let depth = 0, cur = "";
    for (const ch of cm[2]) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && depth === 0) { parts.push(cur); cur = ""; } else cur += ch; }
    parts.push(cur); if (parts.length !== 2) return null;
    const one = (p: string) => { const m = /^([\s\S]+?)\s+(\d+(?:\.\d+)?)%\s*$/.exec(p.trim()); return m ? { c: resolve(m[1], d + 1, T), p: +m[2] / 100 } : { c: resolve(p, d + 1, T), p: null as number | null }; };
    const a = one(parts[0]), b = one(parts[1]); if (!a.c || !b.c) return null;
    const pa = a.p ?? (b.p !== null ? 1 - b.p : 0.5);
    if (cm[1] === "srgb") return [0, 1, 2].map((k) => a.c![k] * pa + b.c![k] * (1 - pa)) as RGB;
    return mixOklab(a.c, b.c, pa);
  }
  return null;
}
export const tok = (n: string, T: Record<string, string> = TOK): RGB => { const c = resolve(`var(${n})`, 0, T); if (!c) throw new Error(`${n} does not resolve to a solid colour (${T[n]})`); return c; };
/** the dark page's tokens: the light set with theme.css's `:root[data-theme="dark"]` block on top */
export const DARK: Record<string, string> = { ...TOK };
{ const t = readFileSync(join(import.meta.dir, "../../../src/ui/theme.css"), "utf8"), i = t.indexOf(':root[data-theme="dark"]'), o = t.indexOf("{", i); let d = 0, k = o; for (; k < t.length; k++) { if (t[k] === "{") d++; else if (t[k] === "}" && --d === 0) break; }
  for (const m of t.slice(o + 1, k).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) DARK[m[1]] = m[2].trim(); }
/** a plain number or percentage token of the light page */
export const num = (n: string, T: Record<string, string> = TOK): number => parseFloat(T[n]);
const PAGE = "--bg", SURF = "--surface", STAGE = "--surface-2";


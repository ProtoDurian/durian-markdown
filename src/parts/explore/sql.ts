// Runs a parsed SELECT (sql-parse.ts) over the CSV rows. Read only by construction: it only builds new arrays.
// Work is metered on a Budget before it is done (rows x nodes per step, n log n per sort), so a heavy query ends with
// "too much work" and the tab stays live. No dynamic code and no wasm.
import { Budget, BudgetError } from "../../core/budget";
import type { J } from "../log/jq";
import { parseSql, SqlError, AGGS, type E, type Select, type SqlKind } from "./sql-parse";

export type V = number | string | null;
export type SqlResult = { ok: true; columns: string[]; rows: V[][]; total: number } | { ok: false; kind: SqlKind | "budget" | "error"; message: string };
export interface SqlTable { columns: string[]; rows: Record<string, J>[] }

// no `\d+\.?\d*`: on a long run of digits that ends in a letter it backs off in quadratic time (pass 19, S14)
const NUMERIC = /^\s*[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?\s*$/;
/** the budget of the query that is running (set by exec); num() pays for the text it reads */
let meter: Budget | null = null;
const num = (v: V): number | null => { if (typeof v === "number") return v; if (typeof v !== "string") return null; meter?.charge(v.length, 0, 0); return NUMERIC.test(v) ? Number(v) : null; };
const fin = (n: number): V => (Number.isFinite(n) ? n : null);
const tidy = (n: number): number => (Number.isInteger(n) ? n : +n.toPrecision(12));
const rank = (v: V) => (v === null ? 0 : typeof v === "number" ? 1 : 2);
/** a total order: NULL, then numbers, then text (the order ORDER BY, MIN, MAX and DISTINCT use) */
const order = (a: V, b: V): number => { const x = rank(a), y = rank(b); return x !== y ? x - y : a === b ? 0 : (a as number) < (b as number) ? -1 : 1; };
/** = < > between a number and a number-looking text compare as numbers; NULL gives NULL */
function cmp(a: V, b: V): number | null {
  if (a === null || b === null) return null;
  if (typeof a === "number" && typeof b === "string") { const n = num(b); return n === null ? -1 : order(a, n); }
  if (typeof a === "string" && typeof b === "number") { const n = num(a); return n === null ? 1 : order(n, b); }
  return order(a, b);
}
const truthy = (v: V | boolean): boolean | null => (v === null ? null : typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : false);
const bool = (b: boolean | null): V => (b === null ? null : b ? 1 : 0);

function like(text: string, pat: string, bud: Budget): boolean {
  bud.charge(text.length + pat.length + 1);
  const t = text.toLowerCase(), p = pat.toLowerCase(); let i = 0, j = 0, star = -1, mark = 0;
  while (i < t.length) {
    if (j < p.length && (p[j] === "_" || p[j] === t[i])) { i++; j++; }
    else if (j < p.length && p[j] === "%") { star = j++; mark = i; }
    else if (star >= 0) { j = star + 1; i = ++mark; }
    else return false;
  }
  while (j < p.length && p[j] === "%") j++;
  return j === p.length;
}

function scalar(name: string, a: V[], bud: Budget): V {
  if (name === "coalesce") return a.find((x) => x !== null) ?? null;
  if (a.some((x) => x === null)) return null;
  const s = (x: V) => String(x);
  switch (name) {
    case "abs": { const n = num(a[0]); return n === null ? null : Math.abs(n); }
    case "floor": { const n = num(a[0]); return n === null ? null : Math.floor(n); }
    case "ceil": { const n = num(a[0]); return n === null ? null : Math.ceil(n); }
    case "round": { const n = num(a[0]), d = a[1] === undefined ? 0 : num(a[1]); if (n === null || d === null) return null; const k = 10 ** Math.max(0, Math.min(12, Math.trunc(d))); return fin(Math.round(n * k) / k); }
    case "lower": bud.charge(s(a[0]).length, 0, s(a[0]).length); return s(a[0]).toLowerCase();
    case "upper": bud.charge(s(a[0]).length, 0, s(a[0]).length); return s(a[0]).toUpperCase();
    case "trim": bud.charge(s(a[0]).length, 0, s(a[0]).length); return s(a[0]).trim();
    case "length": return s(a[0]).length;
    case "substr": { const st = num(a[0 + 1]), ln = a[2] === undefined ? null : num(a[2]); if (st === null) return null; const str = s(a[0]); const from = st > 0 ? st - 1 : Math.max(0, str.length + st); const r = ln === null ? str.slice(from) : str.slice(from, from + Math.max(0, ln)); bud.charge(r.length, 0, r.length); return r; }
  }
  return null;
}

function agg(e: Extract<E, { t: "fn" }>, rows: V[][], ev: (e: E, row: V[], grp: V[][] | null) => V): V {
  if (e.star) return rows.length;
  let vals = rows.map((r) => ev(e.args[0], r, null)).filter((v) => v !== null);
  if (e.distinct) { const seen = new Set<string>(); vals = vals.filter((v) => { const k = typeof v + ":" + v; if (seen.has(k)) return false; seen.add(k); return true; }); }
  if (e.name === "count") return vals.length;
  if (e.name === "min" || e.name === "max") { if (!vals.length) return null; let best = vals[0]; for (const v of vals) if (e.name === "min" ? order(v, best) < 0 : order(v, best) > 0) best = v; return best; }
  const ns = vals.map((v) => (typeof v === "number" ? v : null)).filter((n): n is number => n !== null);
  if (!ns.length) return null;
  const sum = ns.reduce((x, y) => x + y, 0);
  return fin(e.name === "sum" ? tidy(sum) : sum / ns.length);
}

/** Run a read-only SELECT over the table (named `data`). Never throws: a refusal, a mistake or a spent budget comes back as { ok: false }. */
export function runSql(query: string, table: SqlTable, budget: Budget, maxChars = 500): SqlResult {
  try {
    const q: Select = parseSql(query, table.columns, maxChars);
    meter = budget;
    return exec(q, table, budget);
  } catch (e) {
    if (e instanceof SqlError) return { ok: false, kind: e.kind, message: e.message };
    if (e instanceof BudgetError) return { ok: false, kind: "budget", message: "Too much work for one query. Add a WHERE or a smaller LIMIT, or select fewer values." };
    if (e instanceof RangeError) return { ok: false, kind: "budget", message: "Too much work for one query. Make it smaller." };
    return { ok: false, kind: "error", message: "The query could not run. Check it and try again." };
  } finally { meter = null; }
}

function exec(q: Select, table: SqlTable, bud: Budget): SqlResult {
  const cols = table.columns, n = table.rows.length;
  bud.charge(n + 1, n * cols.length);
  const src: V[][] = table.rows.map((r) => cols.map((c) => { const v = r[c]; return typeof v === "number" ? v : typeof v === "string" ? (v === "" ? null : v) : v == null ? null : String(v); }));
  const ev = (e: E, row: V[], grp: V[][] | null): V => {
    switch (e.t) {
      case "num": case "str": return e.v;
      case "null": return null;
      case "col": return grp ? (grp.length ? grp[0][e.i] : null) : row[e.i];
      case "un": { const v = ev(e.e, row, grp); if (e.op === "not") { const t = truthy(v); return bool(t === null ? null : !t); } const x = num(v); return x === null ? null : -x; }
      case "is": return bool((ev(e.e, row, grp) === null) !== e.not);
      case "like": { const a = ev(e.e, row, grp), p = ev(e.p, row, grp); if (a === null || p === null) return null; return bool(like(String(a), String(p), bud) !== e.not); }
      case "in": { const a = ev(e.e, row, grp); if (a === null) return null; let hit = false, nul = false; for (const x of e.list) { const c = cmp(a, ev(x, row, grp)); if (c === null) nul = true; else if (c === 0) hit = true; } return bool(hit ? !e.not : nul ? null : e.not); }
      case "between": { const a = ev(e.e, row, grp), lo = cmp(a, ev(e.lo, row, grp)), hi = cmp(a, ev(e.hi, row, grp)); if (lo === null || hi === null) return null; return bool((lo >= 0 && hi <= 0) !== e.not); }
      case "fn": {
        if (AGGS.has(e.name)) { if (!grp) throw new SqlError("refused", `${e.name.toUpperCase()} is only allowed in the selected values, HAVING and ORDER BY.`); bud.charge(grp.length + 1); return agg(e, grp, ev); }
        return scalar(e.name, e.args.map((x) => ev(x, row, grp)), bud);
      }
      case "bin": {
        if (e.op === "and" || e.op === "or") {
          const a = truthy(ev(e.a, row, grp)); if (e.op === "and" && a === false) return 0; if (e.op === "or" && a === true) return 1;
          const b = truthy(ev(e.b, row, grp)); if (e.op === "and") return bool(b === false ? false : a === null || b === null ? null : true); return bool(b === true ? true : a === null || b === null ? null : false);
        }
        const a = ev(e.a, row, grp), b = ev(e.b, row, grp);
        if (e.op === "||") { if (a === null || b === null) return null; const s = String(a) + String(b); bud.charge(s.length, 0, s.length); return s; }
        if (["=", "!=", "<", "<=", ">", ">="].includes(e.op)) { const c = cmp(a, b); if (c === null) return null; return bool(e.op === "=" ? c === 0 : e.op === "!=" ? c !== 0 : e.op === "<" ? c < 0 : e.op === "<=" ? c <= 0 : e.op === ">" ? c > 0 : c >= 0); }
        const x = num(a), y = num(b); if (x === null || y === null) return null;
        return fin(e.op === "+" ? x + y : e.op === "-" ? x - y : e.op === "*" ? x * y : e.op === "/" ? (y === 0 ? NaN : x / y) : y === 0 ? NaN : x % y);
      }
    }
  };
  const keyOf = (vs: V[]) => vs.map((v) => (v === null ? "n" : typeof v === "number" ? "d" + v : "s" + v)).join("\u0001");
  // WHERE
  let rows = src;
  if (q.where) { const w = q.where; bud.charge(n * Math.max(1, q.nodes)); rows = src.filter((r) => truthy(ev(w, r, null)) === true); }
  const names: string[] = []; let out: { vals: V[]; keys: V[] }[];
  const sortKeys = (vals: V[], row: V[], grp: V[][] | null) => q.order.map((o) => ("item" in o.by ? vals[o.by.item] : ev(o.by.e, row, grp)));
  if (q.grouped) {
    const groups = new Map<string, V[][]>();
    if (q.group.length) {
      bud.charge(rows.length * q.group.length + 1);
      for (const r of rows) { const k = keyOf(q.group.map((g) => ev(g, r, null))); const g = groups.get(k); if (g) g.push(r); else groups.set(k, [r]); }
    } else groups.set("", rows);
    for (const it of q.items) names.push(it.name);
    const list = [...groups.values()];
    bud.charge(list.length * q.nodes + rows.length * q.nodes, list.length * q.items.length);
    out = [];
    for (const g of list) {
      const first = g[0] ?? [];
      if (q.having && truthy(ev(q.having, first, g)) !== true) continue;
      const vals = q.items.map((it) => ev(it.e!, first, g));
      out.push({ vals, keys: sortKeys(vals, first, g) });
    }
  } else {
    const at: number[] = [];
    for (const it of q.items) { at.push(names.length); if (it.e) names.push(it.name); else names.push(...cols); }
    bud.charge(rows.length * q.nodes + 1, rows.length * names.length);
    out = rows.map((r) => {
      const vals: V[] = []; for (const it of q.items) { if (it.e) vals.push(ev(it.e, r, null)); else vals.push(...r); }
      return { vals, keys: q.order.map((o) => ("item" in o.by ? vals[at[o.by.item]] : ev(o.by.e, r, null))) };
    });
  }
  if (q.distinct) { const seen = new Set<string>(); bud.charge(out.length + 1); out = out.filter((o) => { const k = keyOf(o.vals); if (seen.has(k)) return false; seen.add(k); return true; }); }
  if (q.order.length) {
    bud.charge(Math.ceil(out.length * Math.log2(Math.max(2, out.length))) * q.order.length + 1);
    out.sort((a, b) => { for (let i = 0; i < q.order.length; i++) { const c = order(a.keys[i], b.keys[i]); if (c) return q.order[i].desc ? -c : c; } return 0; });
  }
  const total = out.length, end = q.limit === null ? undefined : q.offset + q.limit;
  const slice = out.slice(q.offset, end);
  return { ok: true, columns: names, rows: slice.map((o) => o.vals.map((v) => (typeof v === "number" ? tidy(v) : v))), total };
}

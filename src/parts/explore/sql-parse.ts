// A small read-only SQL reader for the CSV table (pass 19, B12): one SELECT over one table named `data`.
// No library and no dynamic code: a tokenizer and a recursive-descent parser that make a plain tree (sql.ts runs it).
// This half is small on purpose: it also checks an author's `sql=` at parse time. Anything outside the list below is refused
// by name, never answered wrongly.
//   SELECT [DISTINCT] items FROM data [WHERE x] [GROUP BY x,..] [HAVING x] [ORDER BY x [ASC|DESC],..] [LIMIT n [OFFSET m]] [;]
//   x: numbers, 'text', NULL, columns, + - * / % ||, = != <> < <= > >=, AND OR NOT, IS [NOT] NULL, [NOT] LIKE, [NOT] IN (..), [NOT] BETWEEN a AND b,
//      COUNT SUM AVG MIN MAX (and COUNT(DISTINCT x)), ABS ROUND FLOOR CEIL LOWER UPPER LENGTH COALESCE SUBSTR TRIM
export const SQL_TABLE = "data";
export const SQL_ALLOWED = "SELECT with WHERE, ORDER BY, LIMIT and OFFSET, GROUP BY with COUNT, SUM, AVG, MIN and MAX, DISTINCT, AS, LIKE, IN, BETWEEN, AND, OR, NOT and simple arithmetic";
export type SqlKind = "refused" | "syntax" | "column";
export class SqlError extends Error { constructor(readonly kind: SqlKind, message: string) { super(message); } }

export type E =
  | { t: "num"; v: number } | { t: "str"; v: string } | { t: "null" }
  | { t: "col"; i: number }
  | { t: "un"; op: "-" | "not"; e: E }
  | { t: "bin"; op: string; a: E; b: E }
  | { t: "is"; e: E; not: boolean }
  | { t: "like"; e: E; p: E; not: boolean }
  | { t: "in"; e: E; list: E[]; not: boolean }
  | { t: "between"; e: E; lo: E; hi: E; not: boolean }
  | { t: "fn"; name: string; args: E[]; distinct: boolean; star: boolean };
export interface Item { e: E | null; name: string } // e null = `*`
export interface Order { by: { item: number } | { e: E }; desc: boolean }
export interface Select { distinct: boolean; items: Item[]; where: E | null; group: E[]; having: E | null; order: Order[]; limit: number | null; offset: number; grouped: boolean; nodes: number }

export const AGGS = new Set(["count", "sum", "avg", "min", "max"]);
const SCALARS: Record<string, [number, number]> = { abs: [1, 1], round: [1, 2], floor: [1, 1], ceil: [1, 1], ceiling: [1, 1], lower: [1, 1], upper: [1, 1], length: [1, 1], coalesce: [1, 8], substr: [2, 3], trim: [1, 1] };
const WRITES = new Set(["insert", "update", "delete", "drop", "create", "alter", "attach", "detach", "pragma", "replace", "vacuum", "begin", "commit", "rollback", "truncate", "reindex", "analyze", "explain", "with", "values", "set", "grant"]);
const NOT_SUPPORTED = new Set(["join", "inner", "left", "right", "outer", "cross", "natural", "union", "intersect", "except", "window", "over", "case", "cast", "exists", "using", "returning"]);
const RESERVED = new Set(["select", "from", "where", "group", "by", "having", "order", "limit", "offset", "as", "distinct", "and", "or", "not", "is", "null", "like", "in", "between", "asc", "desc", "all"]);
const MAX_DEPTH = 24;
const ALLOWED_FNS = "COUNT, SUM, AVG, MIN, MAX, ABS, ROUND, FLOOR, CEIL, LOWER, UPPER, LENGTH, COALESCE, SUBSTR, TRIM";

type Tok = { k: "num" | "str" | "id" | "qid" | "op" | "end"; v: string | number; at: number; to: number };
const refuse = (m: string): never => { throw new SqlError("refused", m); };
const bad = (m: string): never => { throw new SqlError("syntax", m); };

function lex(s: string): Tok[] {
  const out: Tok[] = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "-" && s[i + 1] === "-" || c === "/" && s[i + 1] === "*") refuse("Comments are not supported. Write the query without -- or /* */.");
    const at = i;
    if (/[0-9]/.test(c) || c === "." && /[0-9]/.test(s[i + 1] ?? "")) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i))!;
      i += m[0].length; if (/[A-Za-z_]/.test(s[i] ?? "")) bad(`A number is followed by letters at character ${at + 1}.`);
      out.push({ k: "num", v: Number(m[0]), at, to: i }); continue;
    }
    if (/[A-Za-z_]/.test(c)) { let j = i + 1; while (j < s.length && /[A-Za-z0-9_$]/.test(s[j])) j++; out.push({ k: "id", v: s.slice(i, j), at, to: j }); i = j; continue; }
    if (c === "'") { let j = i + 1, v = ""; for (;;) { if (j >= s.length) bad(`A text value starting at character ${at + 1} is never closed (missing ').`); if (s[j] === "'") { if (s[j + 1] === "'") { v += "'"; j += 2; continue; } break; } v += s[j++]; } out.push({ k: "str", v, at, to: j + 1 }); i = j + 1; continue; }
    if (c === '"' || c === "`" || c === "[") {
      const close = c === "[" ? "]" : c; const j = s.indexOf(close, i + 1);
      if (j < 0) bad(`A column name starting at character ${at + 1} is never closed (missing ${close}).`);
      out.push({ k: "qid", v: s.slice(i + 1, j), at, to: j + 1 }); i = j + 1; continue;
    }
    const two = s.slice(i, i + 2);
    if (["<=", ">=", "<>", "!=", "==", "||"].includes(two)) { out.push({ k: "op", v: two, at, to: i + 2 }); i += 2; continue; }
    if ("+-*/%=<>(),.;".includes(c)) { out.push({ k: "op", v: c, at, to: i + 1 }); i++; continue; }
    if (c === "?" || c === ":" || c === "@" || c === "$") refuse("Parameters are not supported. Write the value into the query.");
    bad(`The character ${JSON.stringify(c)} at character ${at + 1} is not understood.`);
  }
  out.push({ k: "end", v: "", at: s.length, to: s.length });
  return out;
}

/** Parse one SELECT over the table named `data`. `columns` are the CSV headers; an unknown column is an error that lists them. */
export function parseSql(query: string, columns: string[], maxChars = 500): Select {
  if (query.length > maxChars) throw new SqlError("refused", `The query is ${query.length} characters; at most ${maxChars}.`);
  const toks = lex(query); let p = 0, depth = 0, nodes = 0, sawAgg = false, inAgg = false, inWhere = false;
  const peek = () => toks[p], kw = (t: Tok = toks[p]) => (t.k === "id" ? String(t.v).toLowerCase() : "");
  const isKw = (w: string) => kw() === w;
  const eatKw = (w: string) => (isKw(w) ? (p++, true) : false);
  const isOp = (o: string) => peek().k === "op" && peek().v === o;
  const eatOp = (o: string) => (isOp(o) ? (p++, true) : false);
  const need = (o: string, what: string) => { if (!eatOp(o)) bad(`Expected ${what} at character ${peek().at + 1}.`); };
  const find = (name: string): number => {
    let i = columns.indexOf(name); if (i >= 0) return i;
    const low = name.toLowerCase(), hits = columns.map((c, j) => (c.toLowerCase() === low ? j : -1)).filter((j) => j >= 0);
    if (hits.length === 1) return hits[0];
    throw new SqlError("column", `There is no column "${name}". The columns are: ${columns.join(", ") || "(none)"}.`);
  };
  const guard = () => { if (++depth > MAX_DEPTH) refuse("The query nests too deep; make it simpler."); };
  const mk = <T extends E>(e: T): T => (nodes++, e);

  let aliases: { name: string; e: E | null }[] = [];
  const colOrAlias = (name: string, order: boolean): E | { item: number } => {
    if (order) { const k = aliases.findIndex((a) => a.name.toLowerCase() === name.toLowerCase()); if (k >= 0) return { item: k }; }
    try { return mk({ t: "col", i: find(name) }); } catch (e) {
      const k = aliases.findIndex((a) => a.e && a.name.toLowerCase() === name.toLowerCase());
      if (k >= 0 && !order) return aliases[k].e!;
      throw e;
    }
  };

  function parseOr(): E { guard(); let a = parseAnd(); while (eatKw("or")) a = mk({ t: "bin", op: "or", a, b: parseAnd() }); depth--; return a; }
  function parseAnd(): E { let a = parseNot(); while (eatKw("and")) a = mk({ t: "bin", op: "and", a, b: parseNot() }); return a; }
  function parseNot(): E { if (eatKw("not")) { guard(); const e = mk({ t: "un", op: "not", e: parseNot() } as E); depth--; return e; } return parseCmp(); }
  function parseCmp(): E {
    let a = parseAdd();
    for (;;) {
      const t = peek();
      if (t.k === "op" && ["=", "==", "!=", "<>", "<", "<=", ">", ">="].includes(t.v as string)) { p++; a = mk({ t: "bin", op: t.v === "==" ? "=" : t.v === "<>" ? "!=" : (t.v as string), a, b: parseAdd() }); continue; }
      if (isKw("is")) { p++; const not = eatKw("not"); if (!eatKw("null")) bad(`After IS write NULL or NOT NULL (character ${peek().at + 1}).`); a = mk({ t: "is", e: a, not }); continue; }
      const save = p, not = eatKw("not");
      if (eatKw("like")) { a = mk({ t: "like", e: a, p: parseAdd(), not }); continue; }
      if (eatKw("in")) {
        need("(", "( after IN"); if (isKw("select")) refuse("Subqueries are not supported. Use IN with a list of values: IN (1, 2, 3).");
        const list: E[] = []; do list.push(parseAdd()); while (eatOp(",")); need(")", ") to end the IN list");
        a = mk({ t: "in", e: a, list, not }); continue;
      }
      if (eatKw("between")) { const lo = parseAdd(); if (!eatKw("and")) bad(`BETWEEN needs AND: BETWEEN 1 AND 5 (character ${peek().at + 1}).`); a = mk({ t: "between", e: a, lo, hi: parseAdd(), not }); continue; }
      p = save; return a;
    }
  }
  function parseAdd(): E { let a = parseMul(); while (isOp("+") || isOp("-")) { const op = toks[p++].v as string; a = mk({ t: "bin", op, a, b: parseMul() }); } return a; }
  function parseMul(): E { let a = parseCat(); while (isOp("*") || isOp("/") || isOp("%")) { const op = toks[p++].v as string; a = mk({ t: "bin", op, a, b: parseCat() }); } return a; }
  function parseCat(): E { let a = parseUnary(); while (eatOp("||")) a = mk({ t: "bin", op: "||", a, b: parseUnary() }); return a; }
  function parseUnary(): E {
    if (isOp("-")) { p++; guard(); const e = parseUnary(); depth--; return e.t === "num" ? mk({ t: "num", v: -e.v }) : mk({ t: "un", op: "-", e }); }
    if (eatOp("+")) return parseUnary();
    return parsePrimary();
  }
  function parsePrimary(): E {
    const t = peek();
    if (t.k === "num") { p++; return mk({ t: "num", v: t.v as number }); }
    if (t.k === "str") { p++; return mk({ t: "str", v: t.v as string }); }
    if (t.k === "op" && t.v === "(") { p++; if (isKw("select")) refuse("Subqueries are not supported. Use WHERE, GROUP BY, ORDER BY and LIMIT on the one table."); guard(); const e = parseOr(); depth--; need(")", ") to close the bracket"); return e; }
    if (t.k === "qid") { p++; return colRef(t.v as string); }
    if (t.k === "id") {
      const w = kw(t);
      if (w === "null") { p++; return mk({ t: "null" }); }
      if (w === "true" || w === "false") { p++; return mk({ t: "num", v: w === "true" ? 1 : 0 }); }
      if (NOT_SUPPORTED.has(w)) refuse(`${String(t.v).toUpperCase()} is not supported. Allowed: ${SQL_ALLOWED}.`);
      if (toks[p + 1].k === "op" && toks[p + 1].v === "(") return parseCall(String(t.v));
      if (RESERVED.has(w)) bad(`Unexpected ${String(t.v).toUpperCase()} at character ${t.at + 1}.`);
      p++;
      if (isOp(".") && w === SQL_TABLE) { p++; const n = peek(); if (n.k !== "id" && n.k !== "qid") bad(`Expected a column name after "data." at character ${n.at + 1}.`); p++; return colRef(String(n.v)); }
      return colRef(String(t.v));
    }
    if (t.k === "end") bad("The query ends too early; an expression is missing at the end.");
    bad(`Unexpected "${query.slice(t.at, t.to)}" at character ${t.at + 1}.`);
    return null as never;
  }
  function colRef(name: string): E { return colOrAlias(name, false) as E; }
  function parseCall(raw: string): E {
    const name = raw.toLowerCase(); p += 2;
    if (AGGS.has(name)) {
      if (inWhere) refuse(`${raw.toUpperCase()} cannot be used in WHERE. Use HAVING to filter groups.`);
      if (inAgg) refuse("An aggregate (COUNT, SUM, AVG, MIN, MAX) cannot contain another aggregate.");
      sawAgg = true; inAgg = true;
      let star = false, distinct = false; const args: E[] = [];
      if (name === "count" && isOp("*")) { p++; star = true; } else { distinct = eatKw("distinct"); args.push(parseOr()); }
      need(")", ") to close " + raw.toUpperCase()); inAgg = false;
      return mk({ t: "fn", name, args, distinct, star });
    }
    const lim = SCALARS[name];
    if (!lim) refuse(`The function ${raw.toUpperCase()} is not available. Use ${ALLOWED_FNS}.`);
    const args: E[] = []; if (!isOp(")")) do args.push(parseOr()); while (eatOp(","));
    need(")", ") to close " + raw.toUpperCase());
    if (args.length < lim[0] || args.length > lim[1]) bad(`${raw.toUpperCase()} takes ${lim[0] === lim[1] ? lim[0] : `${lim[0]} to ${lim[1]}`} value${lim[1] === 1 ? "" : "s"}, not ${args.length}.`);
    return mk({ t: "fn", name: name === "ceiling" ? "ceil" : name, args, distinct: false, star: false });
  }

  // ---- statement
  const first = peek();
  if (first.k === "end") bad("The query is empty. Write a SELECT, for example SELECT * FROM data LIMIT 10.");
  if (!isKw("select")) {
    const w = kw(first);
    refuse(WRITES.has(w) ? `${String(first.v).toUpperCase()} is not allowed. This box is read only. Allowed: ${SQL_ALLOWED}.` : `Start with SELECT. Allowed: ${SQL_ALLOWED}.`);
  }
  p++;
  const distinct = eatKw("distinct"); if (!distinct) eatKw("all");
  const items: Item[] = [], rawItems: { e: E | null; name: string }[] = [];
  do {
    const startTok = p;
    if (isOp("*")) { p++; items.push({ e: null, name: "*" }); aliases.push({ name: "*", e: null }); continue; }
    const e = parseOr(); let name = "";
    if (eatKw("as")) { const t = toks[p++]; if (t.k !== "id" && t.k !== "qid" && t.k !== "str") bad(`Expected a name after AS at character ${t.at + 1}.`); name = String(t.v); }
    else if (peek().k === "id" && !RESERVED.has(kw()) && !NOT_SUPPORTED.has(kw())) name = String(toks[p++].v);
    else if (peek().k === "id" && NOT_SUPPORTED.has(kw())) refuse(`${String(peek().v).toUpperCase()} is not supported. Allowed: ${SQL_ALLOWED}.`);
    if (!name) name = e.t === "col" ? columns[e.i] : query.slice(toks[startTok].at, toks[p - 1].to).replace(/\s+/g, " ");
    items.push({ e, name }); aliases.push({ name, e }); rawItems.push({ e, name });
  } while (eatOp(","));
  if (!isKw("from")) bad(`Expected FROM ${SQL_TABLE} at character ${peek().at + 1}. The table is called ${SQL_TABLE}.`);
  p++;
  const tn = toks[p++];
  if (!(tn.k === "id" || tn.k === "qid") || String(tn.v).toLowerCase() !== SQL_TABLE) {
    if (tn.k === "op" && tn.v === "(") refuse("Subqueries are not supported. The table is called " + SQL_TABLE + ".");
    refuse(`There is only one table, called ${SQL_TABLE}. Write FROM ${SQL_TABLE}.`);
  }
  if (peek().k === "id" && !["where", "group", "having", "order", "limit", "offset", "as"].includes(kw()) && !NOT_SUPPORTED.has(kw())) refuse(`Table names cannot be renamed and there are no joins. Write FROM ${SQL_TABLE} and use the column names.`);
  if (eatKw("as")) refuse(`Table names cannot be renamed. Write FROM ${SQL_TABLE} and use the column names.`);
  if (eatOp(",")) refuse(`Joins are not supported. There is only one table, called ${SQL_TABLE}.`);
  if (peek().k === "id" && NOT_SUPPORTED.has(kw())) refuse(`${String(peek().v).toUpperCase()} is not supported. There is only one table, called ${SQL_TABLE}.`);
  let where: E | null = null, having: E | null = null, limit: number | null = null, offset = 0;
  const group: E[] = [], order: Order[] = [];
  const num = (what: string) => { const t = toks[p++]; if (t.k !== "num" || !Number.isInteger(t.v) || (t.v as number) < 0) bad(`${what} needs a whole number, 0 or more (character ${t.at + 1}).`); return t.v as number; };
  if (eatKw("where")) { inWhere = true; where = parseOr(); inWhere = false; }
  if (eatKw("group")) {
    if (!eatKw("by")) bad(`Expected BY after GROUP (character ${peek().at + 1}).`);
    do { const t = peek(); if (t.k === "num") { p++; const it = items[(t.v as number) - 1]; if (!it?.e) bad(`GROUP BY ${t.v} is not one of the selected values.`); group.push(it.e!); } else { inWhere = true; group.push(parseOr()); inWhere = false; } } while (eatOp(","));
  }
  if (eatKw("having")) having = parseOr();
  if (eatKw("order")) {
    if (!eatKw("by")) bad(`Expected BY after ORDER (character ${peek().at + 1}).`);
    do {
      const t = peek(), n = toks[p + 1], ends = n.k === "end" || (n.k === "op" && (n.v === "," || n.v === ";")) || ["asc", "desc", "limit", "offset"].includes(kw(n));
      let by: Order["by"];
      if (t.k === "num" && ends) { p++; const k = (t.v as number) - 1; if (!Number.isInteger(k) || k < 0 || k >= items.length || !items[k].e) bad(`ORDER BY ${t.v} is not one of the selected values.`); by = { item: k }; }
      else if ((t.k === "qid" || (t.k === "id" && !RESERVED.has(kw(t)) && !(n.k === "op" && n.v === "(")) ) && ends) { const r = colOrAlias(String(t.v), true); p++; by = "item" in r ? r : { e: r }; }
      else by = { e: parseOr() };
      const desc = eatKw("desc"); if (!desc) eatKw("asc");
      order.push({ by, desc });
    } while (eatOp(","));
  }
  if (eatKw("limit")) { limit = num("LIMIT"); if (eatKw("offset")) offset = num("OFFSET"); else if (eatOp(",")) { offset = limit; limit = num("LIMIT"); } }
  else if (isKw("offset")) { p++; offset = num("OFFSET"); }
  eatOp(";");
  if (peek().k !== "end") {
    if (toks[p - 1].v === ";" || (peek().k === "op" && peek().v === ";")) refuse("One statement at a time. Remove everything after the first ;.");
    const w = kw();
    if (w === "select") refuse("One statement at a time. UNION and subqueries are not supported.");
    if (NOT_SUPPORTED.has(w) || WRITES.has(w)) refuse(`${String(peek().v).toUpperCase()} is not supported. Allowed: ${SQL_ALLOWED}.`);
    bad(`Unexpected "${query.slice(peek().at, peek().to)}" at character ${peek().at + 1}.`);
  }

  // ---- grouping rules: with GROUP BY or an aggregate, every plain column must be inside an aggregate or be a GROUP BY value
  const grouped = group.length > 0 || sawAgg || (having !== null);
  if (grouped) {
    const same = (a: E, b: E) => JSON.stringify(a) === JSON.stringify(b);
    const ok = (e: E): void => {
      if (group.some((g) => same(g, e))) return;
      switch (e.t) {
        case "col": throw new SqlError("refused", `"${columns[e.i]}" must be in GROUP BY or inside COUNT, SUM, AVG, MIN or MAX.`);
        case "fn": if (AGGS.has(e.name)) return; e.args.forEach(ok); return;
        case "un": ok(e.e); return;
        case "bin": ok(e.a); ok(e.b); return;
        case "is": ok(e.e); return;
        case "like": ok(e.e); ok(e.p); return;
        case "in": ok(e.e); e.list.forEach(ok); return;
        case "between": ok(e.e); ok(e.lo); ok(e.hi); return;
        default: return;
      }
    };
    for (const it of items) { if (!it.e) throw new SqlError("refused", "* cannot be used with GROUP BY or COUNT/SUM/AVG/MIN/MAX. Name the columns."); ok(it.e); }
    if (having) ok(having);
    for (const o of order) if ("e" in o.by) ok(o.by.e);
  }
  if (having && !grouped) refuse("HAVING needs GROUP BY or an aggregate.");
  return { distinct, items, where, group, having, order, limit, offset, grouped, nodes: nodes + 1 };
}

/** The first problem with a query, as plain words, or "" when it is a good read-only SELECT over these columns. */
export function sqlProblem(query: string, columns: string[], maxChars = 500): string {
  try { parseSql(query, columns, maxChars); return ""; } catch (e) { if (e instanceof SqlError) return e.message; throw e; }
}

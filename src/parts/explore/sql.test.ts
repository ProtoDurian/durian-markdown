import { test, expect } from "bun:test";
import { Budget } from "../../core/budget";
import { runSql, type SqlTable } from "./sql";
import { sqlProblem } from "./sql-parse";

const table: SqlTable = {
  columns: ["region", "p50", "p95", "requests", "note"],
  rows: [
    { region: "us-west", p50: 42, p95: 120, requests: 1200000, note: "" },
    { region: "eu-central", p50: 55, p95: 180, requests: 830000, note: "slow" },
    { region: "ap-south", p50: 70, p95: 260, requests: 410000, note: "Slow disk" },
    { region: "us-east", p50: 40, p95: "", requests: 900000, note: "" },
    { region: "us-west", p50: 44, p95: 100, requests: 100, note: "n/a" },
  ],
};
const big = (): Budget => new Budget({ steps: 200000, values: 400000, chars: 1000000 }, null, null, "the SQL query");
const run = (q: string, t = table, b = big()) => runSql(q, t, b);
const rows = (q: string) => { const r = run(q); if (!r.ok) throw new Error(r.message); return r.rows; };
const refused = (q: string) => { const r = run(q); expect(r.ok).toBe(false); return r.ok ? "" : r.message; };

test("the starter query: filter, order, limit", () => {
  expect(rows("SELECT region, p95 FROM data WHERE p95 > 100 ORDER BY p95 DESC LIMIT 10")).toEqual([["ap-south", 260], ["eu-central", 180], ["us-west", 120]]);
});
test("star, aliases, columns named in any case, data.col, quoted names", () => {
  const r = run("select * from data limit 1"); expect(r.ok && r.columns).toEqual(table.columns);
  const a = run("SELECT region AS r, P95 p, data.p50, \"requests\" FROM data LIMIT 1"); expect(a.ok && a.columns).toEqual(["r", "p", "p50", "requests"]);
});
test("LIMIT, OFFSET, and the LIMIT n, m form", () => {
  expect(rows("SELECT p50 FROM data ORDER BY p50 LIMIT 2 OFFSET 1")).toEqual([[42], [44]]);
  expect(rows("SELECT p50 FROM data ORDER BY p50 LIMIT 1, 2")).toEqual([[42], [44]]);
});
test("LIKE is case insensitive, IN, BETWEEN, NOT, AND/OR", () => {
  expect(rows("SELECT region FROM data WHERE note LIKE 'slow%'")).toEqual([["eu-central"], ["ap-south"]]);
  expect(rows("SELECT region FROM data WHERE region LIKE '_s-%' ORDER BY region")).toEqual([["us-east"], ["us-west"], ["us-west"]]);
  expect(rows("SELECT p50 FROM data WHERE p50 IN (40, 42) ORDER BY p50")).toEqual([[40], [42]]);
  expect(rows("SELECT p50 FROM data WHERE p50 NOT IN (40, 42, 44) ORDER BY p50")).toEqual([[55], [70]]);
  expect(rows("SELECT p50 FROM data WHERE p50 BETWEEN 42 AND 55 ORDER BY p50")).toEqual([[42], [44], [55]]);
  expect(rows("SELECT p50 FROM data WHERE NOT (p50 > 42 OR p50 < 41)")).toEqual([[42]]);
  expect(rows("SELECT p50 FROM data WHERE p50 > 50 AND region LIKE 'eu%'")).toEqual([[55]]);
});
test("blank cells are NULL: IS NULL, comparisons give no match, sums skip them", () => {
  expect(rows("SELECT region FROM data WHERE p95 IS NULL")).toEqual([["us-east"]]);
  expect(rows("SELECT region FROM data WHERE p95 IS NOT NULL AND note IS NULL")).toEqual([["us-west"]]);
  expect(rows("SELECT region FROM data WHERE p95 < 1000 ORDER BY region").length).toBe(4);
  expect(rows("SELECT COUNT(*), COUNT(p95), SUM(p95), AVG(p95) FROM data")).toEqual([[5, 4, 660, 165]]);
  expect(rows("SELECT p95 FROM data ORDER BY p95 LIMIT 1")).toEqual([[null]]);
  expect(rows("SELECT p95 FROM data ORDER BY p95 DESC LIMIT 1")).toEqual([[260]]);
});
test("numbers are numbers, text is text: numeric order, text order, a number-looking text compares as a number", () => {
  const t: SqlTable = { columns: ["a"], rows: [{ a: 10 }, { a: 9 }, { a: "x" }, { a: 100 }] };
  expect(runSql("SELECT a FROM data ORDER BY a", t, big())).toMatchObject({ rows: [[9], [10], [100], ["x"]] });
  expect(runSql("SELECT a FROM data WHERE a > '50'", t, big())).toMatchObject({ rows: [["x"], [100]] });
  expect(runSql("SELECT a FROM data WHERE a = 'x'", t, big())).toMatchObject({ rows: [["x"]] });
  expect(runSql("SELECT a + 1 FROM data", t, big())).toMatchObject({ rows: [[11], [10], [null], [101]] });
});
test("arithmetic: precedence, unary minus, division by zero is NULL, floats are tidy", () => {
  expect(rows("SELECT 1 + 2 * 3, (1 + 2) * 3, -2 + 5, 7 % 4, 1 / 0, 0.1 + 0.2 FROM data LIMIT 1")).toEqual([[7, 9, 3, 3, null, 0.3]]);
  expect(rows("SELECT p95 / 4 AS q FROM data WHERE p95 = 100")).toEqual([[25]]);
  expect(rows("SELECT region || '!' FROM data LIMIT 1")).toEqual([["us-west!"]]);
  expect(run("SELECT p50 * 2 FROM data LIMIT 1")).toMatchObject({ columns: ["p50 * 2"] });
});
test("functions", () => {
  expect(rows("SELECT UPPER(region), LENGTH(region), ROUND(p95 / 7, 1), ABS(0 - p50), FLOOR(2.7), CEIL(2.1), COALESCE(note, 'none'), SUBSTR(region, 1, 2), TRIM('  a ') FROM data WHERE p95 = 120")).toEqual([["US-WEST", 7, 17.1, 42, 2, 3, "none", "us", "a"]]);
});
test("GROUP BY with COUNT, SUM, AVG, MIN, MAX, HAVING and ORDER BY an aggregate or an alias", () => {
  expect(rows("SELECT region, COUNT(*) AS n, SUM(requests), MIN(p50), MAX(p50) FROM data GROUP BY region ORDER BY n DESC, region")).toEqual([["us-west", 2, 1200100, 42, 44], ["ap-south", 1, 410000, 70, 70], ["eu-central", 1, 830000, 55, 55], ["us-east", 1, 900000, 40, 40]]);
  expect(rows("SELECT region FROM data GROUP BY region HAVING COUNT(*) > 1")).toEqual([["us-west"]]);
  expect(rows("SELECT region FROM data GROUP BY region ORDER BY SUM(requests) DESC LIMIT 1")).toEqual([["us-west"]]);
  expect(rows("SELECT COUNT(DISTINCT region) FROM data")).toEqual([[4]]);
  expect(rows("SELECT COUNT(*) FROM data WHERE p50 > 1000")).toEqual([[0]]);
  expect(rows("SELECT SUM(p50) FROM data WHERE p50 > 1000")).toEqual([[null]]);
});
test("DISTINCT and ORDER BY a position", () => {
  expect(rows("SELECT DISTINCT region FROM data ORDER BY 1 DESC LIMIT 2")).toEqual([["us-west"], ["us-east"]]);
  expect(rows("SELECT region, p50 FROM data ORDER BY 2 LIMIT 1")).toEqual([["us-east", 40]]);
});
test("a plain column next to an aggregate, or * with an aggregate, is refused in plain words", () => {
  expect(refused("SELECT region, COUNT(*) FROM data")).toMatch(/GROUP BY/);
  expect(refused("SELECT * FROM data GROUP BY region")).toMatch(/Name the columns/);
  expect(refused("SELECT region FROM data WHERE COUNT(*) > 1")).toMatch(/HAVING/);
});
test("everything that is not one read-only SELECT is refused, naming what is allowed", () => {
  for (const q of ["INSERT INTO data VALUES (1)", "UPDATE data SET p50 = 1", "DELETE FROM data", "DROP TABLE data", "ATTACH DATABASE 'x' AS y", "PRAGMA table_info(data)", "CREATE TABLE t (a)", "WITH x AS (SELECT 1) SELECT * FROM x", "  delete from data where 1"])
    expect(refused(q)).toMatch(/read only|Start with SELECT/);
  expect(refused("SELECT 1 FROM data; DROP TABLE data")).toMatch(/One statement/);
  expect(refused("SELECT * FROM data; SELECT * FROM data")).toMatch(/One statement/);
  expect(refused("SELECT * FROM data UNION SELECT * FROM data")).toMatch(/UNION/);
  expect(refused("SELECT * FROM data JOIN data d ON 1")).toMatch(/JOIN/);
  expect(refused("SELECT * FROM data a, data b")).toMatch(/no joins/);
  expect(refused("SELECT * FROM (SELECT * FROM data)")).toMatch(/Subqueries/);
  expect(refused("SELECT * FROM data WHERE p50 IN (SELECT p50 FROM data)")).toMatch(/Subqueries/);
  expect(refused("SELECT * FROM data WHERE p50 = (SELECT 1)")).toMatch(/Subqueries/);
  expect(refused("SELECT * FROM other")).toMatch(/called data/);
  expect(refused("SELECT load_extension('x') FROM data")).toMatch(/not available/);
  expect(refused("SELECT * FROM data -- hi")).toMatch(/Comments/);
  expect(refused("SELECT * FROM data /* hi */")).toMatch(/Comments/);
  expect(refused("SELECT * FROM data WHERE p50 = ?")).toMatch(/Parameters/);
  expect(refused("")).toMatch(/empty/);
  expect(refused("SELECT")).toMatch(/ends too early|Expected/);
  expect(refused("SELECT CASE WHEN 1 THEN 2 END FROM data")).toMatch(/CASE/);
});
test("injection-style input is only ever text or a refusal, and the data is never changed", () => {
  const before = JSON.stringify(table);
  expect(rows("SELECT region FROM data WHERE region = 'x'' OR ''1''=''1'")).toEqual([]);
  expect(rows("SELECT region FROM data WHERE region = '''; DROP TABLE data; --'")).toEqual([]);
  expect(refused("SELECT * FROM data WHERE region = 'x' OR 1=1; DROP TABLE data")).toMatch(/One statement/);
  expect(refused("SELECT * FROM data WHERE region = 'x' OR 1=1 --")).toMatch(/Comments/);
  expect(refused("SELECT * FROM data WHERE region = \"nope\"")).toMatch(/no column "nope"/);
  expect(refused("SELECT * FROM data WHERE __proto__ = 1")).toMatch(/no column/);
  expect(refused("SELECT constructor FROM data")).toMatch(/no column/);
  expect(JSON.stringify(table)).toBe(before);
});
test("an unknown column lists the columns", () => {
  expect(refused("SELECT nope FROM data")).toBe('There is no column "nope". The columns are: region, p50, p95, requests, note.');
  expect(sqlProblem("SELECT region FROM data", table.columns)).toBe("");
  expect(sqlProblem("SELECT nope FROM data", table.columns)).toMatch(/no column/);
  expect(sqlProblem("DROP TABLE data", table.columns)).toMatch(/read only/);
});
test("big input: a long query, deep brackets, many terms, and many rows are bounded", () => {
  expect(run("SELECT region FROM data WHERE " + "p50 = 1 OR ".repeat(100) + "p50 = 2")).toMatchObject({ ok: false });
  expect(refused("SELECT " + "(".repeat(400) + "1" + ")".repeat(400) + " FROM data")).toMatch(/characters|nests/);
  const deep = "(".repeat(60) + "1" + ")".repeat(60);
  expect(runSql("SELECT " + deep + " FROM data", table, big(), 500)).toMatchObject({ ok: false, message: expect.stringMatching(/nests too deep/) });
  expect(refused("SELECT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT NOT 1 FROM data")).toMatch(/nests too deep/);
  const many: SqlTable = { columns: ["a", "b"], rows: Array.from({ length: 5000 }, (_, i) => ({ a: i, b: "t" + (i % 7) })) };
  expect(runSql("SELECT b, COUNT(*) FROM data GROUP BY b ORDER BY b", many, big())).toMatchObject({ ok: true, total: 7 });
  const tiny = new Budget({ steps: 2000, values: 1e6, chars: 1e6 }, null, null, "the SQL query");
  const r = runSql("SELECT * FROM data ORDER BY b, a DESC", many, tiny);
  expect(r).toMatchObject({ ok: false, kind: "budget" }); expect(r.ok ? "" : r.message).toMatch(/too much work/i);
});
test("a heavy pattern or text growth ends with 'too much work' instead of hanging", () => {
  const t: SqlTable = { columns: ["a"], rows: Array.from({ length: 5000 }, () => ({ a: "a".repeat(100) })) };
  const small = () => new Budget({ steps: 100000, values: 400000, chars: 100000 }, null, null, "the SQL query");
  const start = Date.now();
  expect(runSql("SELECT a || a || a || a || a || a || a || a FROM data", t, small())).toMatchObject({ ok: false, kind: "budget" });
  expect(runSql("SELECT a FROM data WHERE a LIKE '%a%a%a%a%a%a%a%a%a%b'", t, new Budget({ steps: 100000, values: 400000, chars: 1e6 }, null, null, "q"))).toMatchObject({ ok: false, kind: "budget" });
  expect(Date.now() - start).toBeLessThan(3000);
});
test("LIKE with many wildcards is linear-ish, not exponential", () => {
  const t: SqlTable = { columns: ["a"], rows: [{ a: "a".repeat(200) }] };
  const start = Date.now();
  expect(runSql("SELECT a FROM data WHERE a LIKE '%a%a%a%a%a%a%a%a%a%a%a%b'", t, big())).toMatchObject({ ok: true, rows: [] });
  expect(Date.now() - start).toBeLessThan(500);
});
test("the result is a new table: no rows come back for a table with no rows", () => {
  expect(runSql("SELECT * FROM data", { columns: ["a"], rows: [] }, big())).toMatchObject({ ok: true, rows: [], total: 0 });
});

// pass 19 S14: a cell of 30,000 digits that ends in a letter made the number test back off in quadratic time (2 s a cell, and the
// budget never counted it). The test is linear now, and the cell's length is paid for.
test("S14: a long digit run ending in a letter is read in linear time", () => {
  const cell = "1".repeat(30000) + "x";
  const t: SqlTable = { columns: ["a"], rows: [{ a: cell }] };
  const t0 = performance.now();
  const r = runSql("SELECT abs(a), a + 1, a > 5 FROM data", t, big());
  const ms = performance.now() - t0;
  expect(r.ok).toBe(true);
  expect(r.ok && r.rows).toEqual([[null, null, 1]]);
  expect(ms).toBeLessThan(300);
});
test("S14: the length of a cell that is read as a number is charged", () => {
  const t: SqlTable = { columns: ["a"], rows: Array.from({ length: 50 }, () => ({ a: "7".repeat(30000) + "x" })) };
  const small = new Budget({ steps: 200000, values: 400000, chars: 1000000 }, null, null, "the SQL query");
  const r = runSql("SELECT abs(a) FROM data", t, small);
  expect(r.ok).toBe(false);
  expect(!r.ok && r.kind).toBe("budget");
  // a normal table is not touched
  expect(runSql("SELECT abs(p50) FROM data", table, big()).ok).toBe(true);
});

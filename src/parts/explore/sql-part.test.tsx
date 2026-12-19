import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parse, check } from "../../index";
import View from "./view";
import { sqlStarters } from "./table-view";

const csv = "region,p50,p95,requests\nus-west,42,120,1200000\neu-central,55,180,830000\nap-south,70,260,410000";
const src = (attrs = "") => "# Page\n\n```csv explore " + attrs + "\n" + csv + "\n```";
const data = (attrs = "") => { const b = parse(src(attrs)).blocks.find((x) => x.type === "explore")!; if (b.type !== "explore") throw Error("no explorer"); return b.data; };
const html = (attrs = "", st = false) => renderToStaticMarkup(React.createElement(View as any, { data: data(attrs), initialView: "rich", static: st ? "on" : false }));

test("sql= is checked at parse time: a good SELECT passes, anything else is an error that names the allowed list", () => {
  expect(check(parse(src('sql="SELECT region FROM data WHERE p95 > 100"'))).filter((p) => p.level === "error")).toEqual([]);
  for (const q of ["DROP TABLE data", "SELECT nope FROM data", "SELECT * FROM data; DELETE FROM data", "UPDATE data SET p50 = 1", "SELECT * FROM data JOIN data"]) {
    const errs = check(parse(src(`sql=${JSON.stringify(q)}`))).filter((p) => p.level === "error");
    expect(errs.length).toBe(1); expect(errs[0].message).toMatch(/explore: sql=: /);
  }
  expect(check(parse(src('sql="SELECT nope FROM data"'))).map((p) => p.message).join()).toContain("The columns are: region, p50, p95, requests");
});
test("the LLM view gets the query and its result rows, capped", () => {
  const d = parse(src('sql="SELECT region, p95 FROM data WHERE p95 > 100 ORDER BY p95 DESC LIMIT 10"'));
  expect(d.llm).toContain('SQL (read only, table data) "SELECT region, p95 FROM data WHERE p95 > 100 ORDER BY p95 DESC LIMIT 10" gives 3 rows');
  expect(d.llm).toContain("| region | p95 |\n| --- | --- |\n| ap-south | 260 |\n| eu-central | 180 |\n| us-west | 120 |");
  const big = "# P\n\n```csv explore sql=\"SELECT * FROM data\"\nn\n" + Array.from({ length: 500 }, (_, i) => i).join("\n") + "\n```";
  const t = parse(big).llm; expect(t).toContain("gives 500 rows, the first 200 shown"); expect(t.slice(t.indexOf("SQL (read only")).includes("| 450 |")).toBe(false); expect(t.slice(t.indexOf("SQL (read only")).includes("| 199 |")).toBe(true);
});
test("sql= is only for csv, and the option is documented in the unknown-option message", () => {
  expect(check(parse('# P\n\n```json explore sql="SELECT 1"\n{"a":1}\n```')).some((p) => /unknown option "sql"/.test(p.message))).toBe(true);
});
test("the table view has a folded SQL section with the table name, the columns and starter chips; it is gone in static mode", () => {
  const h = html();
  expect(h).toContain("<summary>SQL</summary>"); expect(h).toContain("<code>data</code>"); expect(h).toContain("<code>p95</code>");
  expect(h.replace(/<[^>]*>/g, "")).toContain("SELECT region, p50 FROM data WHERE p50 &gt; 55 ORDER BY p50 DESC LIMIT 10");
  expect(h).toMatch(/<input[^>]*enterKeyHint="go"|<input[^>]*enterkeyhint="go"/i); expect(h).toContain(">Run<");
  expect(h).not.toMatch(/<details class="dx-sql"[^>]* open/);
  expect(html("", true)).not.toContain("dx-sql");
});
test("an author sql= opens the box with its query and shows its result in the same table", () => {
  const h = html('sql="SELECT region, COUNT(*) AS n FROM data GROUP BY region ORDER BY region"');
  expect(h).toMatch(/<details class="dx-sql"[^>]* open/); expect(h).toContain("showing a result"); expect(h).toContain("Back to the table");
  expect(h).toContain("<th scope=\"col\"") ; expect(h).toContain(">n<"); expect(h).toContain("3 of 3 rows");
});
test("starter queries come from the table's own columns", () => {
  const rows = [{ region: "a", n: 1 }, { region: "b", n: 2 }, { region: "a", n: 30 }];
  expect(sqlStarters(["region", "n"], rows)).toEqual(["SELECT * FROM data LIMIT 10", "SELECT region, n FROM data WHERE n > 2 ORDER BY n DESC LIMIT 10", "SELECT region, COUNT(*) AS n, AVG(n) FROM data GROUP BY region"]);
  expect(sqlStarters(["my col", "select"], [{ "my col": "x", select: 1 }])[1]).toBe('SELECT "my col", "select" FROM data WHERE "select" > 1 ORDER BY "select" DESC LIMIT 10');
});

#### Explore

CSV opens as a table. Tick columns in **Columns**, set a filter per column in **Filter rows**, or tap a heading to cycle ascending, descending and source order. Controls work with touch and keyboard. The Rich | Raw switch keeps the original source available.

```csv explore columns=name,qty sort=-qty where="qty>1;name~tea"
name,qty
tea,2
cup,1
```

CSV author options: `columns=a,b` shows those headers in that order (default all). `sort=qty` sorts ascending; `sort=-qty` sorts descending; no sort keeps source order. `where="qty>1;name~tea"` joins conditions with **AND**. Use one condition per column: `column~text` for case-insensitive contains, or `column=number`, `column<number`, `column>number` for a decimal number. Spaces around operators are allowed. Semicolons separate conditions; commas separate columns. Header names containing these separators cannot be named in these options. Unknown columns, repeated columns, repeated conditions for a column and malformed conditions are errors. CSV `query=` still runs first; doccheck warns to use `columns=`, `sort=` and `where=`. A legacy query that returns a scalar shows its result read-only. The LLM view states the table options and shows the selected, filtered and sorted table; Raw keeps the author's CSV.

JSON, YAML and TOML keep their tree and jq controls. **One input** does both jobs: plain words search keys and values, count matches and open their ancestors. Text starting with `.` or `|` runs jq; use `. | length` for a function query. The label beside the input says **Search** or **jq**. Starter chips insert jq and sit on one row that scrolls sideways, including on touch screens. An authored `query=` still runs as jq, including function queries without a leading dot.

Start with a double quote to search text that begins with a dot or pipe: `".env"` searches for `.env`. The closing quote is optional while typing. If jq cannot parse the input, the same words are also searched as text in the original data; the status says, for example, **Not jq; 3 text matches**. Unsupported functions, errors while running jq and work limits still show their jq error. A valid jq query that returns null stays a jq result.

Blank cells do not turn an otherwise numeric CSV column into text. Its comparison menu includes **contains**, so an author's `where="p95~2"` stays visible as a text filter even on numbers. The menu always shows the comparison that is actually used.

```json explore query=".items[] | select(.qty > 1)"
{"items":[{"name":"tea","qty":2},{"name":"cup","qty":1}]}
```

Every explorer has a two-button switch in its header, **Rich | Raw**. Rich is the default: a table for CSV and a tree for JSON, YAML or TOML, with a table toggle for lists of objects. Raw is the source as plain read-only text with line numbers. Raw JSON is pretty-printed with 2 spaces; raw YAML, TOML and CSV stay as written (trailing blank lines cut). The switch is two keyboard-reachable buttons (`aria-pressed`). The raw box is a focusable region that scrolls sideways at a phone width, shows 1000 lines and asks for more. A static or printed explorer shows neither the switch nor the raw view. Without explore, the fence stays ordinary code. Author queries and table selection share the page budget; each reader query or table filter gets a fresh budget. For JSON, YAML and TOML the LLM reads the original data followed by the author query result. `:::llm` can replace any explorer's LLM text.

The query subset provides paths, iteration, select, map, pipes, arithmetic, arrays/objects, variables, conditionals, try, sorting/grouping, strings and a metered non-backtracking regex test. Unsupported syntax or functions are refused by name. Integer-looking object keys follow JavaScript order. CSV accepts quoted fields, doubled quotes and newlines in fields, and recognizes plain decimal numbers. YAML uses the host reader and its page, node and alias caps.

TOML is read by a small built-in reader: tables, arrays of tables, dotted and quoted keys, basic and literal strings (also multi-line), integers (with `_`, `0x`, `0o`, `0b`), floats, booleans, arrays and inline tables. Dates and times are kept as their text. A syntax error names its line (`toml line 3: ...`); a key written twice, a table written twice and values nested past 64 levels are refused. A key such as `__proto__` is plain data.

Caps (authored; strict in parentheses when lower): exploreChars 262144 (131072), exploreDepth 64 (32), exploreCsvRows 5000 (2500), exploreCsvCols 30 (20), exploreQueryChars 2000 (1000), exploreReaderQueryChars 500, exploreQueryDepth 100 (50), exploreQueryResults 10000 (5000), exploreRegexChars 2000, exploreRegexProgram 4000 (2000), exploreRegexRepeat 200, exploreQueryJsonChars 100000, exploreReaderSteps 200000 (100000), exploreReaderValues 400000 (200000), exploreReaderChars 1000000, exploreRowsPerNode 100, exploreSearchNodes 20000 (10000), exploreTableRows 200, exploreTableCols 12, exploreStringCut 120. Hosts can lower all caps.

Doccheck refuses unknown options, invalid JSON or YAML, malformed or unclosed CSV, duplicate headers, a missing CSV header or data row, too many columns/rows, too much data, nesting over the cap, query errors, unsupported syntax, too many query results, and work beyond the page budget.

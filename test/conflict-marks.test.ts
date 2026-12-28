// The lines git writes into a file it could not merge are plain text in every language, and the code around them keeps its colours.
import { expect, test } from "bun:test";
import { parse } from "../src/index";
import { highlight } from "../src/server";
import { colourAroundConflicts, sourceTokens, type SourceToken } from "../src/core/source";

const YAML = "name: shop\n<<<<<<< HEAD\nlog: debug\n=======\nlog: warn\n>>>>>>> incoming\nport: 80";
const plain = (ts: SourceToken[]) => ts.filter((t): t is string => typeof t === "string" || t[1] == null).map((t) => (typeof t === "string" ? t : t[0]));
const text = (ts: SourceToken[]) => ts.map((t) => (typeof t === "string" ? t : t[0])).join("");
const tokensOf = async (code: string, lang: string) => ((await highlight(parse(`# T\n\n\`\`\`${lang}\n${code}\n\`\`\`\n`))).blocks.flatMap((b) => (b.type === "markdown" ? b.md : [])).find((b) => b.t === "code") as unknown as { hl: { tokens: SourceToken[]; code: string } }).hl;

test("in yaml, ts and md the marks are plain, the text is whole and the lines around keep the colours they have alone", async () => {
  for (const lang of ["yaml", "ts", "md"]) {
    const h = await tokensOf(YAML, lang);
    expect(text(h.tokens), lang).toBe(YAML);
    expect(h.code, lang).toBe(YAML);
    for (const m of ["<<<<<<< HEAD", "=======", ">>>>>>> incoming"]) expect(plain(h.tokens), lang).toContain(m);
  }
  const alone = (await tokensOf("name: shop\n\nlog: debug\n\nlog: warn\n\nport: 80", "yaml")).tokens.filter((t) => typeof t !== "string").map((t) => [t[0].trim(), t[1]]).filter(([t]) => t);
  const kept = (await tokensOf(YAML, "yaml")).tokens.filter((t) => typeof t !== "string").map((t) => [t[0].trim(), t[1]]).filter(([t]) => t);
  expect(kept).toEqual(alone);
});
test("a diff's new lines too", async () => {
  const doc = await highlight(parse("# T\n\n```diff\n--- a/a.yaml\n+++ b/a.yaml\n@@ -1,1 +1,4 @@\n log: debug\n+=======\n+log: warn\n+>>>>>>> incoming\n```\n"));
  const lines = (doc.blocks.find((b) => b.type === "diff") as unknown as { data: { files: { hunks: { lines: { text: string; hl: SourceToken[] }[] }[] }[] } }).data.files[0].hunks[0].lines;
  for (const l of lines.filter((x) => /^[=>]/.test(x.text))) expect(plain(l.hl)).toEqual([l.text]);
  expect(plain(lines[0].hl)).not.toContain("log: debug");
});
test("a heading's underline of seven = is no conflict mark; marks at both ends are kept; the browser's own colours agree", async () => {
  let given = "";
  const colour = async (t: string) => { given = t; return { tokens: [t] as SourceToken[] }; };
  await colourAroundConflicts("Title\n=======\ntext", colour);
  expect(given).toBe("Title\n=======\ntext");
  const h = await colourAroundConflicts("<<<<<<< a\nx\n>>>>>>> b", colour);
  expect(given).toBe("\nx\n"); expect(text(h.tokens)).toBe("<<<<<<< a\nx\n>>>>>>> b");
  expect(sourceTokens(">>>>>>> incoming", "yaml")).toEqual([">>>>>>> incoming"]);
});

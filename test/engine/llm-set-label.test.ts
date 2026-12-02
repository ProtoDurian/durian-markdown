import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse, llmView } from "../../src/index";

// 0.8.1 item 3 draws `set id label=words` as the thing's title. The LLM view must still say the words changed, and name
// the thing by the words it carries now (0.8.0 said "msg now reads: encrypted."; the first 0.8.1 build dropped it and
// said the message still read "GET /" while it was encrypted)
test("a set label is read in the LLM view: 'now reads', and what is shown carries the new words", () => {
  const file = join(import.meta.dir, "../../fixtures/format/69-3d-the-seven-network-layers-and-a-scene-inside-the-scene.dh.md");
  const src = readFileSync(file, "utf8"), fm = src.slice(0, src.indexOf("\n---", 4) + 4), fence = /```animation[^\n]*\n[\s\S]*?\n```\n/.exec(src)![0];
  const llm = llmView(parse(`${fm}\n\n${fence}`, { path: "x.dh.md", engine: "new" }), { engine: "new" }); // the fence alone, as scripts/match.ts reads it
  expect(llm).toContain("msg now reads: encrypted.");
  expect(llm).toContain("msg now reads: GET /.");
  expect(llm).toMatch(/token msg "encrypted" at b4/);
  expect(llm).not.toMatch(/token msg "GET \/" at b4/);
});

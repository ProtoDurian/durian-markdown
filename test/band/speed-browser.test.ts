// The speed of the step players in a real browser: one choice for all players of a document, remembered for the tab, also for a part that
// wakes up later; and a document without a player costs nothing for it (no storage read: a chat is one document for every reply).
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { playerPages, type PlayerPages } from "../helpers/player-page";

setDefaultTimeout(60000);
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const anim = (id: string) => `\`\`\`animation #${id}\ntitle: ${id}\nbox a: A\nbox b: B\na -> b\n@start Two boxes.\n@step One.\na -> b: hello\n@step Two.\nlight b\n\`\`\`\n\n`;
const F = "---\nformat: 12\nroles:\n  box: 1\n---\n# Page\n\n", DOCS = { players: F + anim("one") + anim("two") + "Words.\n\n".repeat(120) + anim("three"), words: F + "Only words.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n" };
const BEFORE = `window.__reads = 0; { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { if (k === "dh-step-speed") window.__reads++; return get.call(this, k); }; }`;
const SPEEDS = `[...document.querySelectorAll(".btn-speed")].map((b) => b.textContent.trim())`;
let P: PlayerPages | null = null;
beforeAll(async () => { if (enabled) P = await playerPages(DOCS, { before: BEFORE }); }, 60000);
afterAll(async () => { await P?.close(); });

describe.skipIf(!enabled)("the speed of the step players", () => {
  test("one button changes every player of the document, and the tab keeps the choice", async () => {
    await P!.open("players", 1000); const at = () => P!.page.eval<string[]>(SPEEDS);
    expect(new Set(await at())).toEqual(new Set(["1×"]));
    await P!.page.eval(`document.querySelector(".btn-speed").click()`); await P!.page.sleep(200); expect((await at()).slice(0, 2)).toEqual(["1.5×", "1.5×"]);
    expect(await P!.page.eval<string | null>(`sessionStorage.getItem("dh-step-speed")`)).toBe("1.5");
    // a part far down the page that wakes up only now shows the choice too
    await P!.page.eval(`scrollTo(0, document.documentElement.scrollHeight)`); await P!.page.sleep(1500); expect(await at()).toEqual(["1.5×", "1.5×", "1.5×"]);
    await P!.open("players", 1000); await P!.page.sleep(600); expect((await at()).slice(0, 2)).toEqual(["1.5×", "1.5×"]);
    await P!.page.eval(`sessionStorage.removeItem("dh-step-speed")`);
  });
  test("a document without a player never asks for the speed", async () => {
    await P!.open("words", 1000); await P!.page.sleep(500); expect(await P!.page.eval<number>("window.__reads")).toBe(0);
  });
});

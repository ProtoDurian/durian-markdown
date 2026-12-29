// One drawing told in parts (SPEC 6.16): `continue=<id>` goes on from the last picture of an animation above without writing its boxes again,
// and `text list.1: words` changes one line of a box.
import { describe, expect, test } from "bun:test";
import { parse, llmView } from "../../../src/index";
import { collectNarration } from "../../../src/core/narration";
import { tryEngine } from "../../../src/engine/bridge";
import { baseCameraOf, cameraOf, frameOf } from "../../../src/engine/render/svg";

const F = "---\nformat: 12\n---\n# Page\n\n", fence = (words: string, body: string) => `\`\`\`animation ${words}\n${body}\n\`\`\`\n\nWords between.\n\n`;
const HEAD = "title: Booking\nrole s c1: services\n## Front\ns web: Website | takes the booking\ns pay: Payment | port: 80\n## Back\ns rooms: Rooms | 40 rooms | 12 free\nweb -> rooms\nweb -> pay";
const ONE = fence("#booking", `${HEAD}\n@step Ask: The website asks.\ncamera web rooms close\nweb -> rooms: any free?\n@step Book: One room less.\ntext rooms.2: 11 free\nlight rooms.2`);
const TWO = fence("continue=booking #bill", "title: The bill\n@start Eleven rooms are free.\ncamera pay close\n@step Pay: The card is charged.\nweb -> pay: 180\ntext pay.port: 443\n@step End: All of it.\ncamera all");
const THREE = fence("continue=bill", "@step Again: One more guest.\ntext rooms.2: 10 free");
const anims = (md: string): any[] => (parse(md, { path: "t.dh.md" }) as any).blocks.filter((b: any) => b.type === "animation");
const drawn = (md: string) => anims(md).map((b) => { const t = tryEngine(b); if (!t.c) throw new Error(t.err!); return t.c; });
const why = (md: string, n: number) => tryEngine(anims(md)[n]).err;

describe("continue=<id>", () => {
  const [one, two, three] = drawn(F + ONE + TWO + THREE);
  test("goes on from the last picture, with its own title, start and steps", () => {
    expect(two.model.title).toBe("The bill"); expect(two.model.steps.map((s) => s.title)).toEqual(["Eleven rooms are free.", "Pay", "End"]);
    expect(two.states.map((s) => s.things.rooms.text?.[1])).toEqual(["11 free", "11 free", "11 free", "11 free"]);
    expect(three.model.title).toBe("Booking"); expect(three.states.at(-1)!.things.rooms.text).toEqual(["40 rooms", "10 free"]);
    expect(three.states[0].things.pay.text).toEqual(["port: 443"]); // a third part goes on from the second
    expect(one.states.at(-1)!.things.pay.text).toBeNull(); // and the parts before stay as they were
  });
  test("its boxes stand where they stood, and nothing the last step lit or said is left over", () => {
    for (const w of [356, 730]) {
      const p = two.plan(w), first = p.rects(0); for (let k = 1; k < two.states.length; k++) expect(p.rects(k)).toEqual(first);
      expect(frameOf(p, 1).some((x) => /eng-line-lit|stg-hot/.test(x.cls ?? ""))).toBe(false); expect(two.motions[0].touched).toEqual([]); expect(two.motions[1].touched).toEqual([]);
    }
  });
  test("begins at the whole picture, or at the part its first lines name", () => {
    const zoomed = (c: typeof two, k: number) => cameraOf(c, c.plan(356), k).w < baseCameraOf(c, c.plan(356), k).w - 1;
    expect([zoomed(two, 1), zoomed(two, 3), zoomed(three, 1)]).toEqual([true, false, false]);
  });
  test("the LLM view starts with the picture as it was left, and the voice reads only its own steps", () => {
    const llm = llmView(parse(F + ONE + TWO, { path: "t.dh.md" })), part = llm.slice(llm.indexOf("The bill"));
    expect(part).toContain('box rooms "Rooms; 40 rooms; 11 free"'); expect(part).toContain("1. Pay: The card is charged."); expect(part).not.toContain("Ask:");
    const said = collectNarration(parse(F + ONE + TWO, { path: "t.dh.md" }), { all: true }).map((x) => x.text).join(" | ");
    expect(said.match(/The website asks\./g)?.length).toBe(1); expect(said).toContain("Eleven rooms are free.");
  });
  test("nothing said, noted or lit is carried over, a tone or a dimmed box is; and it works across tabs", () => {
    const said = fence("#said", `${HEAD}\n@step A: One.\nweb -> pay: 180\nsay web: hello\nnote: a note\nlight pay\ndim rooms`), next = fence("continue=said", "@step B: Two.\nlight web"), c = drawn(F + said + next)[1];
    for (const w of [356, 730]) expect(JSON.stringify(frameOf(c.plan(w), 1))).not.toMatch(/hello|a note|"180"/);
    expect(c.states[1].things.rooms.dim).toBe(true);
    const tabs: any = parse(F + ":::tabs\n\n## One\n\n" + said + "## Two\n\n" + next + ":::\n", { path: "t.dh.md" }), inner = tabs.blocks.find((b: any) => b.type === "tabs").items[1].body.find((b: any) => b.type === "animation");
    expect(tryEngine(inner).err).toBeNull();
  });
  test("a page goes on with a picture at most 24 times", () => {
    const md = F + ONE + Array.from({ length: 25 }, (_, i) => fence("continue=booking", `@step S${i}: Again.\nlight web`)).join(""), all = anims(md);
    expect(all[24].anim.noBefore).toBeUndefined(); expect(all[25].anim.noBefore).toContain("24 times");
  });
  test("one clear message when there is nothing to go on from", () => {
    expect(why(F + TWO, 0)).toBe("line 6: continue=booking: there is no animation #booking above this one");
    expect(why(F + TWO + ONE, 0)).toContain("above this one");
    expect(why("# Page\n\n" + TWO, 0)).toContain("format: 12");
    expect(why(F + ONE.replace("text rooms.2", "text rooms.7") + TWO, 1)).toMatch(/^line \d+: continue: the animation it goes on from cannot be drawn \(line \d+: text rooms\.7: rooms has 2 lines in this step\)$/);
    const inside = fence("#in", `${HEAD}\nscene up "Website"\ns form: Form\nend\n@step In: Inside.\nenter up from web\n@step Fill: Ana fills it in.\nlight form\n@step Send: She sends it.\ntone form good`), after = fence("continue=in", "@step Pay: It pays.\nweb -> pay: 180");
    expect(why(F + inside + after, 1)).toContain("ends inside a scene; end it with a step that says leave");
    expect(why(F + inside.replace(/\n```/, "\n@step Out: Back.\nleave\n```") + after, 1)).toBeNull();
  });
});

describe("text list.1: words", () => {
  const at = (lines: string) => drawn(F + fence("", `${HEAD}\n@step A: One.\n${lines}`))[0].states.at(-1)!.things;
  test("changes one line, by number or by its word, and leaves the others", () => {
    expect(at("text rooms.1: 39 rooms").rooms.text).toEqual(["39 rooms", "12 free"]);
    expect(at("text pay.port: 443").pay.text).toEqual(["port: 443"]);
    expect(at("text rooms: a | b\n@step B: Two.\ntext rooms.2: c").rooms.text).toEqual(["a", "c"]);
  });
  test("a line that is not there and the name are refused", () => {
    const no = (l: string) => why(F + fence("", `${HEAD}\n@step A: One.\n${l}`), 0)!;
    expect(no("text rooms.3: x")).toMatch(/^line \d+: text rooms\.3: rooms has 2 lines in this step$/); expect(no("text rooms.0: x")).toContain("line 0 is the name of rooms");
  });
});

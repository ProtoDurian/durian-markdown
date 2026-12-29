// Narration made at build time (SPEC 4.2, pass 21g item 11b): which steps are read aloud (collectNarration), the cache key,
// narrate() with a fake synthesiser (a cache hit makes nothing; a miss makes one file per distinct caption), the manifest's
// shape, doccheck's refusals and the LLM view. The player (the speaker button, the audio) is test/narration-browser.test.ts.
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { parse, check, llmView } from "../src/index";
import { DhDocument } from "../src/react/index";
import { DEFAULT_VOICE, NARRATE_VOICES, collectNarration, narrationKey, narrationKeyText, sha256Hex, spoken } from "../src/core/narration";
import { narrate, KOKORO_JS_VERSION, type NarrateBackend, type NarrateJob } from "../src/node/narrate";
import { main as cli } from "../src/node/narrate-cli";

const ANIM = (info: string) => "```animation" + info + "\nrole app c1: the app\nrole data c3: the data\napp web [box]: app\ndata db [cylinder]: db\nweb -> db: read\n@step The client sends a request.\nlight web\n@step The server answers.\nlight db\n@step Done.\nlight web,db\n```\n";
const SEQ = (info: string) => "```sequence" + info + "\nactor u \"user\"\nparticipant s \"server\"\n@step The user asks.\nu -> s: ask\n@step The server replies.\ns --> u: reply\n```\n";
const STATE = (info: string) => "```state" + info + "\n[start] -> cart\ncart -> paying \"check out\"\n@step Idle.\nat cart\n@step Busy now.\nfire check out\n```\n";
const page = (body: string, fm = "") => `---\nformat: 12${fm ? `\n${fm}` : ""}\n---\n# Page\n\n${body}`;
const items = (md: string) => collectNarration(parse(md, { path: "p.dh.md" }));
const problems = (md: string) => check(parse(md, { path: "p.dh.md" })).map((p) => `${p.level}: ${p.message}`);

describe("collectNarration: which steps are read aloud", () => {
  test("a part with no narrate word is not read; the fence word reads every step's caption", () => {
    expect(items(page(ANIM("")))).toEqual([]);
    const got = items(page(ANIM(" narrate")));
    expect(got.map((i) => i.step)).toEqual([1, 2, 3]); // 0 is the start: nobody wrote words for it, so it is silent
    expect(got.map((i) => i.text)).toEqual(["The client sends a request.", "The server answers.", "Done."]);
    expect(new Set(got.map((i) => i.voice))).toEqual(new Set([DEFAULT_VOICE]));
  });
  test("narrate on the animation is not taken for its kind, and a 3d word before it still works", () => {
    const got = items(page(ANIM(" narrate voice=bf_emma")));
    expect(got.length).toBe(3);
    expect(got[0].voice).toBe("bf_emma");
  });
  test("the front matter narrates every stepped part; narrate=off turns one off; voice: is the page's", () => {
    const md = page(ANIM("") + "\n" + SEQ("") + "\n" + STATE(" narrate=off"), "narrate: true\nvoice: am_michael");
    const got = items(md);
    expect(new Set(got.map((i) => i.part)).size).toBe(2);
    expect(new Set(got.map((i) => i.voice))).toEqual(new Set(["am_michael"]));
    expect(got.filter((i) => i.text.startsWith("Idle")).length).toBe(0);
  });
  test("a fence's voice wins over the page's", () => {
    const got = items(page(ANIM(" narrate voice=bm_george") + "\n" + SEQ(" narrate"), "voice: af_nova"));
    expect(new Set(got.map((i) => i.voice))).toEqual(new Set(["bm_george", "af_nova"]));
  });
  test("state, class, ER and sequence are read; a static part, and a part with one state, are not", () => {
    expect(items(page(STATE(" narrate"))).map((i) => [i.step, i.text])).toEqual([[1, "Idle."], [2, "Busy now."]]);
    expect(items(page(SEQ(" narrate"))).map((i) => i.text)).toEqual(["The user asks.", "The server replies."]);
    expect(items(page(ANIM(" narrate static")))).toEqual([]);
    expect(items(page("```animation narrate\nbox a \"A\"\n```\n"))).toEqual([]);
  });
  test("a step's title before the colon is shown, not spoken; the author's words of the start are spoken", () => {
    const md = page("```animation narrate\nrole s c1: s\ns q: queue\ns w: worker\nq -> w\n@start A job is in the queue.\n@step Queue: The job waits.\nlight q\n@step **Answer**: The worker is done\nlight w\n```\n");
    expect(items(md).map((i) => [i.step, i.text])).toEqual([[0, "A job is in the queue."], [1, "The job waits."], [2, "The worker is done."]]);
    const out = renderToString(React.createElement(DhDocument, { doc: parse(md, { path: "p.dh.md" }) as any }));
    expect(out).toMatch(/eng-step-title">Queue/); // the reader still sees it
  });
  test("a part inside a tab is found", () => {
    const md = page(":::tabs\n#### One\n" + SEQ(" narrate") + "#### Two\nPlain words.\n:::\n");
    expect(items(md).map((i) => i.text)).toEqual(["The user asks.", "The server replies."]);
  });
  test("spoken words drop the marks and close the sentence", () => {
    expect(spoken("Open **the** `config` file")).toBe("Open the config file.");
    expect(spoken("  Already done!  ")).toBe("Already done!");
  });
});

describe("the cache key", () => {
  const base = { text: "Hello there.", voice: "af_heart", model: "m", dtype: "fp32", version: "1.2.1", speed: 1 };
  test("is stable, short, and changes with the words, the voice, the model, the precision, the version and the speed", () => {
    const k = narrationKey(base);
    expect(narrationKey({ ...base })).toBe(k);
    expect(k).toMatch(/^[0-9a-f]{24}$/);
    for (const change of [{ text: "Hello there!" }, { voice: "bf_emma" }, { model: "n" }, { dtype: "q8" }, { version: "1.3.0" }, { speed: 1.1 }]) expect(narrationKey({ ...base, ...change })).not.toBe(k);
  });
  test("two inputs never share the hashed text", () => {
    expect(narrationKeyText({ ...base, text: "a", voice: "b" })).not.toBe(narrationKeyText({ ...base, text: "a\u0000b", voice: "" }));
  });
  test("sha256 is the real one", () => {
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("a".repeat(1000))).toBe("41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3");
  });
});

/** a synthesiser that writes tiny files and counts the lines it was asked for */
function fake(): { backend: NarrateBackend; made: NarrateJob[] } {
  const made: NarrateJob[] = [];
  return {
    made,
    backend: {
      ready: async () => null,
      make: async (jobs, { outDir }) => {
        for (const j of jobs) {
          made.push(j);
          writeFileSync(join(outDir, `${j.key}.ogg`, ), "ogg"); writeFileSync(join(outDir, `${j.key}.mp3`), "mp3");
          writeFileSync(join(outDir, `${j.key}.json`), JSON.stringify({ ms: 1000 + j.text.length * 10 }));
        }
      },
    },
  };
}
const tmp = () => mkdtempSync(join(tmpdir(), "dh-narrate-"));

describe("narrate: cache and manifest", () => {
  test("makes one file set per distinct caption, returns the manifest, and a second run makes nothing", async () => {
    const out = tmp();
    try {
      const doc = parse(page(ANIM(" narrate") + "\n" + SEQ(" narrate")), { path: "p.dh.md" });
      const f = fake();
      const r1 = await narrate(doc, { outDir: out, urlBase: "/a/", backend: f.backend });
      expect(r1.made).toBe(5); // 3 steps and 2; a start with no words has no line
      expect(r1.cached).toBe(0); expect(r1.missing).toEqual([]);
      expect(f.made.length).toBe(5);
      const parts = Object.keys(r1.manifest);
      expect(parts.length).toBe(2);
      expect(r1.manifest[parts[0]][0]).toBeNull(); // the start's slot stays, so slot k is frame k
      const e = r1.manifest[parts[0]][1]!;
      expect(e.src).toMatch(/^\/a\/[0-9a-f]{24}\.ogg$/); expect(e.alt).toMatch(/\.mp3$/); expect(e.ms).toBeGreaterThan(0);
      expect(r1.manifest[parts[0]].length).toBe(4);
      expect(readdirSync(out).filter((n) => n.endsWith(".ogg")).length).toBe(5);
      const f2 = fake();
      const r2 = await narrate(doc, { outDir: out, urlBase: "/a/", backend: f2.backend });
      expect(f2.made.length).toBe(0); expect(r2.made).toBe(0); expect(r2.cached).toBe(5);
      expect(r2.manifest).toEqual(r1.manifest);
      expect(readdirSync(out).some((n) => n.startsWith(".work"))).toBe(false);
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
  test("the same caption in two places is one file; an edited caption is made again and the old one is left", async () => {
    const out = tmp();
    try {
      const a = parse(page(ANIM(" narrate") + "\n" + ANIM(" narrate")), { path: "p.dh.md" });
      const f = fake();
      await narrate(a, { outDir: out, backend: f.backend });
      expect(f.made.length).toBe(3);
      const b = parse(page(ANIM(" narrate").replace("The server answers.", "The server replies.")), { path: "p.dh.md" });
      const f2 = fake();
      await narrate(b, { outDir: out, backend: f2.backend });
      expect(f2.made.map((j) => j.text)).toEqual(["The server replies."]);
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
  test("a voice change makes the line again", async () => {
    const out = tmp();
    try {
      const f = fake();
      await narrate(parse(page(SEQ(" narrate")), { path: "p.dh.md" }), { outDir: out, backend: f.backend });
      const f2 = fake();
      await narrate(parse(page(SEQ(" narrate voice=bf_emma")), { path: "p.dh.md" }), { outDir: out, backend: f2.backend });
      expect(f2.made.length).toBe(2); expect(f2.made[0].voice).toBe("bf_emma");
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
  test("with no synthesiser it still returns the lines on disk, and says once what is missing", async () => {
    const out = tmp();
    try {
      const doc = parse(page(SEQ(" narrate")), { path: "p.dh.md" });
      await narrate(doc, { outDir: out, backend: fake().backend });
      const longer = parse(page(SEQ(" narrate") + "\n" + STATE(" narrate")), { path: "p.dh.md" });
      const down: NarrateBackend = { ready: async () => "kokoro-js is not installed", make: async () => { throw new Error("must not run"); } };
      const r = await narrate(longer, { outDir: out, backend: down });
      expect(r.made).toBe(0); expect(r.warnings.length).toBe(1); expect(r.warnings[0]).toContain("kokoro-js is not installed");
      expect(r.missing.length).toBe(2); expect(Object.keys(r.manifest).length).toBe(1);
      const c = await narrate(longer, { outDir: out, checkOnly: true, backend: { ready: async () => { throw new Error("not asked"); }, make: async () => { throw new Error("not asked"); } } });
      expect(c.missing.length).toBe(2); expect(c.made).toBe(0);
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
  test("an unknown voice is refused with the list", async () => {
    const out = tmp();
    try { await expect(narrate([{ part: "p", step: 0, text: "Hi.", voice: "zz_nobody" }], { outDir: out, backend: fake().backend })).rejects.toThrow(/af_heart/); }
    finally { rmSync(out, { recursive: true, force: true }); }
  });
  test("the default backend without kokoro-js says so and keeps the page alive", async () => {
    const out = tmp(), empty = tmp();
    try {
      const r = await narrate(parse(page(SEQ(" narrate")), { path: "p.dh.md" }), { outDir: out, resolveFrom: empty });
      expect(r.manifest).toEqual({}); expect(r.warnings.length).toBe(1); expect(r.missing.length).toBe(2);
    } finally { rmSync(out, { recursive: true, force: true }); rmSync(empty, { recursive: true, force: true }); }
  });
  test("the key's version is the peer range", async () => {
    const pkg = JSON.parse(await Bun.file(join(import.meta.dir, "../package.json")).text());
    expect(pkg.peerDependencies["kokoro-js"]).toBe(KOKORO_JS_VERSION);
    expect(pkg.peerDependenciesMeta["kokoro-js"].optional).toBe(true);
    expect(pkg.dependencies["kokoro-js"]).toBeUndefined();
  });
});

describe("dh-narrate", () => {
  test("--check fails (exit 1) while a narrated step has no file, and says how many", async () => {
    const dir = tmp(), outDir = join(tmp(), "audio"), lines: string[] = [];
    try {
      writeFileSync(join(dir, "a.dh.md"), page(SEQ(" narrate")));
      const code = await cli([dir, "--out", outDir, "--check"], { out: (s) => lines.push(s), err: (s) => lines.push(s) });
      expect(code).toBe(1);
      expect(lines.join("\n")).toMatch(/2 steps in 1 page: 0 lines cached, 0 made, 2 steps with no audio/);
      expect(existsSync(outDir)).toBe(false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  test("usage and an unknown voice exit 2", async () => {
    const e: string[] = [];
    expect(await cli([], { out: () => {}, err: (s) => e.push(s) })).toBe(2);
    expect(await cli(["x", "--out", "y", "--voice", "nope"], { out: () => {}, err: (s) => e.push(s) })).toBe(2);
    expect(e.join("\n")).toContain("af_heart");
  });
});

describe("doccheck and the LLM view", () => {
  test("an unknown voice is refused with the list (fence and front matter)", () => {
    const fence = problems(page(ANIM(" narrate voice=bf_nobody")));
    expect(fence.some((p) => p.startsWith("error") && p.includes("bf_nobody") && p.includes("af_heart") && p.includes("bm_lewis"))).toBe(true);
    const fm = problems(page(ANIM(" narrate"), "voice: zz"));
    expect(fm.some((p) => p.startsWith("error") && p.includes("is not a voice"))).toBe(true);
  });
  test("a page that is not English is refused (fence and front matter)", () => {
    const fm = "translation:\n  lang: fr";
    expect(problems(page(ANIM(" narrate"), fm)).some((p) => p.startsWith("error") && p.includes("English"))).toBe(true);
    expect(problems(page(ANIM(""), `narrate: true\n${fm}`)).some((p) => p.startsWith("error") && p.includes("English"))).toBe(true);
    expect(problems(page(ANIM(" narrate"), "translation:\n  lang: en")).filter((p) => p.startsWith("error"))).toEqual([]);
  });
  test("a part with no steps, a static part and a part that does not read warn; a good one is clean", () => {
    expect(problems(page("```animation narrate\nbox a \"A\"\n```\n")).some((p) => p.startsWith("warn") && p.includes("no steps"))).toBe(true);
    expect(problems(page(ANIM(" narrate static"))).some((p) => p.startsWith("warn") && p.includes("static"))).toBe(true);
    expect(problems(page("```terminal narrate\n$ ls\n```\n")).some((p) => p.startsWith("warn") && p.includes("read their steps aloud"))).toBe(true);
    expect(problems(page(ANIM(" narrate") + SEQ(" narrate voice=bf_emma"))).filter((p) => /narrat|voice/.test(p))).toEqual([]);
    expect(problems(page(ANIM(""), "narrate: maybe")).some((p) => p.startsWith("error") && p.includes("narrate:"))).toBe(true);
  });
  test("the LLM view drops narrate and voice", () => {
    const v = llmView(parse(page(ANIM(" narrate voice=bf_emma") + SEQ(" narrate")), { path: "p.dh.md" }));
    expect(v).not.toMatch(/narrate/); expect(v).not.toMatch(/voice=/); expect(v).toContain("The client sends a request.");
  });
  test("all 28 voices are English ones kokoro-js has", () => {
    expect(NARRATE_VOICES.length).toBe(28);
    expect(NARRATE_VOICES.filter((v) => /^a[fm]_/.test(v)).length).toBe(20);
    expect(NARRATE_VOICES.filter((v) => /^b[fm]_/.test(v)).length).toBe(8);
  });
});

describe("the page: no manifest, no button", () => {
  const html = (md: string, narration?: Record<string, any>) => renderToString(<DhDocument doc={parse(md, { path: "p.dh.md" })} narration={narration} />);
  test("without a manifest, or with an empty one, a narrated part has no speaker button", () => {
    expect(html(page(ANIM(" narrate")))).not.toContain("btn-voice");
    expect(html(page(ANIM(" narrate")), {})).not.toContain("btn-voice");
  });
  test("with the manifest, the button is there, labelled, and muted", () => {
    for (const body of [ANIM(" narrate"), SEQ(" narrate"), STATE(" narrate")]) {
      const md = page(body), doc = parse(md, { path: "p.dh.md" }), got = collectNarration(doc), part = got[0].part;
      const manifest = { [part]: got.map((g) => ({ src: `/n/${g.step}.ogg`, alt: `/n/${g.step}.mp3`, ms: 2000 })) };
      const h = renderToString(<DhDocument doc={doc} narration={manifest} />);
      expect(h).toContain("btn-voice"); expect(h).toMatch(/btn-voice"[^]*?<span>Voice<\/span>/); expect(h).toMatch(/btn-voice"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*btn-voice/);
      expect(h).not.toContain("/n/0.ogg"); // no audio address is drawn: nothing is fetched before the button is pressed
      const stat = renderToString(<DhDocument doc={doc} narration={manifest} static="" />);
      expect(stat).not.toContain("btn-voice");
    }
  });
});

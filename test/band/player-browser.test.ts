// The player of a stepped part in a real browser (format version 14, SPEC 4): frame 0 is the setup, Play reads a start
// that has words of its author and moves at once from every other frame, the words of a frame are the words of the movement to it, they stand centred and bold right above the control row, nothing on the page
// jumps, the hint leaves for good, and with the voice on Play waits for the line. Four players: a graph (engine), a 3D scene, a state
// diagram (the scene player) and a sequence (the kit player), at 360, 390, 768 and 1280 px.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { parse } from "../../src/index";
import { collectNarration } from "../../src/core/narration";
import { readMs } from "../../src/core/start";
import { playerPages, type PlayerPages } from "../helpers/player-page";

setDefaultTimeout(120000);
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
const F = "---\nformat: 12\n---\n# Page\n\n", AFTER = "\nThe text after the part.\n";
const DOCS: Record<string, string> = {
  graph: F + "```animation\ntitle: One booking\nrole p c1: people\nrole s c2: services\nrole d c3: data\n## People\np ana [box]: Ana\n## Services\ns web [box]: Website\ns zinc [box]: Zinc\n## Data\nd db [cylinder]: Database\nana -> web\nweb -> zinc\nzinc -> db\n@start Ana has the website open. Nothing is booked yet.\n@step Ana orders on the website. Zinc saves the booking and reserves the price.\nana -> web: order\nthen\nweb -> zinc: book\n@step Zinc writes the row.\nzinc -> db: row\n@step Done: The database has the booking.\ntone db good\n```\n" + AFTER,
  scene3d: "# Page\n\n```animation 3d layout=graph title=\"Two machines\"\nlayer app \"Application\"\nlayer net \"Network\"\nbox a \"Browser\" layer=app\nbox b \"Server\" layer=app\nbox na \"IP\" layer=net\nbox nb \"IP\" layer=net\na -> na\nna -> nb\nnb -> b\n@start Two machines, and nothing on the wire.\n@step The browser hands its message down.\nsend \"GET\" a -> na\n@step It crosses the network.\nsend \"packet\" na -> nb\n@step The server reads it.\nsend \"GET\" nb -> b\n```\n" + AFTER,
  state: F + "```state title=\"An order\"\n[start] -> cart\ncart -> paying \"check out\"\npaying -> paid \"card ok\"\npaying -> cart \"card refused\"\n@start The shopper has an empty cart.\n@step The shopper checks out, and the shop asks the bank whether the card is good for the whole price.\nfire check out\n@step The bank says no.\nfire card refused\n@step The shopper tries again.\nfire check out\n```\n" + AFTER,
  sequence: F + "```sequence title=\"One init call\"\nactor dev \"developer\"\nparticipant cli \"CLI\"\n@start Nothing has been sent yet.\n@step The developer asks for a project, and gives the name of the template and every answer it needs.\ndev -> cli: scaffold create\n@step The CLI reads the template.\ncli -> cli: read\n@step The project is on disk.\ncli --> dev: project written\n```\n" + AFTER,
};
// one movement, with no words for the start (graph, state, sequence), and a picture of one step with nothing before it
const MORE: Record<string, string> = {
  "one-graph": F + "```animation narrate\nrole p c1: people\np ana [box]: Ana\np web [box]: Website\nana -> web\n@step Ana asks.\nlight web\n```\n" + AFTER,
  single: F + "```animation\nrole p c1: people\np ana [box]: Ana\n@step Ana is here.\n```\n" + AFTER,
};
const NAMES = Object.keys(DOCS), WORDS: Record<string, string[]> = Object.fromEntries(NAMES.map((n) => [n, [...DOCS[n].matchAll(/^@(?:start|step) (.*)$/gm)].map((m) => m[1].replace(/^(Done):/, "$1."))]));
const PICTURE = ".stg-box-wrap, .scn-stage, .dh-box";

/** a silent WAV of ms milliseconds: a real sound file with a real end, made without any tool */
function wav(ms: number): Uint8Array {
  const n = Math.round(8 * ms), b = new DataView(new ArrayBuffer(44 + n)), str = (at: number, s: string) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  str(0, "RIFF"); b.setUint32(4, 36 + n, true); str(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); str(36, "data"); b.setUint32(40, n, true);
  const out = new Uint8Array(b.buffer); out.fill(128, 44); return out;
}
const LINE = 2600;
let P: PlayerPages | null = null;
beforeAll(async () => {
  if (!enabled) return;
  const narration: Record<string, any> = {}, docs: Record<string, string> = { ...DOCS, ...MORE };
  const audioOf = (name: string) => { const slots: any[] = []; const got = collectNarration(parse(docs[name], { path: `${name}.dh.md` })); for (const g of got) slots[g.step] = { src: `/audio/line.wav?s=${g.step}`, ms: LINE }; narration[name] = { [got[0].part]: Array.from(slots, (x) => x ?? null) }; };
  for (const n of NAMES) {
    docs[`${n}-voice`] = DOCS[n].replace(/^```(animation|state|sequence)/m, "```$1 narrate");
    audioOf(`${n}-voice`); docs[`${n}-bare`] = DOCS[n].replace(/^@start .*\n/m, ""); // no words for the start
  }
  for (const n of Object.keys(MORE)) if (n !== "single") audioOf(n);
  P = await playerPages(docs, { narration, files: { "/audio/line.wav": { body: wav(LINE) as any, type: "audio/wav" } }, before: `window.__log = []; (() => { const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__el = this; window.__log.push(new URL(this.src).search.slice(3)); return p.call(this); }; })();` });
}, 120000);
afterAll(() => P?.close());
const ev = <T>(s: string) => P!.page.eval<T>(s);

/** the frame shown: its number on the row, the words seen, where everything stands */
// (on a phone the words and the row stay at the foot of the screen while a tall picture scrolls: the page is at its end here, so they stand in their own place)
const LOOK = `(() => { scrollTo(0, 1e6); const q = (s) => document.querySelector(s), box = q(".dh-words"), row = q(".ctl.is-player"), pic = q(${JSON.stringify(PICTURE)});
  const seen = [...box.querySelectorAll(".stg-cap, .scn-cap, .dh-step-title > span")].filter((e) => getComputedStyle(e).visibility !== "hidden" && +getComputedStyle(e).opacity > .5), w = seen[0];
  const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y + scrollY, w: b.width, h: b.height, b: b.bottom + scrollY }; }, cs = getComputedStyle(w);
  const range = document.createRange(); range.selectNodeContents(w); const lines = [...range.getClientRects()];
  const left = Math.min(...lines.map((l) => l.left)), right = Math.max(...lines.map((l) => l.right));
  return { count: q(".ctl-count .ctl-play-words > span").textContent, seen: seen.map((e) => e.textContent.trim()), box: r(box), row: r(row), pic: r(pic), text: { left, right, top: Math.min(...lines.map((l) => l.top)) + scrollY, bottom: Math.max(...lines.map((l) => l.bottom)) + scrollY },
    align: cs.textAlign, weight: +cs.fontWeight, size: parseFloat(cs.fontSize), rows: Math.round(w.getBoundingClientRect().height / parseFloat(cs.lineHeight)), chars: w.textContent.trim().length,
    page: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth > innerWidth + 1, play: q(".btn-play").textContent, buttons: [...row.querySelectorAll("button")].map((e) => Math.round(e.getBoundingClientRect().x)) }; })()`;
interface Look { count: string; seen: string[]; box: any; row: any; pic: any; text: any; align: string; weight: number; size: number; rows: number; chars: number; page: number; wide: boolean; play: string; buttons: number[] }
const look = () => ev<Look>(LOOK);
const next = async () => { await ev(`document.querySelector(".ctl.is-player .btn-go").click()`); await P!.page.sleep(450); };
/** to frame k, with the row's slider */
const jump = async (k: number) => { await ev(`(() => { const r = document.querySelector(".ctl-range"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(r, "${k}"); r.dispatchEvent(new Event("input", { bubbles: true })); })()`); await P!.page.sleep(700); };

describe.skipIf(!enabled)("the player of a stepped part, in a real browser", () => {
  for (const w of [360, 390, 768, 1280]) for (const name of NAMES) test(`${name}, ${w} px: the words are centred, bold, directly above the row, and no frame moves anything`, async () => {
    await P!.open(name, w);
    const frames = [await look()];
    for (let k = 1; k < WORDS[name].length; k++) { await next(); frames.push(await look()); }
    frames.forEach((f, k) => {
      expect(f.count).toBe(k ? `${k} / ${WORDS[name].length - 1}` : "Start");
      expect(f.seen).toEqual([WORDS[name][k]]);
      expect(f.align).toBe("center"); expect(f.weight).toBeGreaterThanOrEqual(600); expect(f.size).toBeGreaterThanOrEqual(16.5);
      expect(Math.abs((f.text.left + f.text.right) / 2 - (f.box.x + f.box.w / 2))).toBeLessThan(3);      // in the middle
      expect(f.box.y).toBeGreaterThanOrEqual(f.pic.b - 1);                                              // under the picture
      expect(f.row.y - f.box.b).toBeGreaterThanOrEqual(-1); expect(f.row.y - f.box.b).toBeLessThan(4);  // the row is next
      expect(f.text.top - f.box.y).toBeGreaterThanOrEqual(14); expect(f.box.b - f.text.bottom).toBeGreaterThanOrEqual(12); // air on both sides
      expect(f.chars / f.rows).toBeLessThanOrEqual(72);                                                 // at most about 65 characters a line
      expect(f.wide).toBe(false);
      for (const at of ["box", "row", "pic"] as const) for (const d of ["y", "h"] as const) expect(Math.abs(f[at][d] - frames[0][at][d])).toBeLessThan(1.5);
      expect(f.buttons).toEqual(frames[0].buttons);
      expect(Math.abs(f.page - frames[0].page)).toBeLessThanOrEqual(1);
    });
    expect(frames.at(-1)!.play).toContain("Replay");
  });

  for (const w of [390, 1280]) for (const name of NAMES) test(`${name}, ${w} px: Play moves within 100 ms from every frame after the start; Replay is at the start within 100 ms`, async () => {
    const n = WORDS[name].length;
    await P!.open(name, w);
    for (let k = 1; k < n; k++) {
      { await ev(`(() => { const p = document.querySelector(".btn-play"); if (p.getAttribute("aria-pressed") === "true") p.click(); })()`); await jump(k); } // stop, then stand on frame k
      const r = await ev<{ words: number; picture: number; count: string }>(`new Promise((done) => { const pic = document.querySelector(${JSON.stringify(PICTURE)}), box = document.querySelector(".dh-words");
        const t0 = performance.now(), at = { words: -1, picture: -1 };
        const see = (what) => new MutationObserver((l) => { if (at[what] < 0 && l.length) at[what] = performance.now() - t0; });
        const a = see("picture"), b = see("words"), o = { subtree: true, childList: true, attributes: true, characterData: true }; a.observe(pic, o); b.observe(box, o);
        document.querySelector(".btn-play").click();
        setTimeout(() => { a.disconnect(); b.disconnect(); done({ ...at, count: document.querySelector(".ctl-count .ctl-play-words > span").textContent }); }, 400); })`);
      expect(r.picture, `frame ${k}`).toBeGreaterThanOrEqual(0); expect(r.picture, `frame ${k}`).toBeLessThan(100);
      expect(r.words, `frame ${k}`).toBeGreaterThanOrEqual(0); expect(r.words, `frame ${k}`).toBeLessThan(100);
      expect(r.count).toBe(k < n - 1 ? `${k + 1} / ${n - 1}` : "Start"); // from the last frame: the start again, whose words are read first
    }
  });

  for (const name of NAMES) test(`${name}: Play runs to the end by itself and then says Replay`, async () => {
    await P!.open(name, 1280);
    await ev(`document.querySelector(".btn-play").click()`);
    const n = WORDS[name].length; let seen: string[] = [];
    for (let i = 0; i < 300; i++) { const c = await ev<string>(`document.querySelector(".ctl-count .ctl-play-words > span").textContent`); if (seen.at(-1) !== c) seen.push(c); if (c === `${n - 1} / ${n - 1}`) break; await P!.page.sleep(100); }
    expect(seen).toEqual(["Start", ...Array.from({ length: n - 1 }, (_, k) => `${k + 1} / ${n - 1}`)]);
    await P!.page.sleep(2600);
    expect((await look()).play).toContain("Replay");
  });

  const COUNT = `document.querySelector(".ctl-count .ctl-play-words > span").textContent`, PLAY = `document.querySelector(".btn-play")`;
  for (const name of NAMES) test(`${name}: Play at a start with words reads them first, however long they were on the screen; Replay reads them too`, async () => {
    const read = readMs(WORDS[name][0]);
    await P!.open(name, 1280); await P!.page.sleep(read + 300);
    // how long the start is shown after the press, measured in the page
    const stays = (sel: string) => ev<number>(`new Promise((done) => { const t0 = performance.now(); document.querySelector("${sel}").click(); const go = () => { if (${COUNT}.startsWith("1 / ") || performance.now() - t0 > 20000) done(performance.now() - t0); else setTimeout(go, 15); }; setTimeout(go, 60); })`);
    const a = await stays(".btn-play"); expect(a).toBeGreaterThan(read - 60); expect(a).toBeLessThan(read + 900);
    await ev(`${PLAY}.click()`); await jump(WORDS[name].length - 1); await P!.page.sleep(300);
    expect((await look()).play).toContain("Replay");
    const b = await stays(".btn-play"); expect(b).toBeGreaterThan(read - 60); expect(b).toBeLessThan(read + 900);
  });
  for (const name of NAMES) test(`${name}: a start nobody wrote words for shows none, and Play and Replay move at once`, async () => {
    const n = WORDS[name].length - 1, at100 = () => ev<string>(`new Promise((done) => { ${PLAY}.click(); setTimeout(() => done(${COUNT}), 100); })`);
    await P!.open(`${name}-bare`, 1280);
    expect(await ev<string>(COUNT)).toBe("Start"); expect((await ev<string>(`document.querySelector(".dh-words").innerText`)).trim()).toBe("");
    expect(await at100()).toBe(`1 / ${n}`);
    await ev(`${PLAY}.click()`); await jump(n); await P!.page.sleep(300);
    expect(await at100()).toBe(`1 / ${n}`);
  });
  test("a picture with one step and nothing before it has its words and no player", async () => {
    await P!.page.goto(`${await ev<string>("location.origin")}/single`); await P!.page.sleep(900);
    expect(await ev<string>(`document.querySelector(".dh-words .stg-cap").textContent`)).toBe("Ana is here.");
    expect(await ev<number>(`document.querySelectorAll(".btn-play, .scn-steps").length`)).toBe(0);
  });

  for (const name of ["graph", "scene3d", "state"]) for (const w of [390, 1280]) test(`${name}, ${w} px: the hint is small, under the row, leaves at the first Play and stays away, and nothing jumps`, async () => {
    await P!.open(name, w);
    const H = `(() => { const h = [...document.querySelectorAll(".dh-hint, .scn-hint")][0]; if (!h) return null; const b = h.getBoundingClientRect(), row = document.querySelector(".ctl.is-player").getBoundingClientRect(); return { seen: getComputedStyle(h).visibility !== "hidden", size: parseFloat(getComputedStyle(h).fontSize), under: b.top >= row.bottom - 1, page: document.documentElement.scrollHeight }; })()`;
    const a = await ev<any>(H);
    if (!a) { expect(name).not.toBe("scene3d"); return; } // a picture that cannot be moved needs no hint
    expect(a.seen).toBe(true); expect(a.size).toBeLessThanOrEqual(11.5); expect(a.under).toBe(true);
    await ev(`document.querySelector(".btn-play").click()`); await P!.page.sleep(700);
    const b = await ev<any>(H); expect(b.seen).toBe(false); expect(b.page).toBe(a.page);
    await jump(0);
    expect((await look()).count).toBe("Start");
    const c = await ev<any>(H); expect(c.seen).toBe(false); expect(c.page).toBe(a.page);
  });

  for (const name of NAMES) test(`${name}: with the voice, Play and Voice at the start read the start first, and Play stays until each line is over, the last one too`, async () => {
    const count = `document.querySelector(".ctl-count .ctl-play-words > span").textContent`, voice = `document.querySelector(".btn-voice")`;
    await P!.open(`${name}-voice`, 1280);
    await ev(`(localStorage.clear(), sessionStorage.clear())`); await P!.open(`${name}-voice`, 1280);
    expect(await ev<string>(`${voice}.textContent.trim()`)).toBe("Voice"); expect(await ev<string>(`${voice}.getAttribute("aria-pressed")`)).toBe("false");
    expect(await ev<string[]>("window.__log")).toEqual([]);
    const press = async (sel: string) => { const r = await ev<{ x: number; y: number }>(`(() => { const e = document.querySelector("${sel}"); e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`); await P!.page.mouse("mousePressed", r.x, r.y, "left", 1); await P!.page.mouse("mouseReleased", r.x, r.y, "left", 0); };
    // Voice at the start: the start's line, then the first movement and its line
    await press(".btn-voice"); await P!.page.sleep(LINE - 900);
    expect(await ev<string>(count)).toBe("Start"); expect(await ev<string[]>("window.__log")).toEqual(["0"]);
    await P!.page.sleep(2300);
    expect(await ev<string>(count)).toBe(`1 / ${WORDS[name].length - 1}`); expect(await ev<string[]>("window.__log")).toEqual(["0", "1"]);
    // Play with the voice on already: the start's line first, then the movement and its line, and the next one only when the line is over
    await P!.open(`${name}-voice`, 1280);
    expect(await ev<string>(`${voice}.getAttribute("aria-pressed")`)).toBe("true"); // the choice is kept
    await press(".btn-play"); await P!.page.sleep(LINE - 900);
    expect(await ev<string>(count)).toBe("Start"); expect(await ev<string[]>("window.__log")).toEqual(["0"]);
    await P!.page.sleep(2300);
    expect(await ev<string>(count)).toBe(`1 / ${WORDS[name].length - 1}`); expect(await ev<string[]>("window.__log")).toEqual(["0", "1"]);
    // the last frame: its line is heard to its end before the button says Replay; Replay reads the start again
    const last = WORDS[name].length - 1;
    await ev(`${PLAY}.click()`); await jump(last - 1); await press(".btn-play"); await P!.page.sleep(LINE - 700);
    expect(await ev<string>(count)).toBe(`${last} / ${last}`); expect((await look()).play).toContain("Pause");
    await P!.page.sleep(2200); expect((await look()).play).toContain("Replay");
    await ev("window.__log.length = 0"); await press(".btn-play"); await P!.page.sleep(300);
    expect(await ev<string>(count)).toBe("Start"); expect(await ev<string[]>("window.__log")).toEqual(["0"]);
    // Pause ends the sound at once, also right after a step change
    await ev(`document.querySelector(".ctl.is-player .btn-go").click()`); await ev(`${PLAY}.click()`); await P!.page.sleep(60); await ev(`${PLAY}.click()`); await P!.page.sleep(300);
    expect(await ev<boolean>("window.__el.paused")).toBe(true);
    await ev(`localStorage.clear()`);
  });
  test("one movement, no words for the start: Replay reads its line again", async () => {
    await P!.open("one-graph", 1280); await ev(`document.querySelector(".btn-voice").click()`); await P!.page.sleep(LINE + 1500);
    expect((await look()).play).toContain("Replay"); expect(await ev<string[]>("window.__log")).toEqual(["1"]);
    await ev(`${PLAY}.click()`); await P!.page.sleep(300);
    expect(await ev<string>(COUNT)).toBe("1 / 1"); expect(await ev<string[]>("window.__log")).toEqual(["1", "1"]);
    await ev("localStorage.clear()");
  });
});

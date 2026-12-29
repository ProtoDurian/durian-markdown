// The writer's camera and a lit line in a real browser, in the page's own face (Poppins): the glide is one smooth move, the part in view
// is whole, the mark holds its bold words, reduced motion steps without the glide, and print shows the whole picture at full strength.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { which } from "bun";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { playerPages, type PlayerPages } from "../helpers/player-page";

setDefaultTimeout(60000);
const enabled = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0", root = resolve(import.meta.dir, "../..");
const F = "---\nformat: 12\n---\n# Page\n\n";
const DOCS = {
  booking: F + "```animation\ntitle: Booking a room\nrole p c2: people\nrole s c1: services\nrole d c4: data\n## People\np ana [person]: Ana\np desk: Front desk\n## Services\ns web: Website | takes the booking\ns pay: Payment | charges the card\ns mail: Mail | sends the letter\n## Data\nd rooms [cylinder]: Rooms | 40 rooms | 12 free\nd bills [cylinder]: Bills\nana -> web\nweb -> rooms\nweb -> pay\npay -> bills\nweb -> mail\nmail -> desk\n@step Ask: Ana asks the website for a room.\ncamera ana web close\nana -> web: a room, 2 nights\n@step Look: The website looks for a free room.\ncamera web rooms close\nweb -> rooms: any free?\n@step Done: All of it again.\ncamera all\nlight desk\n```\n",
  lines: F + "```animation\ntitle: Two editions\nrole t c4: plates\nrole b c1: books\n## 1st edition\nb p1: printed book | 40 pages | red cover | port: 8080\n## 2nd edition\nb p2: printed book | 48 pages | red cover | a line that is as long as its box lets it be, nearly\n@step Pages: The second book is longer.\nlight p1.1,p2.1\n@step More: One line has a word of its own, one is long.\nlight p1.port,p2.3\n@step Names: And the names.\nlight p1.0,p2.0\n```\n",
};
const FACES = [300, 400, 500, 600].map((w) => `document.fonts.add(Object.assign(new FontFace("Poppins", "url(/f/${w}.woff2)", { weight: "${w}" })));`).join("");
const BEFORE = `document.documentElement.classList.add("fonts-ready"); ${FACES} document.fonts.forEach((f) => f.load());`;
const REDUCED = "{ const mm = matchMedia.bind(window); window.matchMedia = (q) => q.includes('reduced-motion') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q); }";
const files = Object.fromEntries([300, 400, 500, 600].map((w) => [`/f/${w}.woff2`, { body: readFileSync(join(root, `example/fonts/poppins-${w}-latin.woff2`)) as any, type: "font/woff2" }]));
let P: PlayerPages | null = null, R: PlayerPages | null = null;
beforeAll(async () => { if (!enabled) return; P = await playerPages(DOCS, { files, before: BEFORE }); R = await playerPages({ booking: DOCS.booking }, { files, before: REDUCED + BEFORE }); }, 60000);
afterAll(async () => { await P?.close(); await R?.close(); });
const NEXT = `document.querySelector(".ctl.is-player .btn-go").click()`, VIEW = `document.querySelector("svg.eng-svg").getAttribute("viewBox").split(" ").map(Number)`;
/** the words in view: each text of the stage with how strongly it is drawn and how much of it the stage shows */
const WORDS = `(() => { const s = document.querySelector("svg.eng-svg").getBoundingClientRect(); return [...document.querySelectorAll("svg.eng-svg text")].map((t) => { let o = 1; for (let e = t; e && e.tagName !== "svg"; e = e.parentElement) o *= +getComputedStyle(e).opacity; const b = t.getBoundingClientRect(); return { s: t.textContent, o, seen: b.right > s.left + 1 && b.left < s.right - 1 && b.bottom > s.top + 1 && b.top < s.bottom - 1, whole: b.left >= s.left - 1 && b.right <= s.right + 1 && b.top >= s.top - 1 && b.bottom <= s.bottom + 1, px: parseFloat(getComputedStyle(t).fontSize) * s.width / document.querySelector("svg.eng-svg").viewBox.baseVal.width }; }); })()`;
type Word = { s: string; o: number; seen: boolean; whole: boolean; px: number };

describe.skipIf(!enabled)("the writer's camera, in a real browser", () => {
  for (const w of [360, 1280]) test(`${w} px: one smooth glide to the part, words whole and 11 px or more, and back to the whole`, async () => {
    await P!.open("booking", w); const ev = <T>(s: string) => P!.page.eval<T>(s), start = await ev<number[]>(VIEW);
    for (let k = 1; k <= 3; k++) {
      const path = await ev<number[][]>(`new Promise((done) => { const out = [${VIEW}]; ${NEXT}; const t0 = performance.now(); const f = () => { out.push(${VIEW}); performance.now() - t0 < 2600 ? requestAnimationFrame(f) : done(out); }; requestAnimationFrame(f); })`);
      const a = path[0], b = path.at(-1)!;
      for (const i of [0, 1, 2]) { // each side of the view goes one way, with no jump
        const d = path.slice(1).map((p, j) => p[i] - path[j][i]), dir = Math.sign(b[i] - a[i]);
        expect(d.every((x) => x * dir >= -0.02)).toBe(true); expect(Math.max(0, ...d.map(Math.abs))).toBeLessThan(Math.max(1, Math.abs(b[i] - a[i]) * 0.5));
      }
      if (k < 3) expect(b[2]).toBeLessThan(start[2] * 0.85); else expect(b).toEqual(start);
      const words = (await ev<Word[]>(WORDS)).filter((x) => x.seen && x.o > 0.05);
      expect(words.filter((x) => !x.whole).map((x) => x.s)).toEqual([]); expect(Math.min(...words.map((x) => x.px))).toBeGreaterThanOrEqual(10.9);
      const need = k === 1 ? ["Ana", "Website", "a room, 2 nights"] : k === 2 ? ["Website", "Rooms", "any free?"] : ["Ana", "Front desk", "Bills"];
      for (const s of need) expect(words.find((x) => x.s === s)?.o ?? 0).toBeGreaterThan(0.95);
      if (k === 2 && w === 1280) expect(words.find((x) => x.s === "Payment")?.o).toBeCloseTo(0.4, 1);
    }
  });
  for (const w of [360, 1280]) test(`${w} px: a lit line's mark holds its words, and both stay inside the box`, async () => {
    await P!.open("lines", w); await P!.page.sleep(300);
    for (let k = 1; k <= 3; k++) {
      await P!.page.eval(NEXT); await P!.page.sleep(1900);
      const got = await P!.page.eval<{ text: string; l: number; r: number; t: number; b: number; il: number; ir: number }[]>(`(() => { const box = (e) => e.getBoundingClientRect(); return [...document.querySelectorAll(".eng-line-lit")].map((m) => { const id = m.dataset.key.split(":")[1], q = box(m), c = box(document.querySelector('[data-key="t:' + id + '"]'));
        const rows = [...document.querySelectorAll('.eng-lit-words')].filter((t) => t.dataset.key.startsWith("t:" + id + ":")).flatMap((t) => [...t.querySelectorAll("tspan tspan")]).filter((s) => getComputedStyle(s).fill !== getComputedStyle(s.parentElement.parentElement).fill || s.closest('[data-key$=":title"]')).map(box);
        const L = Math.min(...rows.map((r) => r.left)), R = Math.max(...rows.map((r) => r.right)), T = Math.min(...rows.map((r) => r.top)), B = Math.max(...rows.map((r) => r.bottom)); return { text: id + " " + rows.length, l: L - q.left, r: q.right - R, t: (T + B) / 2 - (q.top + q.bottom) / 2, b: R - L, il: q.left - c.left, ir: c.right - q.right }; }); })()`);
      expect(got.length).toBe(2);
      for (const g of got) { expect(g.l).toBeGreaterThan(2); expect(g.r).toBeGreaterThan(2); expect(g.r).toBeLessThan(10 + g.b * 0.1); expect(Math.abs(g.t)).toBeLessThan(3); expect(g.il).toBeGreaterThan(0); expect(g.ir).toBeGreaterThan(0); }
    }
  });
  test("reduced motion: the player stays, and a step stands at its part at once", async () => {
    await R!.open("booking", 1280); const start = await R!.page.eval<number[]>(VIEW);
    const two = await R!.page.eval<number[][]>(`new Promise((done) => { ${NEXT}; setTimeout(() => { const a = ${VIEW}; setTimeout(() => done([a, ${VIEW}]), 300); }, 60); })`);
    expect(two[0][2]).toBeLessThan(start[2] * 0.85); expect(two[1]).toEqual(two[0]);
    expect((await R!.page.eval<Word[]>(WORDS)).find((x) => x.s === "Payment")?.o).toBeCloseTo(0.4, 1);
  });
  test("print: the whole picture, nothing pale", async () => {
    await P!.open("booking", 1280); const start = await P!.page.eval<number[]>(VIEW);
    await P!.page.eval(NEXT); await P!.page.sleep(2400); expect((await P!.page.eval<number[]>(VIEW))[2]).toBeLessThan(start[2] * 0.85);
    await P!.page.eval(`dispatchEvent(new Event("beforeprint"))`); await P!.page.sleep(100);
    expect(await P!.page.eval<number[]>(VIEW)).toEqual(start); expect((await P!.page.eval<Word[]>(WORDS)).every((x) => x.o > 0.95 && x.whole)).toBe(true);
    await P!.page.eval(`dispatchEvent(new Event("afterprint"))`);
  });
});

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
const SAMPLE = readFileSync(join(import.meta.dir, "../fixtures/flat-camera/one-picture-many-looks.dh.md"), "utf8").split("The same words in a small")[0];
const FACES = [300, 400, 500, 600].map((w) => `document.fonts.add(Object.assign(new FontFace("Poppins", "url(/f/${w}.woff2)", { weight: "${w}" })));`).join("");
const BEFORE = `document.documentElement.classList.add("fonts-ready"); ${FACES} document.fonts.forEach((f) => f.load());`;
const REDUCED = "{ const mm = matchMedia.bind(window); window.matchMedia = (q) => q.includes('reduced-motion') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q); }";
const files = Object.fromEntries([300, 400, 500, 600].map((w) => [`/f/${w}.woff2`, { body: readFileSync(join(root, `example/fonts/poppins-${w}-latin.woff2`)) as any, type: "font/woff2" }]));
let P: PlayerPages | null = null, R: PlayerPages | null = null;
beforeAll(async () => { if (!enabled) return; P = await playerPages({ ...DOCS, sample: SAMPLE }, { files, before: BEFORE }); R = await playerPages({ booking: DOCS.booking }, { files, before: REDUCED + BEFORE }); }, 60000);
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
  /** presses Next, presses it again after `cut` ms (0: not), and reads every frame: the view, each word (how strong, how whole) and each box */
  const film = (cut: number) => `new Promise((done) => { const out = [], read = () => { const s = document.querySelector("svg.eng-svg").getBoundingClientRect();
    const strong = (t) => { let o = 1; for (let e = t; e && e.tagName !== "svg"; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
    const words = [...document.querySelectorAll("svg.eng-svg text")].map((t) => { const r = t.getBoundingClientRect(), x = Math.min(r.right, s.right) - Math.max(r.left, s.left), y = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top); return { s: t.textContent, o: strong(t), cut: x > 1 && y > 3 && (x < r.width - 1.5 || y < r.height - 5) }; });
    const boxes = Object.fromEntries([...document.querySelectorAll("svg.eng-svg [data-id]")].map((t) => [t.dataset.key ?? t.dataset.id, strong(t)]));
    out.push({ t: performance.now(), view: ${VIEW}, words, boxes }); };
    read(); ${NEXT}; const t0 = performance.now(); let again = ${cut}; const f = () => { read(); const n = performance.now() - t0; if (again && n >= again) { again = 0; out.at(-1).press = true; ${NEXT}; } n < ${cut + 2400} ? requestAnimationFrame(f) : done(out); }; requestAnimationFrame(f); })`;
  type Shot = { t: number; view: number[]; words: { s: string; o: number; cut: boolean }[]; boxes: Record<string, number>; press?: boolean };
  for (const w of [360, 1280]) for (const cut of [0, 140, 420]) test(`the sample page, ${w} px${cut ? `, Next pressed again after ${cut} ms` : ""}: nothing jumps, and no word is seen cut`, async () => {
    await P!.open("sample", w); const jumps: string[] = [], cuts = new Map<string, number>();
    for (let round = 0; round < (cut ? 2 : 5); round++) {
      const shots = await P!.page.eval<Shot[]>(film(cut)); if (cut) expect(shots.some((x) => x.press)).toBe(true);
      shots.slice(1).forEach((b, i) => {
        const a = shots[i], ms = Math.max(17, b.t - a.t);
        for (const [id, o] of Object.entries(b.boxes)) if (id in a.boxes && Math.abs(o - a.boxes[id]) > 0.08 + ms / 250) jumps.push(`${id} ${a.boxes[id].toFixed(2)} to ${o.toFixed(2)} in ${Math.round(ms)} ms`);
        for (const x of b.words) if (x.cut && x.o > 0.12) cuts.set(x.s, Math.max(cuts.get(x.s) ?? 0, x.o));
      });
    }
    expect(jumps).toEqual([]); expect([...cuts]).toEqual([]);
  });
  test("a phone: the empty caption of a start without words hides nothing of the picture under it; with words it does, and no height changes", async () => {
    await P!.open("booking", 360, 400);
    const look = () => P!.page.eval<{ sticks: boolean; under: string; quiet: boolean; tall: number; ctl: string }>(`(async () => { const stage = document.querySelector(".stg.eng"), svg = document.querySelector("svg.eng-svg"), foot = document.querySelector(".stg-foot"), words = foot.querySelector(".dh-words"), ctl = foot.querySelector(".ctl");
      scrollTo(0, 0); scrollBy(0, svg.getBoundingClientRect().bottom - innerHeight - 40); await new Promise((r) => setTimeout(r, 150));
      const f = foot.getBoundingClientRect(), w = words.getBoundingClientRect(), s = svg.getBoundingClientRect(), y = Math.min(s.bottom - 4, w.top + 12), at = document.elementFromPoint(s.left + s.width / 2, y), c = ctl.getBoundingClientRect(), b = document.elementFromPoint(c.left + 30, c.top + c.height / 2);
      return { sticks: Math.abs(f.bottom - innerHeight) < 2 && w.top < s.bottom - 8, under: at && svg.parentElement.contains(at) ? "picture" : at?.closest(".dh-words") ? "caption" : String(at?.className), quiet: foot.hasAttribute("data-quiet"), tall: stage.getBoundingClientRect().height, ctl: b && ctl.contains(b) ? "buttons" : "other" }; })()`);
    const start = await look(); expect(start).toMatchObject({ sticks: true, under: "picture", quiet: true, ctl: "buttons" });
    await P!.page.eval(NEXT); await P!.page.sleep(3000);
    const step = await look(); expect(step).toMatchObject({ sticks: true, under: "caption", quiet: false, ctl: "buttons" }); expect(step.tall).toBe(start.tall);
  });
  test("a phone 640 to 844 px high: the start fits over the controls after one scroll, and after Next the named boxes stand above the controls that stick to the foot of the screen", async () => {
    for (const h of [640, 740, 844]) {
      await P!.open("sample", 360, h);
      // the start: a page never scrolls by itself, so the controls lie over the foot of a picture that begins low on the page; one scroll by
      // the reader shows it whole, title to last box, over the controls
      const start = await P!.page.eval<{ y: number; over: string[]; top: number }>(`(async () => { const y = scrollY, svg = document.querySelector("svg.eng-svg"); scrollBy(0, svg.getBoundingClientRect().top - 8); await new Promise((r) => setTimeout(r, 200));
        const foot = document.querySelector(".stg-foot").getBoundingClientRect().top, out = { y, top: svg.getBoundingClientRect().top, over: [...document.querySelectorAll("svg.eng-svg [data-id]")].filter((e) => e.getBoundingClientRect().bottom > foot + 1).map((e) => e.dataset.id) }; scrollTo(0, y); return out; })()`);
      expect([h, start.y, ...start.over]).toEqual([h, 0]); expect(start.top).toBeGreaterThanOrEqual(0); await P!.page.sleep(1200);
      for (const ids of [["ana", "web"], ["web", "rooms"], ["pay", "bills"], ["rooms"]]) {
        await P!.page.eval(NEXT); await P!.page.sleep(3000);
        const hidden = await P!.page.eval<string[]>(`(() => { const foot = document.querySelector(".stg-foot").getBoundingClientRect().top; return ${JSON.stringify(ids)}.filter((id) => document.querySelector('svg.eng-svg [data-key="t:' + id + '"], svg.eng-svg [data-id="' + id + '"]').getBoundingClientRect().bottom > foot + 1); })()`);
        expect([h, ...hidden]).toEqual([h]);
      }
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

// The writer's camera in a flat picture (SPEC 6.5 `camera`), and a lit line inside a box (`light list.1`), without a browser.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile, compilePlayer } from "../../../src/engine/pipeline";
import { baseCameraOf, cameraOf, Draw, frameOf, textBox, wholeOf } from "../../../src/engine/render/svg";
import { aimOf, FAINT, PALE, strengthOf } from "../../../src/engine/render/aim";
import { rowsOf } from "../../../src/engine/render/line-light";
import type { Compiled, EngineSrc, Plan, Prim, Rect } from "../../../src/engine/types";

const src = (body: string, format12 = true): EngineSrc => ({ body, line0: 1, fence: {}, roles: { p: 2, s: 1, d: 4 }, format12 });
const player = (body: string): Compiled => { const s = src(body), raw = compile(s); expect(raw.problems.filter((p) => !p.warn)).toEqual([]); return compilePlayer(raw, s); };
const THINGS = "p ana [person]: Ana\np desk: Front desk\n", SERVICES = "s web: Website | takes the booking\ns pay: Payment | charges the card\ns mail: Mail | sends the letter\n", DATA = "d rooms [cylinder]: Rooms | 40 rooms\nd bills [cylinder]: Bills\n";
const LINES = "ana -> web\nweb -> rooms\nweb -> pay\npay -> bills\nweb -> mail\nmail -> desk\n";
const STEPS = "@step Ask: Ana asks.\ncamera ana web close\nana -> web: a room, 2 nights\n@step Look: It looks.\ncamera web rooms close\nweb -> rooms: any free?\n@step Pay: It charges.\ncamera pay bills close\npay -> bills: 180\n@step Far: Only pale.\ncamera pay far\nlight pay\n@step All: The whole.\ncamera all\nlight desk";
const PAGES: Record<string, string> = {
  columns: `title: Booking\n## People\n${THINGS}## Services\n${SERVICES}## Data\n${DATA}${LINES}${STEPS}`,
  graph: `title: Booking\n${THINGS}${SERVICES}${DATA}${LINES}${STEPS}`,
  layers: `title: Booking\nlayout: layers\n## People\n${THINGS}## Services\n${SERVICES}## Data\n${DATA}${LINES}${STEPS}`,
};
const holds = (o: Rect, r: Rect) => o.x <= r.x + 0.6 && o.y <= r.y + 0.6 && o.x + o.w >= r.x + r.w - 0.6 && o.y + o.h >= r.y + r.h - 0.6;
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const boxOf = (plan: Plan) => (p: Prim): Rect | null => (p.k === "text" ? textBox(p, plan.phone) : p.k === "chip" ? { x: p.x, y: p.y, w: 40, h: 18 } : null);
const strength = (c: Compiled, plan: Plan, k: number, cam = cameraOf(c, plan, k)) => strengthOf(c, plan, k, cam, wholeOf(plan), frameOf(plan, k), boxOf(plan));

describe("the writer's camera", () => {
  for (const [name, body] of Object.entries(PAGES)) for (const w of [328, 358, 730, 1000]) test(`${name}, ${w} px: the first frame is the whole, a named box is whole, a neighbour is in view, and the end is the whole again`, () => {
    const c = player(body), plan = c.plan(w), named: Record<number, string[]> = { 2: ["ana", "web"], 3: ["web", "rooms"], 4: ["pay", "bills"] };
    expect(c.lead).toBe(1);
    expect(aimOf(c, 1)).toBeNull(); expect(cameraOf(c, plan, 1)).toEqual(baseCameraOf(c, plan, 1));
    for (const [k, ids] of Object.entries(named).map(([k, v]) => [Number(k), v] as const)) {
      const cam = cameraOf(c, plan, k), rects = plan.rects(k), base = baseCameraOf(c, plan, k);
      for (const id of ids) expect(holds(cam, rects[id])).toBe(true);
      expect(cam.w).toBeLessThanOrEqual(base.w + 0.6); // never smaller words than without the camera
      expect(cam.w).toBeGreaterThanOrEqual(plan.width / 2 - 0.6); // never over twice the natural size
      expect(cam.w / cam.h).toBeCloseTo(base.w / base.h, 1);
      expect(Object.entries(rects).some(([id, r]) => !ids.includes(id) && meets(cam, r))).toBe(true);
    }
    const sizes = new Set([2, 3, 4].filter((k) => cameraOf(c, plan, k).w < baseCameraOf(c, plan, k).w - 1).map((k) => Math.round(cameraOf(c, plan, k).w))); expect(sizes.size).toBeLessThanOrEqual(1); // one size: the view only slides
    expect(cameraOf(c, plan, 5)).toEqual(baseCameraOf(c, plan, 5)); // far: no zoom
    expect(cameraOf(c, plan, 6)).toEqual(baseCameraOf(c, plan, 6));
  });
  test("what the step talks about is strong, the rest pale, and no pale word is cut in half", () => {
    for (const body of Object.values(PAGES)) for (const w of [328, 730]) {
      const c = player(body), plan = c.plan(w);
      for (const k of [2, 3, 4]) {
        const cam = cameraOf(c, plan, k), s = strength(c, plan, k, cam)!;
        const ids = aimOf(c, k)!.ids;
        for (const p of frameOf(plan, k)) {
          const id = "id" in p ? p.id : undefined; if (!id || !c.model.things[id]) continue;
          if (ids.includes(id)) { expect(s.of(p)).toBe(1); continue; }
          expect([PALE, FAINT, 0]).toContain(s.of(p));
          const drawn = s.name(p) ?? p, b = boxOf(plan)(drawn);
          if (b && s.of(p) > 0 && meets(cam, b)) expect(holds(cam, b)).toBe(true);
        }
      }
      expect(strength(c, plan, 1)).toBeNull(); expect(strength(c, plan, 6)).toBeNull();
      expect(strength(c, plan, 5)!.of(frameOf(plan, 5).find((p) => p.key === "t:web")!)).toBe(PALE);
    }
  });
  test("the words of a box the view cuts stay where they are: all of them while the box is wholly in view, else shortened at the edge, never a scrap", () => {
    let whole = 0, cut = 0, moved = 0;
    for (const body of Object.values(PAGES)) for (const w of [328, 358, 390, 560, 730, 1000]) {
      const c = player(body), plan = c.plan(w);
      for (let k = 2; k < c.states.length; k++) {
        const st = strength(c, plan, k); if (!st) continue; const cam = cameraOf(c, plan, k), rects = plan.rects(k), box = boxOf(plan);
        for (const p of frameOf(plan, k)) {
          if (p.k !== "text" || !p.id || !/^t:[^:]+:(title|lines)$/.test(p.key) || !rects[p.id]) continue;
          const r = rects[p.id], id = [p.key, w, k], o = st.of(p), as = st.name(p);
          if (holds({ x: cam.x + 2, y: cam.y + 2, w: cam.w - 4, h: cam.h - 4 }, r)) { whole++; expect([...id, o >= PALE, as]).toEqual([...id, true, null]); continue; }
          if (!as || as.k !== "text" || o === 0) continue;
          cut++; const a = box(p)!, b = box(as)!; expect([...id, holds(cam, b)]).toEqual([...id, true]);
          if (a.x >= cam.x + cam.w * 0.045 && a.x + a.w <= cam.x + cam.w * 0.955) expect([...id, Math.abs(a.x - b.x) < 0.6]).toEqual([...id, true]); else moved++; // in view from side to side: not a pixel to the side
          for (const l of as.lines) expect([...id, l, l.replace("…", "").length > 1]).toEqual([...id, l, true]);
        }
      }
    }
    expect(whole).toBeGreaterThan(100); expect(cut).toBeGreaterThan(5); expect(moved).toBeGreaterThan(0);
  }, 60000);
  test("a still drawing (print, no script) is the whole at full strength", () => {
    const c = player(PAGES.columns), plan = c.plan(730), html = renderToStaticMarkup(<Draw c={c} plan={plan} from={3} to={3} t={1} cam={baseCameraOf(c, plan, 3)} still={true} />);
    const live = renderToStaticMarkup(<Draw c={c} plan={plan} from={3} to={3} t={1} cam={cameraOf(c, plan, 3)} still={false} />);
    expect(html).not.toContain(`opacity:${PALE}`); expect(live).toContain(`opacity:${PALE}`);
  });
  test("the glide starts and ends at the two steps' own drawings", () => {
    const c = player(PAGES.columns), plan = c.plan(730), A = cameraOf(c, plan, 2), B = cameraOf(c, plan, 3);
    const o = (html: string) => Number(/data-key="t:rooms"[^>]*?opacity:([\d.]+)/.exec(html)?.[1] ?? 1);
    const at = (t: number) => o(renderToStaticMarkup(<Draw c={c} plan={plan} from={2} to={3} t={t} cam={t < 1 ? A : B} camA={t < 1 ? A : undefined} camB={t < 1 ? B : undefined} still={false} />));
    const run = [0, 0.1, 0.2, 0.3, 0.6, 1].map(at);
    expect(run[0]).toBeLessThanOrEqual(PALE); expect(run.at(-1)).toBe(1);
    for (let i = 1; i < run.length; i++) expect(run[i]).toBeGreaterThanOrEqual(run[i - 1] - 0.001);
  });
  test("an older page keeps its picture: only format 12 reads the word in a flat drawing", () => {
    const s = src('box a "alpha"\nbox b "beta"\nbox c "gamma"\na -> b\nb -> c\n@step First\ncamera a close\nhighlight a\n@step Second\nhighlight c', false), c = compilePlayer(compile(s), s);
    for (let k = 0; k < c.states.length; k++) expect(aimOf(c, k)).toBeNull();
    const flat3d = compile({ ...src(PAGES.columns), fence: { "3d": "" } });
    for (let k = 0; k < flat3d.states.length; k++) expect(aimOf(flat3d, k)).toBeNull();
  });
});

describe("a lit line inside a box", () => {
  const BOX = "p list: The list | 40 books | port: 80 | a longer line that runs on in a second row of this box\nd other: Copy | 42 books\nlist -> other\n";
  const lit = (body: string, k: number, w = 730) => { const c = compile(src(body)); expect(c.problems.filter((p) => !p.warn)).toEqual([]); return { c, frame: c.plan(w).frame(k) }; };
  test("by number, by its word and the name itself; the box keeps its place and its border", () => {
    for (const [word, want] of [["list.1", "40 books"], ["list.port", "port: 80"], ["list.0", "The list"], ["list.3", "a longer line"]] as const) for (const head of ["", "## One\n"]) for (const w of [328, 730]) {
      const { c, frame } = lit(`${head}${BOX}@step A: One.\nlight ${word}\n@step B: Two.\nlight other`, 1, w);
      const marks = frame.filter((p) => /eng-line-lit/.test(p.cls ?? "")); expect(marks.length).toBe(1);
      const bold = frame.flatMap((p) => (p.k === "text" && p.id === "list" ? (p.runs ?? []).flatMap((r) => (r?.some((x) => x.lit) ? [r.map((x) => x.text).join("")] : [])) : [])).join(" ");
      expect(bold).toContain(want); expect(bold.includes("40 books")).toBe(word === "list.1");
      const m = (marks[0] as { rect: Rect }).rect, box = c.plan(w).rects(1).list; expect(holds(box, m)).toBe(true);
      expect(c.plan(w).rects(1).list).toEqual(c.plan(w).rects(2).list);
      expect(frame.find((p) => p.key === "t:list" && p.k === "box" && p.lit)).toBeUndefined();
      expect(c.plan(w).frame(2).some((p) => /eng-line-lit/.test(p.cls ?? ""))).toBe(false);
    }
  });
  test("the line a step has just changed is the one that is lit, and two boxes side by side are lit at one height", () => {
    const { c, frame } = lit(`## One\np a: Card | 2 books | until May\n## Two\nd b: Copy | 2 books | until May\n@step A: One.\ntext a: 1 book | until May\nlight a.1,b.1\n@step B: Two.\nlight a`, 1);
    const marks = frame.filter((p) => /eng-line-lit/.test(p.cls ?? "")) as { rect: Rect }[]; expect(marks.length).toBe(2); expect(marks[0].rect.y).toBeCloseTo(marks[1].rect.y, 1);
    expect(JSON.stringify(frame)).toContain('"text":"1 book"'); expect(c.llm()).toContain("a.1 (1 book)");
  });
  test("a line of a box in an inner scene is lit there, and one that is not there is refused", () => {
    const inner = (light: string) => `p a: Browser\np t: TCP\na -> t\nscene up "TCP"\np snd: Sender | one | two\np rcv: Receiver\nsnd -> rcv\nend\n@step Outside: The outside.\ncamera t close\n@step Inside: The inside.\nenter up from t\n@step Look: The sender.\ncamera snd close\nlight ${light}\n@step Next: The receiver.\ncamera rcv close\n@step Back: And out.\nleave\n`;
    const c = player(inner("snd.1"));
    for (const w of [358, 730]) {
      const at = (k: number) => frameOf(c.plan(w), k).filter((p) => /eng-line-lit/.test(p.cls ?? "")).map((p) => p.key), all = c.states.map((_, k) => at(k));
      expect(all.filter((x) => x.length)).toEqual([["t:snd:lit1"]]);
    }
    expect(compile(src(inner("snd.9"))).problems.map((p) => p.msg).join()).toContain("snd has 2 lines in this step");
  });
  test("a line that is not there is refused with its box and the number of lines", () => {
    const c = compile(src(`${BOX}@step A: One.\nlight list.7\n@step B: Two.\nlight list.nothing`));
    const msgs = c.problems.filter((p) => !p.warn).map((p) => p.msg); expect(msgs.length).toBe(2); expect(msgs[0]).toContain("list has 3 lines"); expect(msgs[0]).toContain("list.1 the first line");
  });
  test("a line is found again in the rows it was wrapped to", () => {
    expect(rowsOf(["40 books", "a longer", "line", "end"], ["40 books", "a longer line", "end"], 1)).toEqual([1, 2]);
    expect(rowsOf(["40 books", "a long…"], ["40 books", "a longer line", "end"], 2)).toEqual([]);
    expect(rowsOf(["same", "same"], ["same", "same"], 1)).toEqual([1]);
  });
});

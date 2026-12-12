// The gantt's arrows and phone names (pass 20, lane route): the last stretch into a bar is straight for 20 px (the head's 10 and
// 10 of line), a bar that starts at the end of what it waits for is entered from above (it was a 7 px stub that turned back), and
// no task name has a line through it. These fail on the 0.11.0 drawing (a marker head on a 7 px last stretch, names at x + 4 with
// the dependency line 10 px beside the bar).
import { describe, expect, test } from "bun:test";
import { parse } from "../../index";
import { textW } from "../kit/text";
import { ARROW } from "../kit/arrow";
import { GANTT, layoutGantt } from "./layout";
import { scheduleGantt, type GanttSpec } from "./part";
import { Budget } from "../../core/budget";
import { BAR_HALF, NAME_BOTTOM, NAME_TOP, cutLine, planGantt, placeName, routeDep } from "./route";
import { xOf } from "./layout";

const G = `section Build
design "Design" 2026-12-01 .. 2026-12-04 done
api "API" after design 8d 60%
ui "Screens" after design 6d
section Ship
beta "Beta" after api ui 3d [warn]
launch "Launch" milestone after beta`;
const SLIP = `section Build
design "Design" 2026-12-01 .. 2026-12-04 done
api "API" after design 8d 40%
ui "Screens" after design 6d
section Test
qa "QA" after api ui 5d
@step The plan on 1 December
@step Design is done, the API is under way
progress api 60%
progress ui 100%
@step The API slips by a week
move api 2026-12-14
launch "Launch" milestone after qa`;
const spec = (body: string, info = 'title="G" today=2026-12-09'): GanttSpec => {
  const doc = parse(`# Page\n\n\`\`\`gantt ${info}\n${body}\n\`\`\`\n`, { path: "p.dh.md" });
  const b = doc.blocks.find((x) => x.type === "gantt");
  if (!b || b.type !== "gantt") throw new Error("not a gantt");
  return b.data;
};
const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });

describe("gantt arrows: routeDep", () => {
  const bar = (x: number, cy: number, wd = 80) => ({ x, cy, milestone: false, wd });
  test("a bar that starts clear of its parent is entered from the side: the last 20 px are straight", () => {
    const r = routeDep(bar(10, 35, 60), bar(170, 87));
    expect(r.kind).toBe("side");
    expect(r.run).toBeGreaterThanOrEqual(ARROW.straight);
    expect(r.tip).toEqual({ x: 170, y: 87 });
  });
  test("a bar that starts where its parent ends is entered from above, straight for 20 px (not a 7 px stub that turns back)", () => {
    const r = routeDep(bar(10, 35, 60), bar(70, 87));
    expect(r.kind).toBe("top");
    expect(r.tip.y).toBe(87 - BAR_HALF);
    expect(r.run).toBeGreaterThanOrEqual(ARROW.straight);
    expect(r.pts[r.pts.length - 1].x).toBe(r.pts[r.pts.length - 2].x); // the last stretch is vertical
  });
  test("a gap that holds the 20 px (and 1 over) plus a corner of 4 takes the side entry; one that does not, the top", () => {
    expect(routeDep(bar(0, 35, 60), bar(60 + 29, 87)).kind).toBe("side");
    expect(routeDep(bar(0, 35, 60), bar(60 + 28, 87)).kind).toBe("top");
    for (const gap of [29, 30, 31, 36, 50, 120]) expect(routeDep(bar(0, 35, 60), bar(60 + gap, 87)).run).toBeGreaterThanOrEqual(ARROW.straight);
  });
  test("a bar above its parent is entered from below", () => {
    const r = routeDep(bar(10, 139, 60), bar(70, 87));
    expect(r.kind).toBe("top");
    expect(r.tip.y).toBe(87 + BAR_HALF);
    expect(r.run).toBeGreaterThanOrEqual(ARROW.straight);
  });
  test("a milestone is entered at its left point, or at its top point", () => {
    const side = routeDep(bar(10, 35, 60), { x: 170, cy: 87, milestone: true, wd: 0 });
    expect(side.tip).toEqual({ x: 160, y: 87 });
    const top = routeDep(bar(10, 35, 60), { x: 72, cy: 87, milestone: true, wd: 0 });
    expect(top.kind).toBe("top");
    expect(top.tip).toEqual({ x: 72, y: 77 });
  });
  test("two lines that drop onto one bar land 16 px apart", () => {
    const a = routeDep(bar(10, 35, 60), bar(70, 87, 100), 0), b = routeDep(bar(10, 139, 60), bar(70, 87, 100), 1);
    expect(Math.abs(a.tip.x - b.tip.x)).toBe(16);
  });
});

describe("gantt names: placeName", () => {
  test("a name clear of every line stays where it is", () => {
    expect(placeName(100, 40, 0, 400, [{ x: 20, y0: 0, y1: 100, half: 0 }])).toEqual({ x: 100, anchor: "start", clear: true });
  });
  test("a line through the name moves it to the nearer side", () => {
    const s = placeName(100, 40, 0, 400, [{ x: 110, y0: 0, y1: 100, half: 0 }]);
    expect(s.clear).toBe(true);
    expect(s.x).toBeGreaterThan(110); // right of the line (the line is 10 in from the start; a start at 85 would not fit before it)
  });
  test("a line below the name's strip does not move it", () => {
    expect(placeName(100, 40, 0, 400, [{ x: 110, y0: 30, y1: 100, half: 0 }]).x).toBe(100);
  });
});

describe("the real drawing: every arrow ends straight and no name has a line through it", () => {
  for (const [name, body] of [["the sample", G], ["the slipping plan", SLIP]] as const) {
    for (const width of [240, 300, 360, 600, 760, 1000]) {
      for (const scale of [null, "day", "week", "month"] as const) {
        test(`${name} at ${width} px (${scale ?? "fit"})`, () => {
          const sp = spec(body);
          for (let step = 0; step < Math.max(1, sp.steps.length); step++) {
            const sched = scheduleGantt(sp, step), L = layoutGantt(sp, sched, width, scale, big());
            const today = sp.today !== undefined && sp.today >= L.min && sp.today <= L.max ? xOf(L, sp.today) : null;
            const plan = planGantt(L, sched, today, (label) => textW(label, 12));
            for (const d of plan.deps) {
              // a gap too small to hold it still ends as straight as the room allows; the drawing here never has one (a top entry has the row gap)
              expect(d.line.run, `${d.key} at step ${step + 1}`).toBeGreaterThanOrEqual(ARROW.straight);
            }
            for (const r of L.rows) {
              if (r.kind !== "task" || !L.phone) continue;
              const slot = plan.names.get(r.s.id)!, w = textW(r.s.label, 12);
              expect(slot.clear, `${r.s.id} name at step ${step + 1}`).toBe(true);
              const x0 = slot.anchor === "end" ? slot.x - w : slot.x;
              for (const v of plan.verts) {
                const crosses = v.y1 > r.y + NAME_TOP && v.y0 < r.y + NAME_BOTTOM && v.x + v.half >= x0 && v.x - v.half <= x0 + w;
                expect(crosses, `${r.s.id}: a line at x ${v.x} crosses its name (${x0}..${x0 + w}) at step ${step + 1}`).toBe(false);
              }
            }
          }
        });
      }
    }
  }
});

test("the row is as tall as before (the arrows and the names moved, the rows did not)", () => {
  expect(GANTT.row).toBe(52);
});

describe("gantt arrows keep clear of the words inside bars (pass 20)", () => {
  const bar = (x: number, cy: number, wd = 80) => ({ x, cy, milestone: false, wd });
  test("a drop onto a bar lands past the bar's own progress word, not through it", () => {
    const word = { x0: 78, x1: 100, y0: 79, y1: 95 }; // "60%" at 8 px into a bar that starts at 70
    const r = routeDep(bar(10, 35, 60), bar(70, 87, 140), 0, [word]);
    expect(r.kind).toBe("top");
    expect(r.tip.x).toBeGreaterThan(word.x1 + 5);
  });
  test("a side entry's turn keeps clear of a word in a row it passes", () => {
    const word = { x0: 60, x1: 90, y0: 120, y1: 136 };
    const r = routeDep(bar(10, 35, 40), bar(240, 139, 80), 0, [word]);
    expect(r.kind).toBe("side");
    const mx = r.pts[1].x;
    expect(mx + 5 <= word.x0 || mx - 5 >= word.x1).toBe(true);
    expect(r.run).toBeGreaterThanOrEqual(ARROW.straight);
  });
  test("the real drawing: at desktop widths no arrow runs through a '%' word", () => {
    const sp = spec(SLIP);
    for (const width of [700, 760, 1000, 1400]) for (let step = 0; step < sp.steps.length; step++) {
      const sched = scheduleGantt(sp, step), L = layoutGantt(sp, sched, width, null, big());
      const text = (s: (typeof sched)[number], wd: number) => (!L.phone && wd > 90 && Math.round(s.progress) > 0 && !s.done ? Math.ceil(textW(`${Math.round(s.progress)}%`, 12) * 1.08) : 0);
      const plan = planGantt(L, sched, null, (l) => textW(l, 12), text);
      const rows = new Map(L.rows.flatMap((r) => (r.kind === "task" ? [[r.s.id, r] as const] : [])));
      for (const s of sched) {
        const r = rows.get(s.id)!, x = xOf(L, s.start), wd = Math.max(4, xOf(L, s.end) - x), w = text(s, wd);
        if (!w) continue;
        for (const v of plan.verts) expect(v.y1 > r.cy - 8 && v.y0 < r.cy + 8 && v.x + v.half + 4 > x + 8 && v.x - v.half - 4 < x + 8 + w, `${s.id} word at step ${step + 1}, ${width}px`).toBe(false);
      }
    }
  });
});

describe("the grid is not drawn behind a word (pass 20)", () => {
  test("cutLine leaves out the stretches a gap covers", () => {
    expect(cutLine(10, 0, 100, [{ x0: 5, x1: 20, y0: 30, y1: 40 }, { x0: 0, x1: 4, y0: 50, y1: 60 }])).toEqual([[0, 30], [40, 100]]);
    expect(cutLine(10, 0, 100, [])).toEqual([[0, 100]]);
  });
  test("the real drawing: no grid line crosses a phone's task name or a section's band, at any width and scale", () => {
    const sp = spec(SLIP);
    for (const width of [240, 300, 360, 412, 520]) for (const scale of [null, "day", "week", "month"] as const) {
      const sched = scheduleGantt(sp, 1), L = layoutGantt(sp, sched, width, scale, big());
      const plan = planGantt(L, sched, null, (l) => textW(l, 12));
      const xs = [...L.ticks.t, ...L.months.map((m) => m.t), ...L.weeks.map((w) => w.t)].map((t) => xOf(L, t));
      for (const x of xs) for (const [y1, y2] of cutLine(x, GANTT.head - 6, L.totalH, plan.gaps)) {
        for (const r of L.rows) {
          if (r.kind === "section") expect(y2 <= r.y || y1 >= r.y + 28, `a grid line at ${x} runs through the ${r.name} band (${width}, ${scale})`).toBe(true);
          else if (L.phone) {
            const slot = plan.names.get(r.s.id)!, w = textW(r.s.label, 12), x0 = slot.anchor === "end" ? slot.x - w : slot.x;
            if (x >= x0 && x <= x0 + w) expect(y2 <= r.y + NAME_TOP || y1 >= r.y + NAME_BOTTOM, `a grid line at ${x} runs through the name ${r.s.label} (${width}, ${scale})`).toBe(true);
          }
        }
      }
    }
  });
});

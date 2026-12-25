// Pass 17, phone review (0.9.0): the comparison matrix header, the calendar's month cells and the sunburst's arcs in a real browser.
// The page is the server's own HTML plus the package's styles (no script): what these tests read is layout and hit testing, which
// the styles and the marks' geometry decide. Real browser; skipped when google-chrome is not installed, or with DH_CDP_TEST=0.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { which } from "bun";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import type { Page } from "../scripts/cdp";

const withBrowser = !!which("google-chrome") && process.env.DH_CDP_TEST !== "0";
// a sunburst with thin arcs (the 1s and 2s) beside big ones, and a deep branch
const LEAVES = Array.from({ length: 9 }, (_, i) => `      - { name: Small ${i + 1}, value: ${i % 2 ? 1 : 2} }`).join("\n");
const MD = `# Grids

\`\`\`compare title="Which queue?" winner=on pick=Kafka
options: Redis Streams [c1], Kafka [c2], SQS [c3]
Ordering: yes, yes, partial (FIFO queues only)
Runs itself: no, no, yes
Throughput: 3, 5, 3 (score 1-5)
Cost at our size: good, bad, good (pay per request)
\`\`\`

\`\`\`calendar title="Month" tz=Europe/London date=2026-11-23 view=month
calendar team "Team" [c2]
2026-11-24 10:00-11:30 Design review in team
\`\`\`

\`\`\`chart
kind: sunburst
title: Thin arcs
data:
  - name: Big
    children:
      - { name: Big A, value: 120 }
      - { name: Big B, value: 90 }
  - name: Many
    children:
${LEAVES}
  - { name: Sliver, value: 1 }
  - { name: Other, value: 60 }
\`\`\`

\`\`\`chart
kind: calendar
title: Commits
y: { label: commits }
from: 2026-09-01
to: 2026-10-31
data: [["2026-09-01", 7], ["2026-09-02", 6], ["2026-09-03", 5], ["2026-09-07", 4]]
\`\`\`
`;

let dir = "", server: ReturnType<typeof Bun.serve> | null = null, page: Page | null = null;
beforeAll(async () => {
  if (!withBrowser) return;
  dir = mkdtempSync(join(tmpdir(), "dh-grids-"));
  const make = Bun.spawnSync(["bun", "-e", `
    import React from "react"; import { renderToString } from "react-dom/server";
    import { DhDocument } from "${join(import.meta.dir, "../src/react/index")}";
    import { parse } from "${join(import.meta.dir, "../src/index")}";
    import { buildCss } from "${join(import.meta.dir, "../scripts/build-css")}";
    await Bun.write(${JSON.stringify(join(dir, "body.html"))}, renderToString(React.createElement(DhDocument, { doc: parse(${JSON.stringify(MD)}) })));
    await Bun.write(${JSON.stringify(join(dir, "styles.css"))}, buildCss());`], { cwd: join(import.meta.dir, "..") });
  if (make.exitCode !== 0) throw new Error("the page was not made: " + make.stderr.toString().slice(0, 2000));
  // (this page shows the server HTML and never runs the library: a host like that marks its page static (data-dh-page-static, as static: true
  // does), so "hold, then show" does not keep its drawings hidden for a script that never comes; pass 21k)
  const body = (await Bun.file(join(dir, "body.html")).text()).replace(/<div class="dh-doc"/, '<div class="dh-doc" data-dh-page-static=""');
  writeFileSync(join(dir, "page.css"), "body { margin: 0; } main { width: min(1100px, 100% - 32px); margin: 0 auto; }");
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>grids</title><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="page.css"></head><body><main>${body}</main></body></html>`);
  const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", css: "text/css" };
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
    const file = normalize(join(dir, decodeURIComponent(new URL(req.url).pathname).replace(/^\/$/, "/index.html")));
    if (!file.startsWith(dir + "/") || !(await Bun.file(file).exists())) return new Response("not found", { status: 404 });
    return new Response(Bun.file(file), { headers: { "Content-Type": TYPES[file.split(".").pop()!] ?? "application/octet-stream" } });
  } });
  const { launch } = await import("../scripts/cdp");
  page = await launch();
}, 90000);
afterAll(async () => { await page?.close(); server?.stop(true); if (dir) rmSync(dir, { recursive: true, force: true }); });

async function open(w: number, h = 900): Promise<Page> {
  const p = page!;
  await p.viewport(w, h);
  await p.goto(`http://127.0.0.1:${server!.port}/index.html`);
  await p.sleep(300);
  return p;
}

describe.skipIf(!withBrowser)("comparison matrix header (390 px)", () => {
  test("scrolled sideways, the corner cell stays pinned and the option names slide under it, not over the criterion column", async () => {
    const p = await open(390);
    const r = await p.eval<{ start: number; pinned: number; first: number; cover: string | null; scrolled: number }>(`(() => {
      const cmp = document.querySelector(".cmp"), sc = cmp.querySelector(".cmp-scroll"), corner = cmp.querySelector(".cmp-corner"), crit = cmp.querySelector("th.cmp-crit");
      const start = corner.getBoundingClientRect().left;
      sc.scrollLeft = 120;
      const first = cmp.querySelector("th.cmp-opt").getBoundingClientRect();
      const cr = corner.getBoundingClientRect(), kr = crit.getBoundingClientRect();
      // a point of the first option's header that lies over the pinned column: what is on top there?
      const x = Math.max(cr.left + 4, Math.min(first.left + 6, cr.right - 4)), y = first.top + first.height / 2;
      const top = document.elementFromPoint(x, y);
      return { start, pinned: cr.left, first: first.left, cover: top && top.closest("th") && top.closest("th").className, scrolled: sc.scrollLeft, critLeft: kr.left };
    })()`);
    expect(r.scrolled).toBeGreaterThan(0);
    expect(r.pinned).toBe(r.start);
    expect(r.first).toBeLessThan(r.pinned + 190);     // the option name really is under the pinned column's width
    expect(r.cover).toContain("cmp-corner");           // and the corner is what is painted there
  });
  test("the corner is sticky, like the criterion cells under it", async () => {
    const p = await open(390);
    const r = await p.eval<string[]>(`[".cmp-corner", "th.cmp-crit"].map((s) => getComputedStyle(document.querySelector(s)).position)`);
    expect(r).toEqual(["sticky", "sticky"]);
  });
});

describe.skipIf(!withBrowser)("calendar month cells (390 px)", () => {
  test("a point in a cell away from the number (corner, bottom edge, empty right) is the cell's day button", async () => {
    const p = await open(390);
    const r = await p.eval<{ n: number; bad: string[] }>(`(() => {
      const cal = document.querySelector('[data-dh-part="calendar"]'); cal.scrollIntoView({ block: "start" });
      const bad = []; let n = 0;
      for (const cell of cal.querySelectorAll(".cal-cell")) {
        const b = cell.getBoundingClientRect(), want = cell.querySelector(".cal-cn");
        for (const [fx, fy] of [[0.9, 0.9], [0.9, 0.5], [0.1, 0.9], [0.5, 0.95], [0.95, 0.1]]) {
          const e = document.elementFromPoint(b.left + b.width * fx, b.top + b.height * fy); n++;
          if (!e) continue;
          // an event chip or "more" in the cell keeps its own tap
          if (e.closest(".cal-chip, .cal-more")) continue;
          if (e.closest(".cal-cn") !== want) bad.push(want.getAttribute("aria-label") + " @" + fx + "," + fy + " -> " + e.tagName + "." + e.className);
        }
      }
      return { n, bad };
    })()`);
    expect(r.n).toBeGreaterThan(100);
    expect(r.bad).toEqual([]);
  });
  test("an event chip in a cell still takes its own tap", async () => {
    const p = await open(1280);
    const r = await p.eval<string | null>(`(() => {
      const cal = document.querySelector('[data-dh-part="calendar"]'); cal.scrollIntoView({ block: "start" });
      const chip = cal.querySelector(".cal-chip"); if (!chip) return "no chip";
      const b = chip.getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return e && e.closest(".cal-chip") === chip ? null : "covered by " + (e && e.className);
    })()`);
    expect(r).toBeNull();
  });
});

describe.skipIf(!withBrowser)("sunburst arcs", () => {
  test("a point well inside every painted arc is that arc's own button (no neighbour's box in the way), and every arc has one", async () => {
    const p = await open(1280, 1000);
    const r = await p.eval<{ arcs: number; missing: string[]; wrong: string[] }>(`(() => {
      const root = document.querySelector(".ck-sunburst"); root.scrollIntoView({ block: "center" });
      const svg = root.querySelector("svg.chart-svg"), sr = svg.getBoundingClientRect(), missing = [], wrong = []; let arcs = 0;
      for (const path of root.querySelectorAll('path[data-key^="arc:"]')) {
        arcs++; const key = path.getAttribute("data-key");
        if (!root.querySelector('button[data-hit="' + key + '"]')) { missing.push(key); continue; }
        const bb = path.getBBox(); let best = null, bd = -1;
        for (let i = 0; i <= 30; i++) for (let j = 0; j <= 30; j++) {
          const x = bb.x + bb.width * i / 30, y = bb.y + bb.height * j / 30;
          if (!path.isPointInFill(new DOMPoint(x, y))) continue;
          let m = 99; for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]]) for (const s of [0.5, 1, 1.5, 2, 3]) if (!path.isPointInFill(new DOMPoint(x + dx * s, y + dy * s))) { m = Math.min(m, s); break; }
          if (m > bd) { bd = m; best = [x, y]; }
        }
        if (!best) continue;
        const e = document.elementFromPoint(sr.left + best[0], sr.top + best[1]), hit = e && e.closest("[data-hit]");
        // a helper shape of a thin arc nearby may be on top (that is its job); another arc's own button must not be
        if (e && e.hasAttribute("data-help")) continue;
        if (!hit || hit.getAttribute("data-hit") !== key) wrong.push(key + " -> " + (hit ? hit.getAttribute("data-hit") : e && e.tagName));
      }
      return { arcs, missing, wrong };
    })()`);
    expect(r.arcs).toBeGreaterThan(12);
    expect(r.missing).toEqual([]);
    expect(r.wrong).toEqual([]);
  });
  test("an arc a finger cannot hit has a bigger shape under it that passes a tap on to its button", async () => {
    const p = await open(1280, 1000);
    const r = await p.eval<{ helpers: number; ok: number; bad: string[] }>(`(() => {
      const root = document.querySelector(".ck-sunburst"); root.scrollIntoView({ block: "center" });
      const bad = []; let ok = 0; const hs = [...root.querySelectorAll("[data-help]")];
      for (const h of hs) {
        const key = h.getAttribute("data-help"), btn = root.querySelector('button[data-hit="' + key + '"]');
        const b = h.getBoundingClientRect(), pb = btn.getBoundingClientRect();
        // the helper's own box is bigger than the arc's box
        if (!(b.width * b.height >= pb.width * pb.height)) bad.push(key + " helper smaller");
        // in a dense cluster of thin arcs a helper may lie wholly under its neighbours' shapes: then it is not counted
        for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
          const e = document.elementFromPoint(b.left + b.width * i / 20, b.top + b.height * j / 20);
          if (e === h) { ok++; i = j = 99; }
        }
      }
      return { helpers: hs.length, ok, bad };
    })()`);
    expect(r.helpers).toBeGreaterThan(0);
    expect(r.ok).toBeGreaterThan(0);   // at least one helper is what a tap beside its arc lands on
    expect(r.bad).toEqual([]);
  });
});

describe.skipIf(!withBrowser)("calendar heatmap (a chart kind)", () => {
  test("the centre of every day cell is that day's own button (no cell takes a tap from another)", async () => {
    const p = await open(1280, 1000);
    const r = await p.eval<{ n: number; bad: string[] }>(`(() => {
      const root = document.querySelector(".ck-calendar"); root.scrollIntoView({ block: "center" }); const bad = []; let n = 0;
      for (const b of root.querySelectorAll("button[data-hit^='day:']")) {
        const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); n++;
        if (!e || e.closest("[data-hit]") !== b) bad.push(b.getAttribute("data-hit"));
      }
      return { n, bad };
    })()`);
    expect(r.n).toBeGreaterThan(50);
    expect(r.bad).toEqual([]);
  });
});

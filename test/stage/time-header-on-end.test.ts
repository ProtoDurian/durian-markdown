// @ts-nocheck: a stage test as the others in this folder
// pass 20 (C3, "the chips are still on lines"): on a phone, dense tick numbers in boxed headers stand on end in two bands. The
// header was as tall as the numbers' measured length, so with a browser's wider glyphs (up to 12% here) a number ran over the
// header's edge and the grid line under it (the Format page's "Parcel holders", 840..872). Each band now holds its number at
// 112% with 2 px to spare at each end. And its two [below] marker lines ran through the rows' names ("previous tick" through
// "parcel 7 · old keeper"): a marker line now breaks where a word lies across it.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { compileStage, layoutStage } from "../../src/core/stage";
import { beginDocument } from "../../src/core/stage-budget";
import { parseDoc, allParts } from "../../src/core/dh-lib";
import { isStagePart, stageSrc } from "../../src/core/stage-part";
import { measure, fontSize, setPhoneFont } from "../../src/core/stage-core";

test("a phone's on-end header numbers keep inside their band, with a browser's wider glyphs", () => {
  const file = "fixtures/stage/38-test-compact-desktop-tick-headers.dh.md", doc = parseDoc(file, readFileSync(file, "utf8"));
  const part = allParts(doc.body).find(isStagePart), s = stageSrc(part), roles = { client: 1, server: 2, store: 3, job: 4, cache: 5, ops: 6, plain: 0 };
  const rows: string[] = []; let seen = 0;
  for (const w of [300, 313, 327, 330, 347, 356, 363]) {
    beginDocument();
    const c = compileStage(s.head, s.steps, s.base, s.info, roles); expect(c.errors).toEqual([]);
    const items = layoutStage(c.model, w).items, nums = items.filter((i) => i.k === "text" && i.rotate && /^\d+$/.test(i.s));
    if (!nums.length) continue;
    // the header's room: from the highest band centre less half a band, to the lowest band centre plus half a band
    const ys = [...new Set(nums.map((t) => t.y))].sort((a, b) => a - b), band = ys.length > 1 ? ys[1] - ys[0] : Infinity;
    setPhoneFont(true);
    try { for (const t of nums) { seen++; const half = (measure(t.s, t.f) * 1.12) / 2 + 2; if (half > band / 2 + 0.01) rows.push(`w${w} "${t.s}": ${(2 * half).toFixed(1)} px in a ${band.toFixed(1)} px band`); } } finally { setPhoneFont(false); }
  }
  expect(seen).toBeGreaterThan(50);
  expect(rows).toEqual([]);
});

test("a time marker's line breaks where a row's name lies across it (phone and desktop)", () => {
  const file = "fixtures/stage/38-test-compact-desktop-tick-headers.dh.md", doc = parseDoc(file, readFileSync(file, "utf8"));
  const part = allParts(doc.body).find(isStagePart), s = stageSrc(part), roles = { client: 1, server: 2, store: 3, job: 4, cache: 5, ops: 6, plain: 0 };
  const rows: string[] = []; let lines = 0;
  for (const w of [300, 327, 356, 380, 700]) {
    beginDocument();
    const c = compileStage(s.head, s.steps, s.base, s.info, roles), items = layoutStage(c.model, w).items;
    setPhoneFont(w < 480);
    try {
      const names = items.filter((i) => i.k === "text" && /^(parcel|receiver)/.test(i.s));
      const ups = items.filter((i) => i.k === "path" && i.pts.length === 2 && Math.abs(i.pts[0][0] - i.pts[1][0]) < 0.01 && Math.abs(i.pts[0][1] - i.pts[1][1]) > 20);
      lines += ups.length;
      for (const l of ups) { const x = l.pts[0][0], lo = Math.min(l.pts[0][1], l.pts[1][1]), hi = Math.max(l.pts[0][1], l.pts[1][1]);
        for (const t of names) { const wd = measure(t.s, t.f), left = t.anchor === "middle" ? t.x - wd / 2 : t.anchor === "end" ? t.x - wd : t.x, top = t.y - fontSize(t.f) * 0.72, bot = t.y + fontSize(t.f) * 0.2;
          if (x > left && x < left + wd && hi > top && lo < bot) rows.push(`w${w}: the line at ${x.toFixed(1)} runs through "${t.s}"`); } }
    } finally { setPhoneFont(false); }
  }
  expect(lines).toBeGreaterThan(0);
  expect(rows).toEqual([]);
});

test("a header cell narrower than its number on end has no outline for the number to stand on", () => {
  const file = "fixtures/stage/38-test-compact-desktop-tick-headers.dh.md", doc = parseDoc(file, readFileSync(file, "utf8"));
  const part = allParts(doc.body).find(isStagePart), s = stageSrc(part), roles = { client: 1, server: 2, store: 3, job: 4, cache: 5, ops: 6, plain: 0 };
  const rows: string[] = []; let seen = 0;
  for (const w of [300, 327, 356, 363]) {
    beginDocument();
    const items = layoutStage(compileStage(s.head, s.steps, s.base, s.info, roles).model, w).items;
    setPhoneFont(true);
    try {
      const heads = items.filter((i) => i.k === "box" && /:header:/.test(i.id ?? "") && i.stroke !== "none");
      for (const t of items.filter((i) => i.k === "text" && i.rotate && /^\d+$/.test(i.s))) { seen++;
        const l = t.x - fontSize(t.f) * 0.8, r = t.x + 1; // the glyphs' thickness, on end
        for (const b of heads) for (const x of [b.x, b.x + b.w]) if (x > l && x < r && t.y > b.y && t.y < b.y + b.h) rows.push(`w${w} "${t.s}" stands on the side line at ${x.toFixed(1)}`);
      }
    } finally { setPhoneFont(false); }
  }
  expect(seen).toBeGreaterThan(50);
  expect(rows).toEqual([]);
});

test("a header number standing level in tiers over its neighbours' columns crosses no header cell's side line", () => {
  const file = "fixtures/stage/38-test-compact-desktop-tick-headers.dh.md", doc = parseDoc(file, readFileSync(file, "utf8"));
  const part = allParts(doc.body).find(isStagePart), s = stageSrc(part), roles = { client: 1, server: 2, store: 3, job: 4, cache: 5, ops: 6, plain: 0 };
  const rows: string[] = []; let level = 0;
  for (const w of [300, 313, 327, 330, 347, 356, 363, 380]) {
    beginDocument();
    const items = layoutStage(compileStage(s.head, s.steps, s.base, s.info, roles).model, w).items;
    setPhoneFont(true);
    try {
      const heads = items.filter((i) => i.k === "box" && /:header:/.test(i.id ?? "") && i.stroke !== "none");
      for (const t of items.filter((i) => i.k === "text" && !i.rotate && /^8\d\d$/.test(i.s))) { level++;
        const wd = measure(t.s, t.f), l = t.anchor === "middle" ? t.x - wd / 2 : t.anchor === "end" ? t.x - wd : t.x;
        for (const b of heads) for (const x of [b.x, b.x + b.w]) if (x > l && x < l + wd && t.y > b.y && t.y - 8 < b.y + b.h) rows.push(`w${w} "${t.s}" crosses the side line at ${x.toFixed(1)}`);
      }
    } finally { setPhoneFont(false); }
  }
  expect(level).toBeGreaterThan(0);
  expect(rows).toEqual([]);
});

// Pass 21g, lane CONTROLS (Kirin's look review): the reader controls (slider, dropdown, Reset, the Linear/Log and Bars/Funnel
// switches, checkboxes) are one quiet family, and the :mouse[...] inline part has room. The markup contracts stay (funnel-style
// slot with aria-pressed buttons); the look is read from the shipped stylesheet.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildCss } from "../scripts/build-css";
import { chartControls } from "../src/core/chart";
import { evalChart11 } from "../src/core/chart11";
import { mouseSvg } from "../src/core/dh-lib";
import { Chart } from "../src/ui/chart";
import { PW, ScaleToggle } from "../src/ui/pagecharts";
import { UI } from "../src/ui/ui";

const css = buildCss();
/** every rule of the built sheet whose selector list mentions `sel`, as "selector { body }" */
const rulesFor = (sel: string): string[] => {
  const out: string[] = [];
  for (const m of css.matchAll(/(^|\n|\})\s*([^{}@][^{}]*)\{([^{}]*)\}/g)) if (m[2].includes(sel)) out.push(`${m[2].trim()} { ${m[3].trim()} }`);
  return out;
};
const decl = (sel: string, prop: string): string[] => rulesFor(sel).flatMap((r) => [...r.matchAll(new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;}]+)`, "g"))].map((m) => m[1].trim()));

const SPEC = Bun.YAML.parse(`
kind: line
x: [a, b, c]
controls:
  - slider: n
    label: Questions in the script
    min: 1
    max: 20
    value: 12
  - select: show
    label: Show
    options: [per call, per day]
  - toggle: dots
    label: Dots
series:
  - name: s
    data: [1, 2, 3]
`) as any;

describe("controls: one quiet family", () => {
  const html = renderToStaticMarkup(React.createElement(Chart, { spec: SPEC, controls: chartControls(SPEC).controls, initial: evalChart11(SPEC), ui: UI.en }));
  test("Reset is a quiet text button with an icon, never a dashed outline", () => {
    expect(html).toContain("btn-quiet");
    expect(html).toMatch(/btn-quiet[^>]*>\s*<svg[^>]*class="btn-ico"/);
    for (const r of rulesFor(".btn-quiet")) expect(r).not.toContain("dashed");
    expect(decl(".btn-quiet", "border")).toContain("0");
  });
  test("the slider carries its fill as --pct and its value in a chip", () => {
    expect(html).toMatch(/type="range"[^>]*style="[^"]*--pct:\d/);
    expect(decl(".cc-val", "border-radius").length).toBeGreaterThan(0);
    expect(decl(".cc-val", "background").join(" ")).toContain("var(--");
  });
  test("a slim track and a small thumb, drawn by us (no native look)", () => {
    expect(decl(".cc-slider input[type=\"range\"]", "appearance").concat(decl("input[type=\"range\"]", "appearance")).join(" ")).toContain("none");
    const thumb = rulesFor("::-webkit-slider-thumb").join(" ");
    expect(thumb).toMatch(/width:\s*1[2-6]px/);
    const track = rulesFor("::-webkit-slider-runnable-track").join(" ");
    expect(track).toMatch(/height:\s*[3-5]px/);
    expect(rulesFor("::-moz-range-thumb").length).toBeGreaterThan(0);
  });
  test("a select has a quiet border and its own chevron (no native arrow)", () => {
    expect(html).toContain("<select");
    const r = rulesFor(".cc select").join(" ");
    expect(r).toContain("appearance: none");
    expect(r).toMatch(/border:\s*1px solid var\(--line/);
    expect(r).toContain("linear-gradient"); // the chevron
    expect(r).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
  test("a checkbox is a styled box in the accent and keeps a real input; the annotation switch is a real switch input", () => {
    expect(html).toMatch(/<input type="checkbox"/);
    const r = rulesFor(".cc-toggle input").join(" ");
    expect(r).toContain("appearance: none");
    expect(r).toContain("var(--acc)");
    expect(rulesFor("input[role=\"switch\"]").length).toBeGreaterThan(0);
  });
  test("the controls row has one height and wraps on a phone", () => {
    expect(decl(".chart-ctl", "align-items")).toContain("center");
    expect(css).toMatch(/@media[^{]*max-width:\s*(4\d\d|5\d\d)px\)\s*\{[^@]*\.cc-slider/);
  });
});

describe("segmented switch: sliding pill, equal widths, markup unchanged", () => {
  test("Linear/Log keeps its two aria-pressed buttons", () => {
    const h = renderToStaticMarkup(React.createElement(ScaleToggle, { log: false, onChange: () => {}, w: PW(UI.en) }));
    expect((h.match(/<button/g) ?? []).length).toBe(2);
    expect((h.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
    expect(h).toContain("pc-seg-b");
  });
  test("the pill is one moving element (a pseudo) that slides, the buttons are equal columns", () => {
    for (const sel of [".pc-seg", ".ck-seg"]) {
      const r = rulesFor(`${sel}::before`).join(" ");
      expect(r).toContain("transition");
      expect(r).toContain("translateX");
      expect(decl(sel, "grid-auto-columns").join(" ")).toContain("1fr");
    }
    expect(css).toMatch(/\.ck-seg:has\(>\s*\.ck-seg-b:nth-child\(2\)\[aria-pressed="true"\]\)/);
    expect(css).toMatch(/prefers-reduced-motion[\s\S]{0,400}\.pc-seg::before/);
  });
  test("the old two-button border look is gone", () => {
    for (const r of rulesFor(".pc-seg-b + .pc-seg-b")) expect(r).not.toContain("border-left");
    for (const r of rulesFor(".ck-seg-b + .ck-seg-b")) expect(r).not.toContain("border-left");
  });
});

describe(":mouse[...] has room", () => {
  test("the icon is smaller and spaced from its text, rows get a gap", () => {
    const gap = decl(".dh-mouse-icon", "margin").pop()!.split(/\s+/)[1]; // the right margin: icon to action
    expect(parseFloat(gap)).toBeGreaterThanOrEqual(0.5);
    const h = decl(".dh-mouse-icon", "height").pop()!;
    expect(parseFloat(h)).toBeGreaterThanOrEqual(2.6); // the old size: the room comes from spacing, not from shrinking
    expect(decl(".dh-mouse-icon", "margin").pop()!.split(/\s+/)[0]).toBe("0"); // no negative top and bottom: rows never overlap
    expect(css).toMatch(/li:has\(>\s*\.dh-mouse\)|li:has\(\.dh-mouse\)/);
  });
  test("the count badge sits clear of the body and inside its box", () => {
    const svg = mouseSvg("double-click");
    const vb = svg.match(/viewBox="0 0 (\d+) (\d+)"/)!, w = +vb[1];
    const c = svg.match(/<circle class="mbadge" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/)!;
    const left = +c[1] - +c[3], right = +c[1] + +c[3];
    expect(Math.hypot(+c[1] - 11, +c[2] - 11) - 8 - +c[3]).toBeGreaterThanOrEqual(2); // 2+ units clear of the body's top-right corner arc (centre 11,11, radius 8)
    expect(right).toBeLessThanOrEqual(w);
  });
});

describe("review round (Mildred, 3:15 PM): clearer picked switch, one font size, no spin arrows, light knob, readable badge", () => {
  test("the picked segment is a raised accent pill with bold light text, the others muted", () => {
    const pill = rulesFor(".pc-seg::before").join(" ");
    expect(pill).toContain("background: var(--acc)");
    expect(pill).toContain("box-shadow: var(--shadow-sm)");
    expect(rulesFor('.pc-seg-b[aria-pressed="true"]').join(" ")).toMatch(/color: var\(--on-acc\); font-weight: 700/);
  });
  test("one control font size: select, Reset, segments and the chip read --ctl-fs", () => {
    expect(decl(".cc select", "font").join(" ")).toContain("var(--ctl-fs)");
    expect(decl(".btn.btn-quiet", "font").join(" ")).toContain("var(--ctl-fs)");
    expect(decl(".pc-seg-b", "font").join(" ")).toContain("var(--ctl-fs)");
    expect(decl(".pc-calc", "--ctl-fs").join(" ")).toContain("var(--fs-s)");
  });
  test("number boxes hide the WebKit spin buttons; a checkbox row is a 44 px target on touch", () => {
    expect(rulesFor(".pc-num::-webkit-inner-spin-button").join(" ")).toContain("-webkit-appearance: none");
    expect(rulesFor(".pc-num::-webkit-outer-spin-button").length).toBeGreaterThan(0);
    expect(css).toMatch(/pointer: coarse\)[^{]*\{[^}]*\.pc-check[^}]*min-height: 44px/);
  });
  test("the switch knob is light when on, in both modes", () => {
    expect(rulesFor('input[role="switch"]:checked::after').join(" ")).toContain("background: white");
  });
  test("the count badge digit is at least 11 px and the badge keeps a 2 px gap from the body", () => {
    expect(parseFloat(decl(".dh-mouse-icon .mbadge-t", "font").pop()!.replace(/^\d+\s+/, "")) * 1.3).toBeGreaterThanOrEqual(11); // about 11 px or more on screen at 2.6em
    const c = mouseSvg("double-click").match(/class="mbadge" cx="([\d.]+)" cy="[\d.]+" r="([\d.]+)"/)!;
    expect(+c[2] * 2 * 1.3).toBeGreaterThanOrEqual(16); // a circle of 16 px or more
  });
});

describe("code review: Reset is a 44 px target on touch; the checked switch track is deep enough for its light knob", () => {
  test("Reset", () => {
    expect(css).toMatch(/pointer: coarse\)[^{]*\{[^}]*\.btn\.btn-quiet[^}]*min-height: 44px/);
  });
  test("the checked switch track is mixed with black, not the plain accent", () => {
    const r = rulesFor('input[role="switch"]:checked').join(" ");
    expect(r).toContain("color-mix(in oklab, var(--acc) 75%, black)");
    expect(r).not.toMatch(/background: var\(--acc\)/);
  });
});

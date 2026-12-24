// Pass 21k: whether a weather part draws its "Swipe" line does not wait for the part's measured width (it was drawn by the server and dropped when the part woke
// at 641 px and wider: 3 days at the phone's 112 px columns do not fit 360 px, at the wide 108 px they do).
import { expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { TurnContext } from "../src/react/hydrate";
const html = (days: string[]) => renderToString(React.createElement(TurnContext.Provider, { value: null }, React.createElement(DhDocument, { doc: parse("```weather static place=\"X\" unit=c\n" + days.join("\n") + "\n```\n") })));
const DAYS = ["2026-11-22 sun 24/17", "2026-11-23 partly 22/16", "2026-11-24 rain 20/15", "2026-11-25 cloud 18/14", "2026-11-26 sun 19/12"];
test("3 days: the line is drawn, marked as the phone's only (CSS drops it from 641 px)", () => { expect(html(DAYS.slice(0, 3))).toContain('class="wx-hint wx-hint-po"'); });
test("5 days: the line is drawn at every width (no phone-only mark)", () => { const h = html(DAYS); expect(h).toContain('class="wx-hint"'); expect(h).not.toContain("wx-hint-po"); });
test("1 day: no line at all", () => { expect(html(DAYS.slice(0, 1))).not.toContain("wx-hint"); });

// Pass 21k, the jump: a part's readout slot holds ONE hidden card, the likeliest tallest by the card height estimate, laid out by the browser: the
// server HTML and the woken part pick the same card the same way (once, from what the marks bound in the first render), so the slot never grows after waking.
import { expect, test } from "bun:test";
import React, { useRef } from "react";
import { renderToString } from "react-dom/server";
import { PopSlot, estimateCard, usePopover, type PopData } from "../../../src/parts/kit/popover";

const cards: PopData[] = [
  { title: "short", rows: [{ label: "a", value: "1" }] },
  { title: "tall one", rows: [1, 2, 3, 4, 5, 6].map((n) => ({ label: `r${n}`, value: String(n) })) },
  { title: "words", text: "a few words" },
];
function Part() {
  const host = useRef<HTMLDivElement>(null), pop = usePopover(host, "Close");
  return <div ref={host}>{cards.map((c, i) => <button key={i} {...pop.bind(`m${i}`, c)}>{c.title}</button>)}<PopSlot pop={pop} /></div>;
}
test("the slot's one card is the tallest by estimate, chosen the same way on every render", () => {
  const html = renderToString(<Part />), again = renderToString(<Part />);
  expect(again).toBe(html);
  const ghosts = html.slice(html.indexOf("dh-pop-ghosts"));
  expect((ghosts.match(/dh-pop-ghost"/g) ?? []).length).toBe(1);
  expect(ghosts).toContain("tall one");
  expect(ghosts).not.toContain("short");
  expect(Math.max(...cards.map(estimateCard))).toBe(estimateCard(cards[1]));
});

// pass 20 (C3, Kirin: "arrow heads are bent too early"): the last word on where a lanes line turns before its head. The stage's
// router moves a line's last turn back so its last stretch holds HEAD_LEG px (core/stage.ts pullHeadsBack), but the passes after
// it (wiresApart: lines that lay on each other) move levels again. This runs once more on the finished drawing, before the
// line words and says are placed: a short last stretch takes the room the gap has, clear of cards, words and says shown with
// it, never along another line and crossing no more lines than before.
import { pullHeadsBack } from "../../../core/stage";
import { measure, type Item } from "../../../core/stage-core";
import { idOfBox, shownAt } from "./items";

type R = { x: number; y: number; w: number; h: number; ids?: string[]; it: Item };
export function straightHeads(items: Item[], last: number): Item[] {
  const out = items.map((it) => (it.k === "path" ? ({ ...it, pts: it.pts.map((p) => [...p] as [number, number]) } as Item) : it));
  const obs: R[] = [];
  for (const it of out) {
    if (it.k === "box" && it.cls !== "stg-region" && (it.id || /(^|\s)stg-chip(\s|$)/.test(it.cls ?? ""))) obs.push({ x: it.x, y: it.y, w: it.w, h: it.h, ids: it.id ? [idOfBox(it.id)!] : [], it });
    else if (it.k === "text" && it.s) { const w = measure(it.s, it.f), x = it.anchor === "middle" ? it.x - w / 2 : it.anchor === "end" ? it.x - w : it.x; obs.push({ x, y: it.y - 13, w, h: 17, it }); }
  }
  // a line's own words (an edge-label chip) move off it later (chipsOffLines): not in its way here
  // lane heads: so are that chip's words, a text item of their own inside it (cards inside cards: v1 -> r kept its last jog
  // 8 px over the card, held by its own "drop-off")
  const edgeChips = obs.filter((r) => r.it.k === "box" && r.it.bar?.["edge-label"] !== undefined);
  const edgeWords = (r: R) => (r.it.k === "box" && r.it.bar?.["edge-label"] !== undefined)
    || (r.it.k === "text" && edgeChips.some((c) => c.it.k === "box" && c.it.bar?.["edge-label"] === (r.it as { s?: string }).s && r.x >= c.x - 2 && r.y >= c.y - 2 && r.x + r.w <= c.x + c.w + 2 && r.y + r.h <= c.y + c.h + 2));
  // round 2 (review): a box that holds the stretch's own end card (its group, its lane's card) is not in the way: the line already
  // crosses its border to reach the card. It still blocks a stretch that would run along its border (within 4 px of a side).
  const own = (id: string) => obs.find((r) => (r.ids ?? []).includes(id));
  const holds = (r: R, id: string) => { const c = own(id); return !!c && c !== r && r.x <= c.x + 0.5 && r.y <= c.y + 0.5 && r.x + r.w >= c.x + c.w - 0.5 && r.y + r.h >= c.y + c.h - 0.5; };
  const alongSide = (r: R, xa: number, ya: number, xb: number, yb: number) => {
    if (Math.abs(xa - xb) < 0.5) return [r.x, r.x + r.w].some((x) => Math.abs(x - xa) < 4) && Math.max(ya, yb) > r.y && Math.min(ya, yb) < r.y + r.h;
    return [r.y, r.y + r.h].some((y) => Math.abs(y - ya) < 4) && Math.max(xa, xb) > r.x && Math.min(xa, xb) < r.x + r.w;
  };
  // a line's id names the top cards it joins (a lane's card), so the card inside it that the tip touches is not in skip: a box
  // whose outline the stretch's far end sits on (within 1.5 px), the stretch coming from outside it, is the line's own target
  const target = (r: R, xa: number, ya: number, xb: number, yb: number) => xb >= r.x - 1.5 && xb <= r.x + r.w + 1.5 && yb >= r.y - 1.5 && yb <= r.y + r.h + 1.5
    && !(xa > r.x && xa < r.x + r.w && ya > r.y && ya < r.y + r.h);
  pullHeadsBack(out, (xa, ya, xb, yb, skip, on, level) => {
    const pad = level ? 4 : 2;
    return obs.some((r) => !edgeWords(r) && !(r.ids ?? []).some((id) => skip.includes(id)) && on.some((k) => shownAt(r.it, k)) && !target(r, xa, ya, xb, yb)
      && Math.max(xa, xb) > r.x - pad && Math.min(xa, xb) < r.x + r.w + pad && Math.max(ya, yb) > r.y - pad && Math.min(ya, yb) < r.y + r.h + pad
      && !(skip.some((id) => holds(r, id)) && !alongSide(r, xa, ya, xb, yb)));
  }, last);
  return out;
}

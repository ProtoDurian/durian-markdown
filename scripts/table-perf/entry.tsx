import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { parse } from "../../src/index";
import { DocumentView } from "../../src/react/document";
import { text } from "./text";

function HostCode({ text }: { text: string }) { return <div className="host-code"><pre><code>{text}</code></pre></div>; }
const tick = () => new Promise<void>(r => setTimeout(r, 0));
const wide = "| First long unbroken heading | Second long unbroken heading | Third long unbroken heading |\n|---|---|---|\n| OneLongUnbrokenCellValue | AnotherLongUnbrokenCellValue | FinalLongUnbrokenCellValue |";
const counters: Record<string, number> = {};
const reads = new Map<Element, number>();
const rects = new Map<Element, number>();
const count = (name: string) => { counters[name] = (counters[name] ?? 0) + 1; };
function instrument() {
  const style = window.getComputedStyle;
  window.getComputedStyle = function (...args) {
    const stack = new Error().stack ?? "";
    if (stack.includes("roomOf")) count("roomStyles");
    return style.apply(this, args);
  };
  const rect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    if (this.classList.contains("table-wrap")) { count("tableRects"); rects.set(this, (rects.get(this) ?? 0) + 1); }
    if (this.classList.contains("table-more")) count("hintRects");
    return rect.call(this);
  };
  for (const name of ["clientWidth", "scrollWidth", "scrollLeft"] as const) {
    let proto: any = HTMLElement.prototype;
    while (proto && !Object.getOwnPropertyDescriptor(proto, name)) proto = Object.getPrototypeOf(proto);
    const descriptor = Object.getOwnPropertyDescriptor(proto, name)!;
    Object.defineProperty(proto, name, { ...descriptor, get() {
      if (this.classList?.contains("table-wrap")) { count(name); reads.set(this, (reads.get(this) ?? 0) + 1); }
      return descriptor.get!.call(this);
    } });
  }
  const observe = ResizeObserver.prototype.observe;
  ResizeObserver.prototype.observe = function (target, options) {
    if (target.matches(".table-wrap, .table-wrap table")) count("resizeTargets");
    return observe.call(this, target, options);
  };
}
(window as any).__bench = async ({ kind = "ordinary", probe = false }: { kind?: string; probe?: boolean } = {}) => {
  if (probe) instrument();
  const input = kind === "many" ? [Array.from({ length: 80 }, (_, i) => `## Table ${i}\n\n${wide}\n\n${"Some made-up words. ".repeat(15)}`).join("\n\n")] : Array.from({ length: 120 }, (_, i) => text(i + 1));
  const docs = input.map(t => parse(t, { frontMatter: false }));
  await tick();
  const host = document.getElementById("root")!, mount: number[] = [];
  for (const doc of docs) {
    const box = document.createElement("div"); host.append(box);
    const started = performance.now();
    flushSync(() => createRoot(box).render(<DocumentView doc={doc} slots={{ Code: HostCode }} />));
    void host.offsetHeight; mount.push(performance.now() - started); await tick();
  }
  await new Promise(r => setTimeout(r, 300));
  const measured = { ...counters }, perTable = probe ? [...host.querySelectorAll<HTMLElement>(".table-wrap")].map(w => ({ reads: reads.get(w) ?? 0, rects: rects.get(w) ?? 0, top: w.getBoundingClientRect().top })) : [];
  return { drawMs: mount.reduce((a, b) => a + b, 0), replies: docs.length, nodes: host.querySelectorAll("*").length, tables: host.querySelectorAll(".table-wrap").length, counters: measured, perTable };
};

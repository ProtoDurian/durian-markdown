import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { parse } from "../../src/index";
import { DocumentView } from "../../src/react/document";
import { text } from "./text";

function HostCode({ text }: { text: string }) { return <div className="host-code"><pre><code>{text}</code></pre></div>; }
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));
(window as any).__bench = async (trace = false) => {
  if (trace) (window as any).__dmIntervals = [];
  const texts = Array.from({ length: 120 }, (_, i) => text(i + 1));
  const docs = texts.map(value => parse(value, { frontMatter: false }));
  await tick();
  const host = document.getElementById("root")!, mount: number[] = [], phaseTimes: Record<string, number>[] = [];
  for (const [i, doc] of docs.entries()) {
    const box = document.createElement("div"); host.append(box);
    let rootStart = 0, rootEnd = 0;
    const started = performance.now();
    flushSync(() => {
      if (trace) rootStart = performance.now(); const root = createRoot(box); if (trace) rootEnd = performance.now();
      root.render(<DocumentView doc={doc} slots={{ Code: HostCode }} />);
    });
    const reactEnd = trace ? performance.now() : 0;
    void host.offsetHeight;
    const ended = performance.now(); mount.push(ended - started);
    if (trace) phaseTimes.push({ reply: i, drawStart: started, rootStart, rootEnd, reactEnd, drawEnd: ended });
    await tick();
  }
  await new Promise(resolve => setTimeout(resolve, 300));
  return { drawMs: mount.reduce((a, b) => a + b, 0), mount, phaseTimes, libraryIntervals: trace ? (window as any).__dmIntervals : [], nodes: host.querySelectorAll("*").length, tables: host.querySelectorAll(".table-wrap").length, figures: host.querySelectorAll("figure").length };
};

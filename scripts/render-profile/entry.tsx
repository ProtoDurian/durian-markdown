import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { parse } from "../../src/index";
import { DocumentView } from "../../src/react/document";
import { text } from "./text";

function HostCode({ text }: { text: string }) { return <div className="host-code"><pre><code>{text}</code></pre></div>; }
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));
(window as any).__bench = async (trace = false) => {
  const texts = Array.from({ length: 120 }, (_, i) => text(i + 1));
  const docs = texts.map(value => parse(value, { frontMatter: false }));
  await tick();
  const host = document.getElementById("root")!, mount: number[] = [];
  for (const [i, doc] of docs.entries()) {
    const box = document.createElement("div"); host.append(box);
    const mark = (phase: string) => { if (trace) performance.mark(`dmperf.${i}.${phase}`); };
    const started = performance.now(); mark("draw.start"); mark("react.start");
    flushSync(() => {
      mark("root.start"); const root = createRoot(box); mark("root.end");
      root.render(<DocumentView doc={doc} slots={{ Code: HostCode }} />);
    });
    mark("react.end"); mark("force.start"); void host.offsetHeight; mark("force.end"); mark("draw.end");
    mount.push(performance.now() - started); await tick();
  }
  await new Promise(resolve => setTimeout(resolve, 300));
  return { drawMs: mount.reduce((a, b) => a + b, 0), mount, nodes: host.querySelectorAll("*").length, tables: host.querySelectorAll(".table-wrap").length, figures: host.querySelectorAll("figure").length };
};

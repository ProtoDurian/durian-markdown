import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useTableMore } from "../../src/react/table-more";

const reads: Record<string, number> = {};
for (const name of ["clientWidth", "scrollWidth"] as const) {
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, name)!;
  Object.defineProperty(Element.prototype, name, { ...descriptor, get() {
    if (this.dataset?.tableId) reads[this.dataset.tableId] = (reads[this.dataset.tableId] ?? 0) + 1;
    return descriptor.get!.call(this);
  } });
}
function Table({ id }: { id: string }) {
  return <div className="table-wrap" data-table-id={id} style={{ width: 260 }}><table><tbody><tr>{[0, 1, 2].map(i => <td key={i}>LongUnbrokenTableCellValue{i}</td>)}</tr></tbody></table></div>;
}
function Fixture() {
  const root = useRef<HTMLDivElement>(null), [extra, setExtra] = useState(false);
  useTableMore(root, "↔ Swipe the table to see all of it");
  (window as any).__append = () => flushSync(() => setExtra(true));
  return <div className="dh-doc" ref={root}>
    <section><Table id="first" />{extra && <Table id="streamed" />}</section>
    <figure className="part" data-dh-part="terminal"><span className="dh-turn" data-wait="" /><section><Table id="sleeping" /></section></figure>
    <details><summary>More numbers</summary><section><Table id="closed" /></section></details>
    {Array.from({ length: 80 }, (_, i) => <section key={i} style={{ paddingTop: 400 }}><Table id={`far-${i}`} />{i === 79 && <p data-after-last-table="">Words after the table</p>}</section>)}
  </div>;
}
(window as any).__reads = reads;
(window as any).__mount = () => { const root = createRoot(document.getElementById("app")!); flushSync(() => root.render(<Fixture />)); (window as any).__unmount = () => root.unmount(); };

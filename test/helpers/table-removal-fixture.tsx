import React, { useRef } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useTableMore } from "../../src/react/table-more";

const observed = new Set<Element>(), observe = ResizeObserver.prototype.observe, unobserve = ResizeObserver.prototype.unobserve;
let sizeReads = 0;
for (const name of ["clientWidth", "scrollWidth"] as const) {
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, name)!;
  Object.defineProperty(Element.prototype, name, { ...descriptor, get() {
    if (this.classList?.contains("table-wrap")) sizeReads++;
    return descriptor.get!.call(this);
  } });
}
ResizeObserver.prototype.observe = function (target, options) { observed.add(target); return observe.call(this, target, options); };
ResizeObserver.prototype.unobserve = function (target) { observed.delete(target); return unobserve.call(this, target); };
function Fixture() {
  const root = useRef<HTMLDivElement>(null);
  useTableMore(root, "↔ Swipe the table to see all of it");
  return <div className="dh-doc" ref={root}><section id="left"><div className="table-wrap" style={{ width: 140 }}><table><tbody><tr><td>OneLongUnbrokenTableCell</td><td>AnotherLongUnbrokenTableCell</td></tr></tbody></table></div></section><section id="right" /></div>;
}
const root = createRoot(document.getElementById("app")!);
flushSync(() => root.render(<Fixture />));
(window as any).__unmount = () => root.unmount();
(window as any).__observed = observed;
(window as any).__sizeReads = () => sizeReads;

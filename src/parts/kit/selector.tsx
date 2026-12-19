import React, { useRef } from "react";
import { useRowMore } from "./view";

/** One choice set per row. Long sets scroll inside the part, with a fade only at an unread edge. */
export function SelectorRow({ as: Tag = "div", rowRef, children, onKeyDown, ...props }: React.HTMLAttributes<HTMLElement> & {
  as?: "div" | "span" | "ul" | "ol";
  rowRef?: React.RefObject<HTMLElement | null>;
}) {
  const own = useRef<HTMLElement>(null), ref = rowRef ?? own;
  useRowMore(ref, children);
  const Outer = Tag === "span" ? "span" : "div";
  return <Outer className="dh-selector-line"><Tag {...props} ref={ref as any} data-dh-selector="" tabIndex={props.tabIndex ?? 0} onKeyDown={e => {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.target !== e.currentTarget) return;
    const el = e.currentTarget;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { el.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * Math.max(80, el.clientWidth * .75) }); e.preventDefault(); e.stopPropagation(); }
    if (e.key === "Home" || e.key === "End") { el.scrollLeft = e.key === "Home" ? 0 : el.scrollWidth; e.preventDefault(); e.stopPropagation(); }
  }}>{children}</Tag></Outer>;
}

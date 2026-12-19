// Inline glossary and citation cards share one open card per document, including when two documents share a page.
const opened = new WeakMap<Element, () => void>();
const rootOf = (anchor: Element | null): Element | null => anchor?.closest(".dh-doc") ?? anchor;

export function openDocumentPopover(anchor: Element | null, close: () => void): void {
  const root = rootOf(anchor);
  if (!root) return;
  const previous = opened.get(root);
  if (previous && previous !== close) previous();
  opened.set(root, close);
}
export function forgetDocumentPopover(anchor: Element | null, close: () => void): void {
  const root = rootOf(anchor);
  if (root && opened.get(root) === close) opened.delete(root);
}
/** A gesture in a sibling document must not close this document's card or move its focus. */
export function inOtherDocument(anchor: Element | null, target: EventTarget | null): boolean {
  const other = (target as Element | null)?.closest?.(".dh-doc");
  return !!other && other !== rootOf(anchor);
}

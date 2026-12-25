import { expect, test } from "bun:test";
import { openDocumentPopover, forgetDocumentPopover, inOtherDocument } from "../../src/react/document-popover";

const anchor = (root: object) => ({ closest: () => root }) as unknown as Element;
test("opening a popover only closes its own document's previous popover", () => {
  const a = anchor({}), b = anchor({}), closed: string[] = [];
  const ca = () => { closed.push("a"); }, cb = () => { closed.push("b"); };
  openDocumentPopover(a, ca); openDocumentPopover(b, cb);
  expect(closed).toEqual([]);
  openDocumentPopover(a, () => {});
  expect(closed).toEqual(["a"]);
});
test("cleanup of an old popover cannot unregister a newer one", () => {
  const a = anchor({}), closed: string[] = [];
  const first = () => {}, second = () => { closed.push("second"); };
  openDocumentPopover(a, first); openDocumentPopover(a, second);
  forgetDocumentPopover(a, first); openDocumentPopover(a, () => {});
  expect(closed).toEqual(["second"]);
});
test("events from another document leave this document's popover alone", () => {
  const root = {}, a = anchor(root);
  expect(inOtherDocument(a, anchor(root))).toBe(false);
  expect(inOtherDocument(a, anchor({}))).toBe(true);
  expect(inOtherDocument(a, null)).toBe(false);
});

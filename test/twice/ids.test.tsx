import { expect, spyOn, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import * as ReactClient from "react-dom/client";
import { parse } from "../../src/index";
import { DhDocument } from "../../src/react";
import { corpus } from "./corpus";
import { hydrateDocument } from "../../src/react/hydrate";

export function duplicateIds(html: string): string[] {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
}

for (const c of corpus()) test(`${c.name}: two prefixed documents have unique server ids`, () => {
  const html = renderToString(<><DhDocument doc={parse(c.source, { ...c.options, idPrefix: "dh-o-" })} /><DhDocument doc={parse(c.source, { ...c.options, idPrefix: "dh-n-" })} /></>);
  expect(duplicateIds(html)).toEqual([]);
});

test("the same prefix is deliberately insufficient for two document instances", () => {
  const doc = parse("# Heading", { idPrefix: "same-" });
  expect(duplicateIds(renderToString(<><DhDocument doc={doc} /><DhDocument doc={doc} /></>))).toEqual(["same-heading"]);
});

test("hydrateDocument forwards the matching React identifier prefix and the host's recovery handler", () => {
  const hostError = () => {};
  const fakeRoot = { unmount() {} } as ReactClient.Root;
  const hydrate = spyOn(ReactClient, "hydrateRoot").mockReturnValue(fakeRoot);
  const element = { addEventListener() {}, removeEventListener() {} } as unknown as Element;
  try {
    const root = hydrateDocument(element, parse("# Title"), {}, { identifierPrefix: "old-ui-", onRecoverableError: hostError });
    expect(hydrate.mock.calls[0][2]?.identifierPrefix).toBe("old-ui-");
    expect(hydrate.mock.calls[0][2]?.onRecoverableError).toBe(hostError);
    root.unmount();
  } finally { hydrate.mockRestore(); }
});

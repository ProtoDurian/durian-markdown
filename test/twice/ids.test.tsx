import { expect, spyOn, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import * as ReactClient from "react-dom/client";
import { parse, type ParseOptions } from "../../src/index";
import { DhDocument } from "../../src/react";
import { corpus } from "./corpus";
import { hydrateDocument } from "../../src/react/hydrate";

export function duplicateIds(html: string): string[] {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
}

const pairHtml = (source: string, options?: ParseOptions) => renderToString(<><DhDocument doc={parse(source, { ...options, idPrefix: "dh-o-" })} /><DhDocument doc={parse(source, { ...options, idPrefix: "dh-n-" })} /></>);
/** a source in pieces: each part fence alone, and the text between them */
export const pieces = (src: string) => src.split(/^(```[a-z][\s\S]*?^```)$/m).map((s) => s.trim()).filter(Boolean);
/** 0.12.0 release review (CI on a slow runner went over 5 s here): the samples with many heavy parts are checked one piece at a time, the
 *  same two prefixed documents and the same check for each piece; then the document-prefixed ids of all the pieces together, as the whole
 *  document has them (an id comes from its part's words and the prefix, never from where the part is: only React's useId ids, which are
 *  unique within one render, differ between the whole and the pieces) */
const SPLIT = new Set(["chart-kinds", "class"]);
const label = (piece: string) => { const fence = /^```([\w-]+)/.exec(piece), kind = /kind:\s*([\w-]+)/.exec(piece); return fence ? fence[1] + (kind ? " " + kind[1] : "") : "text"; };

for (const c of corpus()) {
  if (!SPLIT.has(c.name)) {
    test(`${c.name}: two prefixed documents have unique server ids`, () => { expect(duplicateIds(pairHtml(c.source, c.options))).toEqual([]); });
    continue;
  }
  const ps = pieces(c.source), drawn: string[] = [];
  // the class engine's first load, apart from the checks below (they then run warm)
  if (c.name === "class") test("class: the class engine loads (a one-class diagram, drawn once)", () => { expect(renderToString(<DhDocument doc={parse("```class\nclass A\n```\n")} />)).toContain("<figure"); });
  ps.forEach((p, i) => test(`${c.name} ${i + 1}/${ps.length} (${label(p)}): two prefixed documents have unique server ids`, () => {
    const html = pairHtml(p, c.options); drawn.push(html);
    expect(duplicateIds(html)).toEqual([]);
  }));
  test(`${c.name}: no document-prefixed id repeats across its pieces`, () => {
    expect(drawn.length).toBe(ps.length);
    expect(duplicateIds(drawn.join("").replace(/\sid="(?!dh-[on]-)[^"]*"/g, ""))).toEqual([]);
  });
}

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

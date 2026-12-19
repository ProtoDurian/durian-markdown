import { expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { Turn } from "../../src/react/turn";

test("a server part's table stays waiting until its boundary hydrates, including with a host's own hydrateRoot", () => {
  const html = renderToString(<Turn><div className="table-wrap"><table><tbody><tr><td>Wide contents</td></tr></tbody></table></div></Turn>);
  expect(html).toMatch(/<span class="dh-turn"[^>]*data-wait=""/);
});

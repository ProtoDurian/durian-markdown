import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf } from "../../../src/engine/render/svg";

test("a lost message keeps its cross at rest, including a still render and reverse navigation", () => {
  const c = compile({ body: "layout: graph\nplain app: app\nplain cache: cache\napp -> cache\n@step Request\napp -x cache: request", line0: 1, fence: {}, roles: {}, format12: true });
  expect(c.problems).toEqual([]);
  const plan = c.plan(356), cam = cameraOf(c, plan, 1);
  for (const [from, t, still] of [[0, .85, false], [0, 1, false], [1, 1, false], [1, 1, true]] as const) {
    const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={from} to={1} t={t} cam={cam} still={still} />);
    expect(html).toContain('class="eng-lost');
  }
});

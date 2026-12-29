import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { mixed } from "../../test/text-gen.ts";
const oldDir = process.env.DMB_OLD;
const newDir = process.env.DMB_NEW;
if (!oldDir || !newDir)
  throw new Error("Set DMB_OLD and DMB_NEW to the prepared version worktrees");
const lanes = [
  { name: "0.6.2", dir: oldDir },
  { name: "0.13.0-A", dir: newDir },
  { name: "0.13.0-B", dir: newDir }
];
const profiles = [{ width: 1280, height: 800, slow: 1 }, { width: 390, height: 844, slow: 6 }];
const workloads = [
  { name: "120 replies", texts: Array.from({ length: 120 }, (_, i) => mixed(2048 + i % 4 * 512)) },
  { name: "100 KB document", texts: [mixed(100 * 1024)] }
];
const rounds = Number(process.env.REPS ?? 5);
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 20)
  throw new Error("REPS must be an integer from 1 through 20");
const quantile = (xs, p) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * p) - 1];
const rows = [];
const servers = lanes.map((lane) => {
  const js = readFileSync(`${lane.dir}/out/entry.js`);
  const css = readFileSync(`${lane.dir}/dist/styles.css`);
  console.log(JSON.stringify({ lane: lane.name, jsSha256: createHash("sha256").update(js).digest("hex"), cssSha256: createHash("sha256").update(css).digest("hex"), cssBytes: css.length }));
  return Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    switch (new URL(req.url).pathname) {
      case "/e.js":
        return new Response(js, { headers: { "content-type": "text/javascript" } });
      case "/s.css":
        return new Response(css, { headers: { "content-type": "text/css" } });
      case "/":
        return new Response('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/s.css"></head><body><div class="dh-doc-host" style="max-width:760px;margin:0 auto" id="root"></div><script type="module" src="/e.js"></script></body></html>', { headers: { "content-type": "text/html" } });
      default:
        return new Response("", { status: 404 });
    }
  } });
});
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--no-sandbox"] });
console.log(JSON.stringify({ browser: browser.version(), rounds, load: readFileSync("/proc/loadavg", "utf8").trim(), method: "original entry, same fixtures, 30 inherited custom-property restyles at unthrottled CPU; sequential contexts; nearest-rank p50/p90" }));
try {
  for (let round = 0;round < rounds; round++)
    for (const profile of profiles)
      for (const workload of workloads) {
        const order = round % 2 ? [2, 1, 0] : [0, 1, 2];
        for (const index of order) {
          const lane = lanes[index];
          const ctx = await browser.newContext({ viewport: { width: profile.width, height: profile.height }, deviceScaleFactor: 1, isMobile: profile.width < 500 });
          try {
            const page = await ctx.newPage();
            const errors = [];
            page.on("pageerror", (e) => errors.push(String(e)));
            const cdp = await ctx.newCDPSession(page);
            await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.slow });
            await cdp.send("Performance.enable");
            await page.goto(`http://127.0.0.1:${servers[index].port}/`);
            await page.waitForFunction(() => typeof window.__bench === "function");
            const out = await page.evaluate((texts) => window.__bench(texts), workload.texts);
            if (errors.length)
              throw Error(errors.join(`
`));
            await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
            const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
            const a = await metrics();
            await page.evaluate(() => {
              for (let i = 0;i < 30; i++) {
                document.getElementById("root").style.setProperty("--dmb-t", String(i));
                document.body.offsetHeight;
              }
            });
            const b = await metrics();
            const row = { round: round + 1, lane: lane.name, width: profile.width, slow: profile.slow, workload: workload.name, parseMs: out.parseMs, drawMs: out.mount.reduce((a, b) => a + b, 0), replyP50: quantile(out.mount, 0.5), replyP90: quantile(out.mount, 0.9), longTasks: out.longs.filter((x) => x > 50).length, nodes: out.nodes, restyleMs: (b.RecalcStyleDuration - a.RecalcStyleDuration) * 1000 / 30, load: readFileSync("/proc/loadavg", "utf8").trim() };
            row.sheetRules = await page.evaluate(() => {
              const count = rules => [...rules].reduce((sum, rule) => sum +
                (rule.cssRules && /^(CSSMediaRule|CSSSupportsRule|CSSContainerRule|CSSLayerBlockRule)$/.test(rule.constructor.name)
                  ? count(rule.cssRules) : 1), 0);
              return [...document.styleSheets].reduce((sum, sheet) => sum + count(sheet.cssRules), 0);
            });
            // Trace only a separate diagnostic after the last untraced timing.
            // Never mix tracing overhead into the draw/restyle timing columns.
            if (process.env.DMB_TRACE && round === rounds - 1 && workload.name === "120 replies") {
              await cdp.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline.invalidationTracking", transferMode: "ReturnAsStream" });
              await page.evaluate(() => {
                for (let i = 0; i < 3; i++) {
                  document.getElementById("root").style.setProperty("--dmb-trace", String(i));
                  document.body.offsetHeight;
                }
              });
              const complete = new Promise(resolve => cdp.once("Tracing.tracingComplete", resolve));
              await cdp.send("Tracing.end");
              const { stream } = await complete;
              let raw = "";
              for (;;) {
                const part = await cdp.send("IO.read", { handle: stream });
                raw += part.base64Encoded ? Buffer.from(part.data, "base64").toString() : part.data;
                if (part.eof) break;
              }
              await cdp.send("IO.close", { handle: stream });
              const events = JSON.parse(raw).traceEvents.filter(event => event.name === "UpdateLayoutTree" && event.ph === "X");
              const counts = events.map(event => event.args?.elementCount ?? event.args?.beginData?.elementCount).filter(Number.isFinite);
              row.trace = { recalculations: events.length, countedRecalculations: counts.length, restyledElements: counts.length ? counts.reduce((a, b) => a + b, 0) : null };
            }
            rows.push(row);
            writeFileSync(process.env.DMB_RAW ?? "baseline-raw.json", JSON.stringify(rows, null, 2) + `
`);
            console.log(JSON.stringify(row));
          } finally {
            await ctx.close();
          }
        }
      }
  const summary = [];
  for (const profile of profiles)
    for (const workload of workloads)
      for (const lane of lanes) {
        const samples = rows.filter((r) => r.width === profile.width && r.workload === workload.name && r.lane === lane.name);
        summary.push({ width: profile.width, workload: workload.name, lane: lane.name, runs: samples.length, ...Object.fromEntries(["drawMs", "restyleMs", "parseMs", "longTasks"].map((metric) => [metric, { p50: quantile(samples.map((r) => r[metric]), 0.5), p90: quantile(samples.map((r) => r[metric]), 0.9), min: Math.min(...samples.map((r) => r[metric])), max: Math.max(...samples.map((r) => r[metric])) }])) });
      }
  writeFileSync(process.env.DMB_SUMMARY ?? "baseline-summary.json", JSON.stringify(summary, null, 2) + `
`);
  console.log(JSON.stringify({ summary }));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const table = ["| Width | Workload | Lane | Runs | Draw p50 / p90 ms | Restyle p50 / p90 ms |", "| --- | --- | --- | ---: | ---: | ---: |", ...summary.map(row => `| ${row.width} | ${row.workload} | ${row.lane} | ${row.runs} | ${row.drawMs.p50.toFixed(1)} / ${row.drawMs.p90.toFixed(1)} | ${row.restyleMs.p50.toFixed(1)} / ${row.restyleMs.p90.toFixed(1)} |`)];
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, table.join("\n") + "\n\nRaw JSON includes DOM/rule counts and separate final-round restyled-element traces.\n");
  }
} finally {
  await browser.close();
  for (const server of servers)
    await server.stop(true);
}

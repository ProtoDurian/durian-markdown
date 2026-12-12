// The log's time= and zone= options (pass 19, B10): parsed, checked by doccheck and said in the LLM view.
import { describe, expect, test } from "bun:test";
import { parse, check } from "../../index";
const src = (attrs = "") => "# Page\n\n```log " + attrs + "\n2026-11-20T18:09:03Z info started\n2026-11-20T18:09:05Z error timeout\n```";
const log = (attrs = "") => { const b = parse(src(attrs)).blocks.find((x) => x.type === "log")!; if (b.type !== "log") throw Error("no log"); return b.data; };
const errors = (attrs: string) => check(parse(src(attrs))).filter((p) => p.level === "error").map((p) => p.message);

describe("log: time= and zone=", () => {
  test("defaults: times as written, zone local", () => { expect(log().time).toBe("as-written"); expect(log().zone).toBe("local"); expect(errors("")).toEqual([]); });
  test("every mode and zone word is accepted", () => {
    for (const t of ["as-written", "time", "datetime", "relative"]) expect(errors(`time=${t}`), t).toEqual([]);
    for (const z of ["local", "utc", "UTC", "Europe/Paris", "America/Los_Angeles"]) expect(errors(`zone=${z}`), z).toEqual([]);
    expect(log("zone=UTC").zone).toBe("utc"); expect(log("zone=Asia/Tokyo time=datetime")).toMatchObject({ zone: "Asia/Tokyo", time: "datetime" });
  });
  test("a bad mode or zone is refused with a plain message naming the key", () => {
    expect(errors("time=sometimes").some((m) => m.includes("time=") && m.includes("datetime"))).toBe(true);
    expect(errors("zone=Mars/Base").some((m) => m.includes("zone=") && m.includes("Europe/Paris"))).toBe(true);
    expect(errors("zone=../etc").length).toBe(1);
  });
  test("the LLM view says the display that was set, and keeps the lines as written", () => {
    const t = parse(src("time=datetime zone=Asia/Tokyo")).llm;
    expect(t).toContain("Times are shown as date and time in Asia/Tokyo (reader can change it)"); expect(t).toContain("2026-11-20T18:09:03Z info started");
    expect(parse(src("time=relative")).llm).toContain("counted from the first line");
    expect(parse(src()).llm).not.toContain("Times are shown");
  });
});

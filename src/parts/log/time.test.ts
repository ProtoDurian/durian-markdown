// The log's time display (pass 19, B10): modes, zones, and the words a page may use.
import { describe, expect, test } from "bun:test";
import { firstStamp, readStamp, showTime, timeFacts, validZone, zoneName } from "./time";

describe("log time: reading a stamp", () => {
  test("a full stamp with Z, an offset, no zone mark, a space, a comma fraction and an epoch number all read", () => {
    expect(readStamp("2026-11-20T10:00:00Z")?.ms).toBe(Date.UTC(2026, 10, 20, 10));
    expect(readStamp("2026-11-20T10:00:00+02:00")?.ms).toBe(Date.UTC(2026, 10, 20, 8));
    expect(readStamp("2026-11-20 10:00:00")?.ms).toBe(Date.UTC(2026, 10, 20, 10));   // no zone mark: UTC
    expect(readStamp("2026-11-20 10:00:00,250")?.frac).toBe(3);
    expect(readStamp("1795255200")?.ms).toBe(1795255200000);
    expect(readStamp("1795255200123")?.ms).toBe(1795255200123);
  });
  test("a bare clock has no date; nonsense and empty read as nothing", () => {
    expect(readStamp("10:09:03")?.kind).toBe("clock");
    expect(readStamp("tomorrow")).toBeNull(); expect(readStamp(null)).toBeNull(); expect(readStamp("")).toBeNull();
  });
});

describe("log time: showing a time", () => {
  const t = "2026-11-20T18:09:03Z";
  test("as written leaves the text alone", () => { expect(showTime(t, "as-written", "UTC", null)).toBe(t); });
  test("time only and date and time, in UTC and in a named zone", () => {
    expect(showTime(t, "time", "utc", null)).toBe("18:09:03");
    expect(showTime(t, "datetime", "utc", null)).toBe("2026-11-20 18:09:03");
    expect(showTime(t, "time", "America/Los_Angeles", null)).toBe("10:09:03");
    expect(showTime(t, "datetime", "Asia/Kolkata", null)).toBe("2026-11-20 23:39:03");
  });
  test("a zone moves the date too, and summer time is followed", () => {
    expect(showTime("2026-11-20T23:30:00Z", "datetime", "Asia/Tokyo", null)).toBe("2026-11-21 08:30:00");
    expect(showTime("2026-07-01T12:00:00Z", "time", "Europe/Paris", null)).toBe("14:00:00");
    expect(showTime("2026-12-01T12:00:00Z", "time", "Europe/Paris", null)).toBe("13:00:00");
  });
  test("a fraction the log wrote is kept, to the milliseconds", () => {
    expect(showTime("2026-11-20T18:09:03.250Z", "time", "utc", null)).toBe("18:09:03.250");
    expect(showTime("2026-11-20T18:09:03.5Z", "datetime", "utc", null)).toBe("2026-11-20 18:09:03.5");
  });
  test("from the first line counts seconds, sign included", () => {
    const t0 = firstStamp(["2026-11-20T18:00:00Z"]);
    expect(showTime("2026-11-20T18:00:01.5Z", "relative", "utc", t0)).toBe("+1.50s");
    expect(showTime("2026-11-20T18:01:00Z", "relative", "utc", t0)).toBe("+60.0s");
    expect(showTime("2026-11-20T17:59:59Z", "relative", "utc", t0)).toBe("-1.00s");
  });
  test("a bare clock is written as it is in the zone modes, and counted in the relative mode", () => {
    const t0 = firstStamp(["10:00:00", "10:00:02"]);
    expect(showTime("10:00:02", "datetime", "Asia/Tokyo", t0)).toBe("10:00:02");
    expect(showTime("10:00:02", "relative", "utc", t0)).toBe("+2.00s");
  });
  test("a time that is not a time stays as written in every mode", () => {
    for (const m of ["time", "datetime", "relative"] as const) expect(showTime("soon", m, "utc", null)).toBe("soon");
  });
  test("an unknown zone cannot break a line: the text stays", () => { expect(showTime("2026-11-20T18:09:03Z", "time", "Not/AZone", null)).toBe("2026-11-20T18:09:03Z"); });
});

describe("log time: zones and facts", () => {
  test("local, utc in any case and real names are valid; nonsense and odd input are not", () => {
    for (const z of ["local", "utc", "UTC", "Europe/Paris", "America/Argentina/Buenos_Aires"]) expect(validZone(z), z).toBe(true);
    for (const z of ["", "Mars/Base", "../etc", "a b", "x".repeat(100), "'; drop"]) expect(validZone(z), z).toBe(false);
  });
  test("zoneName says UTC for utc and the reader's zone for local", () => {
    expect(zoneName("utc", "X/Y")).toBe("UTC"); expect(zoneName("local", "Europe/Paris")).toBe("Europe/Paris"); expect(zoneName("Asia/Tokyo", "Europe/Paris")).toBe("Asia/Tokyo");
  });
  test("a log with dates can move zones; a log with clocks only can be counted but not moved", () => {
    expect(timeFacts(["2026-11-20T10:00:00Z", null])).toEqual({ dated: true, counted: true });
    expect(timeFacts(["10:00:00"])).toEqual({ dated: false, counted: true });
    expect(timeFacts([null, "x"])).toEqual({ dated: false, counted: false });
  });
});

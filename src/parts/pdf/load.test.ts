import { expect, test } from "bun:test";
import { pdfBytes } from "./load";

test("a dropped fetch is tried once more and its bytes are returned", async () => {
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = (async () => { if (++calls === 1) throw new TypeError("Failed to fetch"); return new Response("PDF"); }) as unknown as typeof fetch;
  try {
    expect(new TextDecoder().decode(await pdfBytes("/sample.pdf", 100, new AbortController().signal))).toBe("PDF");
    expect(calls).toBe(2);
  } finally { globalThis.fetch = original; }
});
test("the byte cap is not retried; leaving the page aborts the delayed retry", async () => {
  const original = globalThis.fetch; let calls = 0;
  try {
    globalThis.fetch = (async () => { calls++; return new Response("too large", { headers: { "Content-Length": "9" } }); }) as unknown as typeof fetch;
    await expect(pdfBytes("/sample.pdf", 3, new AbortController().signal)).rejects.toThrow("byte cap");
    expect(calls).toBe(1);
    calls = 0; const ac = new AbortController();
    globalThis.fetch = (async () => { calls++; throw new TypeError("Load failed"); }) as unknown as typeof fetch;
    const bytes = pdfBytes("/sample.pdf", 100, ac.signal); await Bun.sleep(20); ac.abort(new DOMException("Left the page", "AbortError"));
    await expect(bytes).rejects.toThrow(); expect(calls).toBe(1);
  } finally { globalThis.fetch = original; }
});

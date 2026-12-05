import { mediaBytes, type MediaVia } from "../downloads/media-fetch";

/** A dropped phone connection gets one more try. Refusals, caps and a bad PDF are not network failures. */
export async function pdfBytes(url: string, cap: number, signal: AbortSignal, via?: MediaVia): Promise<Uint8Array<ArrayBuffer>> {
  try { return await mediaBytes(url, cap, signal, via); }
  catch (e) {
    if (signal.aborted || !(e instanceof TypeError || (e instanceof Error && /^HTTP (?:408|429|5\d\d)$/.test(e.message)))) throw e;
    await new Promise<void>((resolve, reject) => {
      const abort = () => { clearTimeout(timer); reject(signal.reason ?? new DOMException("Aborted", "AbortError")); };
      const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, 600);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
    });
    return mediaBytes(url, cap, signal, via);
  }
}

// Narration (format version 12, SPEC 4.2): which steps of a page are read aloud, with what words and what voice, and the
// cache key of each spoken line. Pure: no audio is made here (src/node/narrate.ts makes it at BUILD time, with Kokoro) and
// nothing here runs in a reader's browser except the manifest's shape and `partKey`, which the player shares.
//
//   ```animation narrate            the part is read aloud (the caption of each step)
//   ```animation narrate=off        this part is not (on a page whose front matter says narrate: true)
//   ```animation narrate voice=bf_emma
//   front matter:  narrate: true    every stepped part of the page   voice: af_heart   the page's voice
import type { Block, Document } from "../types";
import { tryEngine } from "../engine/bridge";
import { plain } from "./inline";
import { sceneStart, withStart, type SceneSteps, type StartFrame } from "./start";

/** the 28 English voices of kokoro-js 1.2.1 (American 20, British 8) */
export const NARRATE_VOICES = [
  "af_heart", "af_alloy", "af_aoede", "af_bella", "af_jessica", "af_kore", "af_nicole", "af_nova", "af_river", "af_sarah", "af_sky",
  "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam", "am_michael", "am_onyx", "am_puck", "am_santa",
  "bf_alice", "bf_emma", "bf_isabella", "bf_lily",
  "bm_daniel", "bm_fable", "bm_george", "bm_lewis",
] as const;
export const DEFAULT_VOICE = "af_heart";
/** the parts that read their steps aloud (wave 1: the three step players) */
export const NARRATE_PARTS = ["animation", "state", "class", "er", "sequence"] as const;
export const NARRATE_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";

/** one line to read: step is the frame, 0-based (0 = the start) */
export interface NarrationItem { part: string; step: number; text: string; voice: string }
export { partKey, type NarrationEntry, type NarrationManifest } from "./narration-part";
import { partKey } from "./narration-part";

const OFF = ["off", "false", "no", "0"];
/** does the fence word or front matter value switch narration on? undefined = not said */
function wanted(v: unknown): boolean | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  const s = String(v).trim().toLowerCase();
  return !OFF.includes(s);
}
/** is narration asked for this part: its fence first, then the page's front matter, then the build (all: every stepped part) */
export function narrateAsked(attrs: Record<string, string> | undefined, fm: Record<string, unknown> | null | undefined, all = false): boolean {
  const own = wanted(attrs?.narrate);
  if (own !== undefined) return own;
  return wanted(fm?.narrate) ?? all;
}
/** the voice of a part: its fence, then the page's front matter, then af_heart */
export function voiceOf(attrs: Record<string, string> | undefined, fm: Record<string, unknown> | null | undefined): string {
  const v = attrs?.voice ?? (typeof fm?.voice === "string" ? fm.voice : undefined);
  return (v ?? DEFAULT_VOICE).trim();
}

/** a caption as the words a voice says: marks dropped, spaces collapsed, closed with a full stop */
export function spoken(s: string): string {
  const t = plain(s).replace(/\s+/g, " ").trim();
  return t && !/[.!?…:;]$/.test(t) ? `${t}.` : t;
}

/** a scene part's lines: a start with no words of its author says nothing */
const startLines = (a: SceneSteps): string[] => { const f = sceneStart(a); return withStart(a).steps.map((s, k) => (k === 0 && f.own && !f.said ? "" : spoken(s.title))); };
/** the lines of each frame of a part, in order: the start first when it is a frame of its own (core/start.ts), then each step (empty when the part has no player or its source is not drawn) */
function stepLines(b: Block): string[] {
  if (b.type === "animation") {
    const t = tryEngine(b);
    if (t.c) {
      // a step's short name before the colon ("Queue: ...") is shown, never spoken; the voice says the sentence (a step that has only a name says that)
      // (the player's story: the start is its first step; one with no words of its author says nothing)
      return t.c.model.steps.map((s, k) => (k === 0 && t.c!.start.own && !t.c!.start.said ? "" : spoken(s.caption || s.title || "")));
    }
    return (b.stage ? b.anim.steps.map((s) => spoken(s.title)) : startLines(b.anim)); // the frozen composed stage has no start frame
  }
  if (b.type === "state" || b.type === "class" || b.type === "er") return b.refused?.length ? [] : startLines(b.anim);
  if (b.type === "sequence") { const d = (b as { data?: { steps?: { title: string }[]; first?: StartFrame } }).data; return [...(d?.first?.own ? [d.first.said ? spoken(d.first.words) : ""] : []), ...(d?.steps ?? []).map((s) => spoken(s.title))]; }
  return [];
}

/**
 * Every step to read aloud on a page, in page order. A part is narrated when its fence says `narrate` (or the page's front
 * matter says `narrate: true` and the fence does not say `narrate=off`). A part with fewer than two steps has no player, a
 * static part has none either, and neither is read. `all: true` (a build's default) reads every stepped part that does not say narrate=off.
 */
export function collectNarration(doc: Pick<Document, "blocks" | "frontMatter">, o: { all?: boolean } = {}): NarrationItem[] {
  const out: NarrationItem[] = [];
  const fm = doc.frontMatter ?? null;
  const walk = (blocks: Block[]) => {
    for (const b of blocks) {
      if (b.type === "tabs" || b.type === "accordion") { for (const it of b.items) walk(it.body); continue; }
      if (b.type === "columns") { for (const it of b.items) walk(it.body); continue; }
      if (b.type === "human") { walk(b.body); continue; }
      if (b.type === "reference") { if (b.blocks) walk(b.blocks); continue; }
      if (!(NARRATE_PARTS as readonly string[]).includes(b.type)) continue;
      const attrs = (b as { attrs?: Record<string, string> }).attrs;
      if (!narrateAsked(attrs, fm, o.all) || attrs?.static !== undefined) continue;
      const lines = stepLines(b), voice = voiceOf(attrs, fm), part = partKey(b as { id: string | null; type: string; line: number });
      if (lines.length < 2) continue;
      lines.forEach((text, step) => { if (text) out.push({ part, step, text, voice }); });
    }
  };
  walk(doc.blocks);
  return out;
}

// ---------------------------------------------------------------- the cache key
/** what a spoken line depends on: change any of it and the line is made again */
export interface NarrationKeyInput { text: string; voice: string; model: string; dtype: string; version: string; speed: number }
/** the text hashed for a key: one line per field, so no two inputs share it */
export const narrationKeyText = (i: NarrationKeyInput): string => [i.text, i.voice, i.model, i.dtype, i.version, String(i.speed)].join("\u0000");
/** the file stem of a spoken line (the first 96 bits of sha256, in hex) */
export const narrationKey = (i: NarrationKeyInput): string => sha256Hex(narrationKeyText(i)).slice(0, 24);

// a small synchronous SHA-256 (the core is pure and runs where node:crypto is not)
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
export function sha256Hex(text: string): string {
  const msg = new TextEncoder().encode(text), len = msg.length;
  const total = (((len + 9 + 63) >> 6) << 6), buf = new Uint8Array(total);
  buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor((len * 8) / 0x100000000)); dv.setUint32(total - 4, (len * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g), t1 = (hh + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + mj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return [...h].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

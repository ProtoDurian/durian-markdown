// durian-markdown/narrate: Kokoro narration made at BUILD time (format version 12, SPEC 4.2). Node only; never shipped to
// readers. A page's narrated steps (collectNarration in the core) are turned into one small audio file each: Opus 32 kbps
// with an MP3 fallback, named by the hash of what they say (words, voice, model, dtype, kokoro-js version, speed), so an
// unchanged caption is never made twice and the same caption in two places is one file.
//
//   import { parse } from "durian-markdown";
//   import { narrate } from "durian-markdown/narrate";
//   const doc = parse(text, { path: "docs/learn.dh.md" });
//   const { manifest, missing, warnings } = await narrate(doc, { outDir: "public/narration", urlBase: "/narration/" });
//   <DocumentView doc={doc} narration={manifest} ... />
//
// kokoro-js (and its eSpeak NG based phonemizer, GPL-3.0) is an OPTIONAL peer of this package: it is imported only when a
// line is missing from outDir, in a child `node` process, and is never part of a reader's bundle. Without it, narrate()
// still returns the lines already in outDir (so a CI build that has the committed audio but not the 326 MB model works),
// and says once what is missing. Run the same call on a dev box that has kokoro-js to make the files, then commit them.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Document } from "../types";
import {
  DEFAULT_VOICE, NARRATE_MODEL, NARRATE_VOICES, collectNarration, narrationKey,
  type NarrationEntry, type NarrationItem, type NarrationManifest,
} from "../core/narration";

export { collectNarration, narrationKey, NARRATE_VOICES, DEFAULT_VOICE, type NarrationItem, type NarrationManifest, type NarrationEntry };

/** the kokoro-js release the keys are made for (the peer range of this package); a different release makes new keys */
export const KOKORO_JS_VERSION = "1.2.1";
/** the model's precision; fp32 is the reference and five times faster than q8 on a CPU */
export const NARRATE_DTYPE = "fp32";

/** one line to make */
export interface NarrateJob { key: string; text: string; voice: string }
/** What makes the files. The default one runs kokoro-js in a child node process and ffmpeg; a test passes its own. */
export interface NarrateBackend {
  /** null when the backend can make files; else the reason it cannot (said once) */
  ready(): Promise<string | null>;
  /** make <outDir>/<key>.ogg, <key>.mp3 and <key>.json ({ ms }) for each job */
  make(jobs: NarrateJob[], io: { outDir: string; work: string }): Promise<void>;
}
export interface NarrateOptions {
  /** where the audio files are (and are made): <outDir>/<key>.ogg */
  outDir: string;
  /** the address of outDir as a page reaches it; entries are `${urlBase}${key}.ogg` (default "narration/") */
  urlBase?: string;
  /** the model's download cache (default: DH_KOKORO_CACHE, else a folder in the system temp) */
  cacheDir?: string;
  /** read every stepped part aloud, unless its fence or its page says `narrate=off` (default false: only the parts that say `narrate`) */
  all?: boolean;
  /** the voice of a step that names none (default af_heart) */
  voice?: string;
  /** how fast the voice speaks, 1 = Kokoro's own (default 1) */
  speed?: number;
  /** the ffmpeg binary (default: DH_FFMPEG, else ffmpeg on the PATH) */
  ffmpeg?: string;
  /** the folder kokoro-js is installed under (default: the working directory) */
  resolveFrom?: string;
  /** never make anything: only report what is cached and what is missing (a CI build) */
  checkOnly?: boolean;
  /** replaces kokoro-js and ffmpeg (tests) */
  backend?: NarrateBackend;
  /** where progress lines go (default: nothing) */
  log?: (line: string) => void;
}
export interface NarrateResult {
  manifest: NarrationManifest;
  /** lines made now */
  made: number;
  /** lines already in outDir */
  cached: number;
  /** narrated steps with no file (kokoro-js missing, or checkOnly) */
  missing: NarrationItem[];
  warnings: string[];
}

const keyOf = (text: string, voice: string, speed: number) => narrationKey({ text, voice, model: NARRATE_MODEL, dtype: NARRATE_DTYPE, version: KOKORO_JS_VERSION, speed });

/** the milliseconds a made line lasts, from its sidecar; null when the line is not (fully) there */
function readMs(outDir: string, key: string): number | null {
  const ogg = join(outDir, `${key}.ogg`), mp3 = join(outDir, `${key}.mp3`), meta = join(outDir, `${key}.json`);
  if (!existsSync(ogg) || !existsSync(mp3) || !existsSync(meta)) return null;
  try { const ms = (JSON.parse(readFileSync(meta, "utf8")) as { ms?: unknown }).ms; return typeof ms === "number" && ms > 0 ? ms : null; } catch { return null; }
}

/**
 * Make (or find) the audio of every narrated step of one or more pages and return the manifest the players read.
 * Items for several pages may be passed as an array of NarrationItem; a Document is collected first.
 */
export async function narrate(input: Pick<Document, "blocks" | "frontMatter"> | readonly NarrationItem[], o: NarrateOptions): Promise<NarrateResult> {
  const items = Array.isArray(input) ? (input as readonly NarrationItem[]) : collectNarration(input as Pick<Document, "blocks" | "frontMatter">, { all: o.all });
  const outDir = resolve(o.outDir), base = o.urlBase ?? "narration/", speed = o.speed ?? 1, log = o.log ?? (() => {});
  const fallback = o.voice ?? DEFAULT_VOICE;
  const warnings: string[] = [], manifest: NarrationManifest = {}, missing: NarrationItem[] = [];
  const voices = NARRATE_VOICES as readonly string[];
  for (const v of new Set([fallback, ...items.map((i) => i.voice)])) if (!voices.includes(v)) throw new Error(`narrate: "${v}" is not a voice; the voices are ${voices.join(", ")}`);

  // one job per key
  const keyed = items.map((it) => ({ it, key: keyOf(it.text, it.voice || fallback, speed) }));
  const jobs = new Map<string, NarrateJob>();
  for (const { it, key } of keyed) if (readMs(outDir, key) === null && !jobs.has(key)) jobs.set(key, { key, text: it.text, voice: it.voice || fallback });
  const total = new Set(keyed.map((k) => k.key)).size, cached = total - jobs.size;
  let made = 0;
  if (jobs.size && !o.checkOnly) {
    const backend = o.backend ?? kokoroBackend(o);
    const why = await backend.ready();
    if (why) warnings.push(`narration: ${jobs.size} line${jobs.size === 1 ? "" : "s"} not made: ${why}`);
    else {
      mkdirSync(outDir, { recursive: true });
      const work = mkdtempSync(join(outDir, ".work-"));
      try {
        log(`narrate: making ${jobs.size} line${jobs.size === 1 ? "" : "s"} (${cached} cached)`);
        await backend.make([...jobs.values()], { outDir, work });
        made = jobs.size;
      } finally { rmSync(join(work), { recursive: true, force: true }); }
    }
  } else if (jobs.size) warnings.push(`narration: ${jobs.size} line${jobs.size === 1 ? "" : "s"} have no audio file in ${outDir}`);

  for (const { it, key } of keyed) {
    const ms = readMs(outDir, key);
    const slot = (manifest[it.part] ??= []);
    while (slot.length <= it.step) slot.push(null);
    if (ms === null) { missing.push(it); continue; }
    slot[it.step] = { src: `${base}${key}.ogg`, alt: `${base}${key}.mp3`, ms };
  }
  // a part with no audio at all has no speaker button
  for (const k of Object.keys(manifest)) if (manifest[k].every((e) => e === null)) delete manifest[k];
  return { manifest, made: made, cached, missing, warnings };
}

// ---------------------------------------------------------------- the default backend: kokoro-js in node, ffmpeg
// kokoro-js runs in a child `node` (onnxruntime-node is a node addon: the same file works whatever runtime the build uses).
// The script reads its jobs from a file and writes <key>.wav and a line `key ms` per job to stdout.
const WORKER = `
import { readFileSync } from "node:fs";
const [jobsFile, cache, dtype, speed, model, work] = process.argv.slice(1);
const jobs = JSON.parse(readFileSync(jobsFile, "utf8"));
const { KokoroTTS } = await import("kokoro-js");
try { const { env } = await import("@huggingface/transformers"); if (cache) env.cacheDir = cache; } catch {}
const tts = await KokoroTTS.from_pretrained(model, { dtype, device: "cpu" });
for (const j of jobs) {
  const audio = await tts.generate(j.text, { voice: j.voice, speed: Number(speed) });
  await audio.save(work + "/" + j.key + ".wav");
  process.stdout.write(j.key + " " + Math.round((audio.audio.length / audio.sampling_rate) * 1000) + "\\n");
}
`;

function run(cmd: string, args: string[], cwd: string, onLine?: (l: string) => void, env?: Record<string, string | undefined>): Promise<{ code: number; err: string }> {
  return new Promise((res) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let err = "", buf = "";
    p.stdout.on("data", (d: Buffer) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { onLine?.(buf.slice(0, i)); buf = buf.slice(i + 1); } });
    p.stderr.on("data", (d: Buffer) => { err = (err + d).slice(-4000); });
    p.on("error", (e) => res({ code: 127, err: String(e) }));
    p.on("close", (code) => res({ code: code ?? 1, err }));
  });
}

/** the node binary: this process when it is node, else the one on the PATH (a bun build) */
const nodeBin = () => (/(^|[\\/])node(\.exe)?$/.test(process.execPath) ? process.execPath : "node");

function kokoroBackend(o: NarrateOptions): NarrateBackend {
  const from = resolve(o.resolveFrom ?? process.cwd()), ffmpeg = o.ffmpeg ?? process.env.DH_FFMPEG ?? "ffmpeg";
  const cache = o.cacheDir ?? process.env.DH_KOKORO_CACHE ?? join(tmpdir(), "dh-kokoro");
  const speed = o.speed ?? 1, log = o.log ?? (() => {});
  return {
    async ready() {
      const f = await run(ffmpeg, ["-version"], from);
      if (f.code !== 0) return `ffmpeg was not found (${ffmpeg}); set DH_FFMPEG or install it`;
      const k = await run(nodeBin(), ["--input-type=module", "-e", `try { await import("kokoro-js"); } catch { process.exit(3); }`], from);
      if (k.code === 3 || k.code === 127) return `kokoro-js is not installed under ${from} (it is an optional build-time peer: add kokoro-js@${KOKORO_JS_VERSION} on the machine that makes the audio)`;
      return null;
    },
    async make(jobs, { outDir, work }) {
      const file = join(work, "jobs.json");
      writeFileSync(file, JSON.stringify(jobs));
      const ms = new Map<string, number>();
      mkdirSync(cache, { recursive: true });
      const r = await run(nodeBin(), ["--input-type=module", "-e", WORKER, file, cache, NARRATE_DTYPE, String(speed), NARRATE_MODEL, work], from, (l) => {
        const [k, n] = l.split(" "); if (k && Number(n) > 0) { ms.set(k, Number(n)); log(`narrate: made ${ms.size}/${jobs.length}`); }
      });
      if (r.code !== 0 || ms.size !== jobs.length) throw new Error(`narrate: kokoro-js failed (exit ${r.code}, ${ms.size} of ${jobs.length} lines made): ${r.err.trim().split("\n").slice(-3).join(" | ")}`);
      for (const j of jobs) {
        const wav = join(work, `${j.key}.wav`);
        const enc = async (out: string, codec: string, rate: string) => {
          const e = await run(ffmpeg, ["-v", "error", "-y", "-i", wav, "-ac", "1", "-c:a", codec, "-b:a", rate, join(work, out)], from);
          if (e.code !== 0) throw new Error(`narrate: ffmpeg failed on ${j.key}: ${e.err.trim()}`);
        };
        await enc(`${j.key}.ogg`, "libopus", "32k");
        await enc(`${j.key}.mp3`, "libmp3lame", "48k");
        writeFileSync(join(work, `${j.key}.json`), JSON.stringify({ ms: ms.get(j.key), voice: j.voice, text: j.text }) + "\n");
        // the sidecar goes last: a line counts as made only when all three files are there
        for (const ext of ["ogg", "mp3", "json"]) renameSync(join(work, `${j.key}.${ext}`), join(outDir, `${j.key}.${ext}`));
        rmSync(wav, { force: true });
      }
    },
  };
}

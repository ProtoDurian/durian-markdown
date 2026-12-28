#!/usr/bin/env bun
// dh-narrate: make the audio of the narrated steps of some pages (format version 12, SPEC 4.2).
//   dh-narrate <file or folder>... --out <audio folder> [--url-base narration/] [--voice af_heart] [--speed 1] [--all] [--from <folder with kokoro-js>] [--ffmpeg <path>] [--cache <model folder>] [--check]
// --all reads every stepped part aloud, unless its fence or its page says narrate=off. Prints how many lines were cached and how many were made. --check makes nothing and exits 1 when a narrated step has no
// file (the build check of a CI that has the committed audio but not the model). Exit 2: a page that does not parse.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "../document";
import { collectNarration, NARRATE_VOICES, type NarrationItem } from "../core/narration";
import { narrate } from "./narrate";

const USAGE = "usage: dh-narrate <file or folder>... --out <audio folder> [--url-base narration/] [--voice af_heart] [--speed 1] [--all] [--from <folder with kokoro-js>] [--ffmpeg <path>] [--cache <model folder>] [--check]";

function pages(path: string, out: string[]) {
  const st = statSync(path);
  if (st.isDirectory()) { for (const n of readdirSync(path).sort()) if (n !== "node_modules" && !n.startsWith(".")) pages(join(path, n), out); }
  else if (/\.md$/.test(path)) out.push(path);
}

export async function main(argv: string[], io: { out: (s: string) => void; err: (s: string) => void } = { out: (s) => console.log(s), err: (s) => console.error(s) }): Promise<number> {
  const paths: string[] = []; const opt: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--check") opt.check = true;
    else if (a === "--all") opt.all = true;
    else if (a === "--out" || a === "--url-base" || a === "--voice" || a === "--speed" || a === "--from" || a === "--ffmpeg" || a === "--cache") opt[a.slice(2)] = argv[++i] ?? "";
    else if (a.startsWith("--")) { io.err(`unknown option ${a}\n${USAGE}`); return 2; }
    else paths.push(a);
  }
  if (!paths.length || typeof opt.out !== "string" || !opt.out) { io.err(USAGE); return 2; }
  if (opt.voice && !(NARRATE_VOICES as readonly string[]).includes(String(opt.voice))) { io.err(`"${opt.voice}" is not a voice; the voices are ${NARRATE_VOICES.join(", ")}`); return 2; }
  const files: string[] = []; for (const p of paths) pages(resolve(p), files);
  const items: NarrationItem[] = [];
  for (const f of files) {
    try {
      const doc = parse(readFileSync(f, "utf8"), { path: f });
      for (const it of collectNarration(doc, { all: !!opt.all })) items.push({ ...it, part: `${f}#${it.part}` });
    } catch (e) { io.err(`${f}: ${e instanceof Error ? e.message : e}`); return 2; }
  }
  const r = await narrate(items, { outDir: String(opt.out), urlBase: typeof opt["url-base"] === "string" ? String(opt["url-base"]) : undefined, voice: opt.voice ? String(opt.voice) : undefined, speed: opt.speed ? Number(opt.speed) : undefined, resolveFrom: opt.from ? String(opt.from) : undefined, ffmpeg: opt.ffmpeg ? String(opt.ffmpeg) : undefined, cacheDir: opt.cache ? String(opt.cache) : undefined, checkOnly: !!opt.check, log: io.out });
  for (const w of r.warnings) io.err(`warning: ${w}`);
  io.out(`narrate: ${items.length} steps in ${files.length} page${files.length === 1 ? "" : "s"}: ${r.cached} lines cached, ${r.made} made, ${r.missing.length} steps with no audio`);
  return r.missing.length ? 1 : 0;
}
if (import.meta.main) process.exit(await main(process.argv.slice(2)));

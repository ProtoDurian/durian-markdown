// The start frame of a stepped part (format version 14, SPEC 4). A stepped part has one frame more than it has movements:
// frame 0 is the starting point (the setup, nothing has moved yet), and each @step is the movement from the frame before to
// its own. The words of frame 0 are the author's `@start <words>` line; without one, a neutral line. One rule decides whether
// a part has a frame of its own for the start, and every reader of it (the players, narration, static, the document diff,
// doccheck) asks here. Pure.

/** the parts whose steps are movements, so they have a start frame */
export const START_PARTS: readonly string[] = ["animation", "state", "class", "er", "sequence"];
/** an author's `@start <words>` line: its words and its line on the page */
export interface StartLine { words: string; line: number }
/** the frame before the first movement. own: it is a frame of its own (false: the first step moves nothing, so that step is
 *  the start). words: what it says. said: the author wrote it (@start) */
export interface StartFrame { own: boolean; words: string; said: boolean; line?: number }

const START_RE = /^@start\b(?=(\s*))\1(.*)$/;
/** a setup text without its @start line (left blank, so every other line keeps its number); a second @start stays in the text and is refused there */
export function takeStart(head: string, base: number): { head: string; start: StartLine | null } {
  if (!head.includes("@start")) return { head, start: null };
  const lines = head.split("\n");
  const k = lines.findIndex((l) => START_RE.test(l));
  if (k < 0) return { head, start: null };
  const words = START_RE.exec(lines[k])![2].trim();
  lines[k] = "";
  return { head: lines.join("\n"), start: { words, line: base + k } };
}
/** the setup text with its @start line put back (the engine reads a part as text) */
export function putStart(head: string, start: StartLine | null | undefined, base: number): string {
  if (!start) return head;
  const lines = head.split("\n"), k = start.line - base;
  if (k >= 0 && k < lines.length && !lines[k].trim()) lines[k] = `@start ${start.words}`; else lines.unshift(`@start ${start.words}`);
  return lines.join("\n");
}

/** the start's line in the LLM view: only the words an author wrote (an old page reads letter for letter as before) */
export const startLine = (s: StartLine | null | undefined): string => (s?.words ? `Start: ${s.words}` : "");

/** the neutral line of a start nobody wrote words for: from the part's title, else "The starting point." */
export function startWords(title: string | null | undefined, point = "The starting point"): string {
  const t = (title ?? "").trim().replace(/[.:!?…]+$/, "").trim();
  return t ? `${t}: ${point.charAt(0).toLowerCase()}${point.slice(1)}.` : `${point}.`;
}
/** does a step say anything beside its caption (a blank line and a comment say nothing) */
export const stepSays = (raw: string): boolean => raw.split("\n").some((l) => { const t = l.trim(); return t !== "" && !t.startsWith("//"); });
/** the rule. shows: the setup puts something on the stage. moves: the first step says something beside its caption */
export function startFrame(a: { start: StartLine | null | undefined; title: string | null | undefined; steps: number; shows: boolean; moves: boolean }): StartFrame {
  if (a.steps < 1) return { own: false, words: "", said: false };
  if (a.start) return { own: true, words: a.start.words || startWords(a.title), said: !!a.start.words, line: a.start.line };
  return { own: a.shows && a.moves, words: startWords(a.title), said: false };
}

/** does Play read the first frame before it moves? Yes when an author wrote its words: the @start line, or the words of a first step that
 *  is the start itself. A start nobody wrote words for says nothing, and Play moves at once */
export const readsFirst = (f: { own: boolean; said: boolean } | null | undefined, words: string): boolean => !!f && (f.own ? f.said : words.trim() !== "");

/** a scene part (state, class, ER, a graph on the old engine) with its start as frame 0 of its steps: what its player, its static
 *  list, its narration and the diff count */
export interface SceneSteps { head: string; steps: { title: string; raw: string; line: number }[]; base: number; title?: string; start?: StartLine | null; info?: Record<string, string> }
export function sceneStart(src: SceneSteps): StartFrame {
  const moves = stepSays(src.steps[0]?.raw ?? "");
  return startFrame({ start: src.start, title: src.title ?? src.info?.title, steps: src.steps.length, shows: stepSays(src.head), moves });
}
/** the same source with frame 0 as a step of its own that changes nothing (unchanged when the first step is the start) */
export function withStart<S extends SceneSteps>(src: S, words?: string): S {
  const f = sceneStart(src);
  return f.own ? { ...src, steps: [{ title: f.said ? f.words : words ?? f.words, raw: "", line: f.line ?? src.base }, ...src.steps] } : src;
}

/** how long a reader needs for these words at speed 1, from the moment they appear: about 0.3 s a word, at least 1.7 s */
export const READ_WORD_MS = 300, READ_MIN_MS = 1700;
/** a movement that takes longer than its words still rests this long before the next one */
export const REST_AFTER_MS = 500;
export function readMs(words: string): number {
  const latin = words.split(/\s+/).filter(Boolean).length;
  // Chinese and Japanese have no spaces: about two characters read as one word
  const cjk = [...words].filter((c) => c >= "\u3040" && c <= "\u9fff").length;
  return Math.max(READ_MIN_MS, READ_WORD_MS * Math.max(latin, Math.ceil(cjk / 2)));
}
/** how long Play stays on a frame: its movement (and a short rest), or its words, whichever is longer */
export const frameMs = (motion: number, words: string): number => Math.max(motion > 0 ? motion + REST_AFTER_MS : 0, readMs(words));

// doccheck's rules for narration (SPEC 4.2): an unknown voice is refused with the list, a page that is not English is
// refused (the 28 voices of kokoro-js read English), a part with no steps has nothing to read, and `narrate` on a part
// that does not read aloud says so. The words of the fence and the front matter are read by core/narration.ts.
import type { PartNode } from "./dh-lib";
import { NARRATE_PARTS, NARRATE_VOICES, narrateAsked } from "./narration";

type Issue = { line: number; msg: string; level: "error" | "warn" };

const english = (fm: Record<string, unknown> | null | undefined): boolean => {
  const t = fm?.translation as { lang?: unknown } | undefined;
  const lang = String(t?.lang ?? fm?.lang ?? "en").trim().toLowerCase();
  return lang === "" || lang === "en" || lang.startsWith("en-") || lang.startsWith("en_");
};
const list = () => NARRATE_VOICES.join(", ");

/** the page's front matter: `narrate:` true or false, `voice:` one of the voices, English only */
export function frontMatterNarrationIssues(fm: Record<string, unknown> | null | undefined): string[] {
  if (!fm || !("narrate" in fm || "voice" in fm)) return [];
  const out: string[] = [];
  if ("narrate" in fm) {
    const v = fm.narrate;
    if (!(typeof v === "boolean" || v === 0 || v === 1 || (typeof v === "string" && ["true", "false", "yes", "no", "1", "0"].includes(v.trim().toLowerCase()))))
      out.push(`narrate: in the front matter is true (every stepped part of the page is read aloud) or false, not ${JSON.stringify(v)}`);
    else if (narrateAsked(undefined, fm) && !english(fm)) out.push(`narrate: the voices read English only; this page's language is ${JSON.stringify((fm.translation as { lang?: unknown } | undefined)?.lang ?? fm.lang)}: remove narrate: from its front matter`);
  }
  if ("voice" in fm && !(typeof fm.voice === "string" && (NARRATE_VOICES as readonly string[]).includes(fm.voice.trim())))
    out.push(`voice: ${JSON.stringify(fm.voice)} in the front matter is not a voice; the voices are ${list()}`);
  return out;
}

/** a part's fence: narrate, narrate=off, voice=<name> */
export function narrationIssues(p: PartNode, fm: Record<string, unknown> | null | undefined): Issue[] {
  const a = p.attrs ?? {};
  if (a.narrate === undefined && a.voice === undefined) return [];
  const out: Issue[] = [];
  const asked = narrateAsked(a, fm);
  if (a.voice !== undefined && !(NARRATE_VOICES as readonly string[]).includes(a.voice.trim()))
    out.push({ line: p.line, level: "error", msg: `${p.name}: voice=${a.voice} is not a voice; the voices are ${list()}` });
  if (a.narrate !== undefined && !["", "true", "yes", "1", "on", "off", "false", "no", "0"].includes(a.narrate.trim().toLowerCase()))
    out.push({ line: p.line, level: "error", msg: `${p.name}: narrate=${a.narrate} is not a word; write narrate (read aloud) or narrate=off` });
  if (!(NARRATE_PARTS as readonly string[]).includes(p.name)) {
    out.push({ line: p.line, level: "warn", msg: `${p.name}: only ${NARRATE_PARTS.join(", ")} read their steps aloud; narrate has no effect here` });
    return out;
  }
  if (!asked) return out;
  if (!english(fm)) out.push({ line: p.line, level: "error", msg: `${p.name}: narrate reads English only; this page's language is not English: remove narrate` });
  if (a.static !== undefined) out.push({ line: p.line, level: "warn", msg: `${p.name}: a static part has no player, so narrate has nothing to read` });
  else if (p.steps.length < 2 && a.steps !== "each") out.push({ line: p.line, level: "warn", msg: `${p.name}: narrate on a part with no steps has nothing to read (write @step lines)` });
  return out;
}

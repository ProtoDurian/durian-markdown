// The diff samples (test/diff/samples/): old and new text of each pair, by name.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const SAMPLE_DIR = join(import.meta.dir, "samples");
export const SAMPLE_NAMES = ["prose-edit", "list-reorder", "table-row", "moved-section", "diagram-change", "animation-change", "code-change"] as const;
export function sample(name: string): { old: string; new: string } {
  const files = readdirSync(SAMPLE_DIR);
  const pick = (side: string) => {
    const f = files.find((x) => x.startsWith(`${name}.${side}.`));
    if (!f) throw new Error(`no ${side} side for sample ${name}`);
    return readFileSync(join(SAMPLE_DIR, f), "utf8");
  };
  return { old: pick("old"), new: pick("new") };
}

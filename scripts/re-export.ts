/** Bun writes an entry that only passes a name on as `import { a2 } from "./chunk.js"; ... export { a2 as a };`. To Bun's own
 *  bundler (a host's page script) such an import is in use, so a page that takes defineBlock from the package's root got the
 *  whole parser and KaTeX with it. The same module, written `export { a2 as a } from "./chunk.js"` where the import stood,
 *  lets every bundler leave out what the page does not take. A name the entry uses itself keeps its import. */
export function passOn(code: string): string {
  const last = [...code.matchAll(/^export \{([^}]*)\};$/gm)].at(-1);
  if (!last) return code;
  const outs = last[1].split(",").map((x) => x.trim()).filter(Boolean);
  const uses = (name: string) => code.match(new RegExp(`(?<![\\w$])${name.replaceAll("$", "\\$")}(?![\\w$])`, "g"))!.length;
  const moved = new Set<string>();
  const body = code.slice(0, last.index).replace(/^import \{([^}]*)\} from ("\.[^"]*");$/gm, (_, names: string, from: string) => {
    const keep: string[] = [], pass: string[] = [];
    for (const n of names.split(",").map((x) => x.trim()).filter(Boolean)) {
      const out = outs.filter((o) => o.split(" as ")[0] === n);
      if (out.length && uses(n) === 1 + out.length) { pass.push(...out); for (const o of out) moved.add(o); } else keep.push(n);
    }
    return [keep.length ? `import { ${keep.join(", ")} } from ${from};` : "", pass.length ? `export { ${pass.join(", ")} } from ${from};` : ""].filter(Boolean).join("\n");
  });
  const rest = outs.filter((o) => !moved.has(o));
  return body + (rest.length ? `export { ${rest.join(", ")} };` : "") + code.slice(last.index! + last[0].length);
}

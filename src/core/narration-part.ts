// The small shared shapes of narration (format version 12, SPEC 4.2): what a build knows about one step's audio, and how a
// part is named in the manifest. Both the build (core/narration.ts, node/narrate.ts) and the players read them, so this file
// imports nothing.

/** what a build knows about one step's audio: the Opus file, the MP3 fallback, its length in ms */
export interface NarrationEntry { src: string; alt?: string; ms: number }
/** by part key (see partKey); one slot per step, null where a step has no audio */
export type NarrationManifest = Record<string, (NarrationEntry | null)[]>;
/** how a part is named in the manifest: its #id, else its type and source line (stable for a given page) */
export const partKey = (b: { id?: string | null; type: string; line: number }): string => b.id ? b.id : `${b.type}-${b.line}`;

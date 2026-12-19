// pace: how long a step's motion takes. The words slow, normal and fast scale the usual length; a time ("1.5s", "800ms")
// is the length itself: written on a step line (`pace 2s`) it is that step's, on the fence (`pace=1.2s`) the default of every
// step that has no pace of its own (pass 19, B2). The reader's Speed control divides either one.
export const PACE_WORDS = ["slow", "normal", "fast"] as const;
/** how the words scale a step's usual length */
export const PACE_SCALE: Record<string, number> = { slow: 1.8, normal: 1, fast: 0.55 };
export const PACE_MIN_MS = 200, PACE_MAX_MS = 20000;
const TIME = /^(\d+(?:\.\d+)?)\s*(ms|s)$/i;

/** "1.5s" or "800ms" as milliseconds; null when it is not a time */
export function paceTime(s: string | undefined): number | null {
  const m = s ? TIME.exec(s.trim()) : null; if (!m) return null;
  return Math.round(Number(m[1]) * (m[2].toLowerCase() === "s" ? 1000 : 1));
}
/** a time inside the range the stage allows (0.2 s to 20 s) */
export const paceTimeOk = (ms: number) => ms >= PACE_MIN_MS && ms <= PACE_MAX_MS;
/** a pace value is one of the words or a time in range */
export const paceOk = (s: string | undefined): boolean => !!s && ((PACE_WORDS as readonly string[]).includes(s) || (paceTime(s) != null && paceTimeOk(paceTime(s)!)));
/** the sentence an error says */
export const PACE_SAYS = "pace is slow, normal or fast, or a time from 0.2s to 20s (pace 1.5s)";
/** a time as it is written back: 1500 -> "1.5s", 800 -> "800ms" */
export const paceText = (ms: number) => (ms % 1000 === 0 ? `${ms / 1000}s` : ms >= 1000 ? `${ms / 1000}s` : `${ms}ms`);

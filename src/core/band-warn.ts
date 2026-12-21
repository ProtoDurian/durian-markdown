// band-warn: the doccheck warning for a step caption that is too long for the band (pass 21g, 11a).
// The caption band under a stepped picture holds up to 3 lines. A caption over ~90 characters is more than 2 lines on a 390 px phone,
// and one over ~240 characters is more than 3 lines there, so it stays below the stage instead of in the band (ui/band.ts).
/** a caption over this many characters is more than 2 lines on a phone: doccheck warns */
export const BAND_WARN_CHARS = 90;
/** a caption over this many characters is taken to need more than 3 lines on a phone (the server cannot measure) */
export const BAND_LONG_CHARS = 240;

/** one warning per step whose caption is over BAND_WARN_CHARS (plain characters; the caller strips marks) */
export function longCaptionWarnings(captions: readonly string[], line: number | undefined, what = "step"): { line: number | undefined; level: "warn"; message: string }[] {
  const out: { line: number | undefined; level: "warn"; message: string }[] = [];
  captions.forEach((c, i) => {
    if (c.length > BAND_WARN_CHARS) out.push({ line, level: "warn", message: `${what} ${i + 1}: the caption is ${c.length} characters; over ${BAND_WARN_CHARS} it takes more than 2 lines on a phone${c.length > BAND_LONG_CHARS ? ` and over ${BAND_LONG_CHARS} it is shown under the picture, not in its frame` : ""}. Shorten it.` });
  });
  return out;
}

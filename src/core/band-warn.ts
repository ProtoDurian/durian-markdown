// band-warn: the doccheck warning for a step caption that is too long for the band (pass 21g, 11a).
// The caption band under a stepped picture holds up to 3 lines. A caption over ~90 characters is more than 2 lines on a 390 px phone,
// Pass 21k: where a caption sits (in the band, or below the stage) is a pure function of its length, the same on the server and in the
// browser (ui/band.ts bandTooLong): over BAND_LONG_CHARS displayed characters it sits below, at every width. Measured on the Format page's
// stages: at a 360 px phone a caption of 106 characters fits 3 lines in the band and one of 114 does not; 100 keeps room for a 320 px phone.
/** a caption over this many characters is more than 2 lines on a phone: doccheck warns */
export const BAND_WARN_CHARS = 90;
/** a caption over this many displayed characters (the bold title and the words, marks left out) sits below the stage, not in the band:
 *  the most that fits 3 lines of the band at the narrowest phone, so it also fits at every wider width. Not measured: the server and the
 *  browser both ask this number, so they cannot disagree (a caption that would have fit a wide band may sit below; that is the price). */
export const BAND_LONG_CHARS = 100;

/** one warning per step whose caption is over BAND_WARN_CHARS (plain characters; the caller strips marks) */
export function longCaptionWarnings(captions: readonly string[], line: number | undefined, what = "step"): { line: number | undefined; level: "warn"; message: string }[] {
  const out: { line: number | undefined; level: "warn"; message: string }[] = [];
  captions.forEach((c, i) => {
    if (c.length > BAND_WARN_CHARS) out.push({ line, level: "warn", message: `${what} ${i + 1}: the caption is ${c.length} characters; over ${BAND_WARN_CHARS} it takes more than 2 lines on a phone${c.length > BAND_LONG_CHARS ? ` and over ${BAND_LONG_CHARS} it is shown under the picture, not in its frame` : ""}. Shorten it.` });
  });
  return out;
}

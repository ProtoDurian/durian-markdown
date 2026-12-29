// band-warn: the doccheck warning for a step's words that are too long for the place above the control row.
// The words stand large and bold under the picture, so a long text takes room from it on a phone; more goes into a note or the text around.
/** words over this many characters are more than 2 or 3 lines on a phone: doccheck warns */
export const BAND_WARN_CHARS = 90;

/** one warning per step whose words are over BAND_WARN_CHARS (plain characters; the caller strips marks) */
export function longCaptionWarnings(captions: readonly string[], line: number | undefined, what = "step"): { line: number | undefined; level: "warn"; message: string }[] {
  const out: { line: number | undefined; level: "warn"; message: string }[] = [];
  captions.forEach((c, i) => {
    if (c.length > BAND_WARN_CHARS) out.push({ line, level: "warn", message: `${what} ${i + 1}: the caption is ${c.length} characters; over ${BAND_WARN_CHARS} it takes more than 2 lines on a phone${c.length > BAND_WARN_CHARS + 10 ? " and more than 3 there" : ""}. Shorten it.` });
  });
  return out;
}

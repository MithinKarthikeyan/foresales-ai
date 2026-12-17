/** Pure helpers for the dot-matrix "LED" numbers. */

/** Characters drawn in the dot font. Anything else ($, ₹, %, letters) is drawn in Inter beside it. */
export const isLedChar = (c: string) => /[0-9.,:\-+]/.test(c);

/**
 * The text an LED number shows at `progress` (0 to 1) of its count-up.
 * Digits settle one by one from left to right; a digit that has not settled yet
 * spins through 0-9. Separators, signs and symbols never change, so the width is stable.
 * At progress >= 1 the result is exactly `text`.
 */
export function ledFrame(text: string, progress: number): string {
  if (progress >= 1) return text;
  const p = Math.max(0, progress);
  const digits = [...text].filter((c) => /[0-9]/.test(c)).length;
  if (!digits) return text;
  let seen = 0;
  return [...text]
    .map((c) => {
      if (!/[0-9]/.test(c)) return c;
      const settleAt = (seen + 1) / (digits + 1);   // last digit settles just before the end
      seen += 1;
      if (p >= settleAt) return c;
      return String(Math.floor(p * 40 + seen * 3) % 10);
    })
    .join("");
}

/** Split text into runs of LED and non-LED characters, e.g. "₹24,650" -> ["₹"], ["24,650"]. */
export function ledRuns(text: string): { led: boolean; text: string }[] {
  const runs: { led: boolean; text: string }[] = [];
  for (const c of text) {
    const led = isLedChar(c);
    const last = runs.at(-1);
    if (last && last.led === led) last.text += c;
    else runs.push({ led, text: c });
  }
  return runs;
}

import { describe, expect, it } from "vitest";
import { ledFrame, ledRuns } from "@/lib/led";
import { DEFAULT_PREFS, parsePrefs, PREFS_VERSION } from "@/lib/prefs";

describe("LED count-up frames", () => {
  it("ends on exactly the real text", () => {
    expect(ledFrame("₹24,650", 1)).toBe("₹24,650");
    expect(ledFrame("12.5%", 1.4)).toBe("12.5%");
  });
  it("keeps symbols and separators fixed so the width never jumps", () => {
    for (const p of [0, 0.2, 0.5, 0.9]) {
      const f = ledFrame("₹24,650", p);
      expect(f).toHaveLength("₹24,650".length);
      expect(f[0]).toBe("₹");
      expect(f[3]).toBe(",");
    }
  });
  it("settles digits from left to right", () => {
    // 3 digits settle at 1/4, 2/4, 3/4.
    expect(ledFrame("123", 0.3)[0]).toBe("1");
    expect(ledFrame("123", 0.6).slice(0, 2)).toBe("12");
    expect(ledFrame("123", 0.8)).toBe("123");
  });
  it("leaves text without digits alone", () => {
    expect(ledFrame("—", 0)).toBe("—");
  });
  it("splits dot-font runs from symbols", () => {
    expect(ledRuns("₹24,650")).toEqual([{ led: false, text: "₹" }, { led: true, text: "24,650" }]);
    expect(ledRuns("15.6%")).toEqual([{ led: true, text: "15.6" }, { led: false, text: "%" }]);
  });
});

describe("theme default (redesign)", () => {
  it("is pure white liquid glass by default", () => {
    expect(DEFAULT_PREFS.theme).toBe("light");
    expect(parsePrefs(null).theme).toBe("light");
  });
  it("migrates a dark theme saved before the white redesign to light", () => {
    expect(parsePrefs(JSON.stringify({ theme: "dark", fx3d: false })).theme).toBe("light");
    expect(parsePrefs(JSON.stringify({ theme: "dark", fx3d: false })).fx3d).toBe(false);
    expect(parsePrefs(JSON.stringify({ theme: "dark", v: 3 })).theme).toBe("light");
  });
  it("keeps dark and light when chosen on the current version", () => {
    expect(parsePrefs(JSON.stringify({ theme: "dark", v: PREFS_VERSION })).theme).toBe("dark");
    expect(parsePrefs(JSON.stringify({ theme: "light", v: PREFS_VERSION })).theme).toBe("light");
  });
});

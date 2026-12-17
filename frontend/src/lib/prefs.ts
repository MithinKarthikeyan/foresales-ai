/** User preferences kept in localStorage: theme, 3D effects, motion, dataset. */
import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";
export type DatasetKey = "amazon" | "favorita";
export type Prefs = { theme: Theme; fx3d: boolean; motion: boolean; dataset: DatasetKey };

export const DEFAULT_PREFS: Prefs = { theme: "light", fx3d: true, motion: true, dataset: "amazon" };
const KEY = "foresales.prefs";
/** Bumped with the 2026 redesign: light became the default. A theme saved before it (v1 saved
 *  "dark" for everyone, chosen or not) is ignored once, so everyone starts on the new light look. */
export const PREFS_VERSION = 2;

let state: Prefs = DEFAULT_PREFS;
let loaded = false;
const listeners = new Set<() => void>();

export function parsePrefs(raw: string | null): Prefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const v = JSON.parse(raw) as Partial<Prefs> & { v?: number };
    return {
      theme: v.v === PREFS_VERSION && v.theme === "dark" ? "dark" : "light",
      fx3d: typeof v.fx3d === "boolean" ? v.fx3d : DEFAULT_PREFS.fx3d,
      motion: typeof v.motion === "boolean" ? v.motion : DEFAULT_PREFS.motion,
      dataset: v.dataset === "favorita" ? "favorita" : "amazon",
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  state = parsePrefs(localStorage.getItem(KEY));
  applyTheme(state);
}

export function applyTheme(p: Prefs) {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  el.classList.toggle("dark", p.theme === "dark");
  el.classList.toggle("light", p.theme === "light");
  el.classList.toggle("no-motion", !p.motion);
  el.style.colorScheme = p.theme;
}

export function setPrefs(patch: Partial<Prefs>) {
  load();
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify({ ...state, v: PREFS_VERSION })); } catch { /* private mode */ }
  applyTheme(state);
  listeners.forEach((l) => l());
}

export function getPrefs(): Prefs {
  load();
  return state;
}

const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, () => DEFAULT_PREFS);
}

/* ---- environment checks (pure so they can be tested) ---- */
export type Env = { webgl: boolean; reducedMotion: boolean; narrow: boolean };

export function detectEnv(): Env {
  if (typeof window === "undefined") return { webgl: false, reducedMotion: false, narrow: false };
  let webgl = false;
  try {
    const c = document.createElement("canvas");
    webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { webgl = false; }
  return {
    webgl,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    narrow: window.matchMedia("(max-width: 639px)").matches,
  };
}

/** Decide between the 3D scene and the plain 2D chart. */
export function shouldUse3D(p: Pick<Prefs, "fx3d" | "motion">, env: Env): { use3D: boolean; reason: string | null } {
  if (!p.fx3d) return { use3D: false, reason: "3D effects are switched off in Settings." };
  if (!env.webgl) return { use3D: false, reason: "This browser has no WebGL, showing the 2D chart." };
  if (env.reducedMotion || !p.motion) return { use3D: false, reason: "Reduced motion is on, showing the 2D chart." };
  return { use3D: true, reason: null };
}

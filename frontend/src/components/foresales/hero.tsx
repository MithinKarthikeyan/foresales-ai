import { createContext, useContext, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/**
 * The dark hero is one background layer owned by AppShell. Each page's header reports
 * where it ends, and the dark layer grows or shrinks to sit just below it (cards overlap
 * its bottom edge). Because the layer never unmounts, changing page animates the
 * big Overview hero smoothly into the compact header and back.
 */
type HeroApi = { report: (bottom: number) => void; frame: RefObject<HTMLDivElement | null> };
export const HeroCtx = createContext<HeroApi | null>(null);

/** True inside the dark header: buttons and toggles switch to their on-dark look. */
export const OnDarkCtx = createContext(false);
export const useOnDark = () => useContext(OnDarkCtx);

/** How far cards overlap the bottom of the dark hero, in px. */
export const HERO_OVERLAP = 56;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Attach to a page header: keeps the dark layer's height in step with it. */
export function useHeroAnchor<T extends HTMLElement>() {
  const ctx = useContext(HeroCtx);
  const ref = useRef<T>(null);
  useIsoLayoutEffect(() => {
    const el = ref.current, frame = ctx?.frame.current;
    if (!el || !frame || !ctx) return;
    const measure = () => ctx.report(Math.round(el.getBoundingClientRect().bottom - frame.getBoundingClientRect().top));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
  }, [ctx]);
  return ref;
}

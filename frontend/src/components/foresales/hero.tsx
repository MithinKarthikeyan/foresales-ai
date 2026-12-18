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
export function useHeroAnchor<T extends HTMLElement>(offset = 0) {
  const ctx = useContext(HeroCtx);
  const ref = useRef<T>(null);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || !ctx) return;
    // The frame's ref may not be attached yet (children's layout effects run first), so read it lazily
    // and measure again on the next frame and whenever the header resizes.
    const measure = () => {
      const frame = ctx.frame.current;
      if (frame) ctx.report(Math.round(el.getBoundingClientRect().bottom - frame.getBoundingClientRect().top + offset));
    };
    measure();
    const raf = requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("resize", measure); };
  }, [ctx, offset]);
  return ref;
}

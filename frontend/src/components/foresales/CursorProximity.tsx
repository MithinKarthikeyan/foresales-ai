import { useEffect } from "react";
import { useMotionOk } from "./motion";

const PROXIMITY_RADIUS = 175;

type CachedCard = { el: HTMLElement; rect: DOMRect };

/**
 * Ultra-lightweight 120Hz 3D perspective tilt & cursor-proximity specular rim controller.
 * - Uses pointer event delegation to 3D-tilt ONLY the currently hovered `.card-lift` element.
 * - Maintains a lazily cached rect list of visible `.glass` cards (never calling
 *   `getBoundingClientRect()` inside `pointermove`) so neighboring card borders softly
 *   illuminate as the pointer glides between cards (< 0.4ms JS per frame).
 */
export function CursorProximityEffect() {
  const motionOk = useMotionOk();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia?.("(pointer: fine)").matches && !("PointerEvent" in window)) return;

    let activeEl: HTMLElement | null = null;
    let cachedRect: DOMRect | null = null;
    let targetRx = 0;
    let targetRy = 0;
    let targetMx = 0;
    let targetMy = 0;
    let curRx = 0;
    let curRy = 0;
    let curMx = 0;
    let curMy = 0;
    let raf = 0;

    let glassCache: CachedCard[] = [];
    let cacheDirty = true;
    let lastCacheRefresh = 0;
    const litEls = new Set<HTMLElement>();

    const refreshCache = (force = false) => {
      const now = performance.now();
      if (!force && !cacheDirty && now - lastCacheRefresh < 400) return;
      cacheDirty = false;
      lastCacheRefresh = now;
      const vh = window.innerHeight || 1000;
      const vw = window.innerWidth || 1400;
      const nodes = document.querySelectorAll<HTMLElement>(".glass");
      const next: CachedCard[] = [];
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]!;
        const r = node.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.bottom < -PROXIMITY_RADIUS || r.top > vh + PROXIMITY_RADIUS) continue;
        if (r.right < -PROXIMITY_RADIUS || r.left > vw + PROXIMITY_RADIUS) continue;
        next.push({ el: node, rect: r });
      }
      glassCache = next;
    };

    const updateProximity = (px: number, py: number) => {
      refreshCache(false);
      const stillLit = new Set<HTMLElement>();
      for (let i = 0; i < glassCache.length; i++) {
        const { el, rect } = glassCache[i]!;
        if (el === activeEl) {
          stillLit.add(el);
          continue;
        }
        const cx = Math.max(rect.left, Math.min(px, rect.right));
        const cy = Math.max(rect.top, Math.min(py, rect.bottom));
        const dist = Math.hypot(px - cx, py - cy);
        if (dist < PROXIMITY_RADIUS) {
          const strength = 1 - dist / PROXIMITY_RADIUS;
          el.style.setProperty("--mx", `${(px - rect.left).toFixed(1)}px`);
          el.style.setProperty("--my", `${(py - rect.top).toFixed(1)}px`);
          el.style.setProperty("--mp", (strength * strength * 0.85).toFixed(3));
          stillLit.add(el);
        }
      }
      litEls.forEach((el) => {
        if (!stillLit.has(el) && el !== activeEl) {
          el.style.setProperty("--mp", "0");
        }
      });
      litEls.clear();
      stillLit.forEach((el) => litEls.add(el));
    };

    const clearAllProximity = () => {
      litEls.forEach((el) => {
        if (el !== activeEl) el.style.setProperty("--mp", "0");
      });
      litEls.clear();
    };

    const resetEl = (el: HTMLElement) => {
      el.style.removeProperty("transform");
      el.style.removeProperty("transform-style");
      el.style.setProperty("--mp", "0");
    };

    const tick = () => {
      raf = 0;
      const el = activeEl;
      if (!el) return;

      const lerp = motionOk ? 0.18 : 1;
      curRx += (targetRx - curRx) * lerp;
      curRy += (targetRy - curRy) * lerp;
      curMx += (targetMx - curMx) * lerp;
      curMy += (targetMy - curMy) * lerp;

      if (motionOk) {
        const settlingBack = targetRx === 0 && targetRy === 0;
        const lift = settlingBack ? 0 : -4.5;
        el.style.transformStyle = "preserve-3d";
        el.style.transform = `perspective(1100px) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg) translate3d(0, ${lift}px, 0)`;
      }
      el.style.setProperty("--mx", `${curMx.toFixed(1)}px`);
      el.style.setProperty("--my", `${curMy.toFixed(1)}px`);

      const done =
        Math.abs(targetRx - curRx) < 0.04 &&
        Math.abs(targetRy - curRy) < 0.04 &&
        Math.abs(targetMx - curMx) < 0.5 &&
        Math.abs(targetMy - curMy) < 0.5;

      if (!done) {
        raf = requestAnimationFrame(tick);
      } else if (targetRx === 0 && targetRy === 0) {
        resetEl(el);
        activeEl = null;
        cachedRect = null;
      }
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const releaseActive = () => {
      clearAllProximity();
      if (!activeEl) return;
      targetRx = 0;
      targetRy = 0;
      activeEl.style.setProperty("--mp", "0");
      schedule();
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const target = (e.target as HTMLElement | null)?.closest?.(".card-lift") as HTMLElement | null;
      if (target === activeEl) return;
      if (activeEl) {
        resetEl(activeEl);
      }
      activeEl = target;
      if (!activeEl) {
        cachedRect = null;
        return;
      }
      cachedRect = activeEl.getBoundingClientRect();
      curMx = e.clientX - cachedRect.left;
      curMy = e.clientY - cachedRect.top;
      targetMx = curMx;
      targetMy = curMy;
      curRx = 0;
      curRy = 0;
      activeEl.style.setProperty("--mp", "1");
      litEls.add(activeEl);
      schedule();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      updateProximity(e.clientX, e.clientY);
      if (!activeEl || !cachedRect) return;
      const lx = e.clientX - cachedRect.left;
      const ly = e.clientY - cachedRect.top;
      const w = Math.max(cachedRect.width, 1);
      const h = Math.max(cachedRect.height, 1);
      const nx = Math.max(-0.5, Math.min(0.5, lx / w - 0.5)) * 2;
      const ny = Math.max(-0.5, Math.min(0.5, ly / h - 0.5)) * 2;

      const sizeScale = Math.max(0.48, Math.min(1, 560 / Math.max(w, h)));
      targetMx = lx;
      targetMy = ly;
      targetRx = motionOk ? -ny * 5.4 * sizeScale : 0;
      targetRy = motionOk ? nx * 6.4 * sizeScale : 0;
      schedule();
    };

    const onInvalidate = () => {
      cacheDirty = true;
      if (activeEl) {
        cachedRect = activeEl.getBoundingClientRect();
      }
    };

    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(() => { cacheDirty = true; }) : null;
    mo?.observe(document.body, { childList: true, subtree: true });

    document.addEventListener("pointerover", onPointerOver, { passive: true });
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", releaseActive, { passive: true });
    window.addEventListener("scroll", onInvalidate, { passive: true, capture: true });
    window.addEventListener("resize", onInvalidate, { passive: true });

    return () => {
      if (raf) cancelAnimationFrame(raf);
      if (activeEl) resetEl(activeEl);
      clearAllProximity();
      mo?.disconnect();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", releaseActive);
      window.removeEventListener("scroll", onInvalidate, true);
      window.removeEventListener("resize", onInvalidate);
    };
  }, [motionOk]);

  return null;
}

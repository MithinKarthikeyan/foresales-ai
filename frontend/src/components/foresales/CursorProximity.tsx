import { useEffect } from "react";
import { useMotionOk } from "./motion";

const SELECTOR = ".glass, .glass-frame, .glass-pill, .btn-crisp";
const PROXIMITY_RADIUS = 260; // px distance from card edge where specular rim begins illuminating

/**
 * Global cursor-proximity lighting & micro-parallax controller (replicating the reference video):
 * - Even BEFORE the cursor enters a card (up to 260px away in the gap between cards),
 *   the nearest border & corner of every neighboring glass card, outer bezel, and pill button
 *   smoothly illuminates with a crisp specular rim spotlight (`--mx`, `--my`, `--mp`).
 * - Cards with `.card-lift` subtly glide/tilt toward the approaching cursor with spring damping.
 */
export function CursorProximityEffect() {
  const motionOk = useMotionOk();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia?.("(pointer: fine)").matches && !("PointerEvent" in window)) return;

    let targetX = -9999;
    let targetY = -9999;
    let curX = -9999;
    let curY = -9999;
    let active = false;
    let raf = 0;

    // Cache interactive glass elements and refresh rects periodically / on scroll / resize / DOM mutations
    let elements: HTMLElement[] = [];
    let rectsDirty = true;
    let cachedRects: DOMRect[] = [];

    const collect = () => {
      elements = Array.from(document.querySelectorAll<HTMLElement>(SELECTOR));
      rectsDirty = true;
    };

    const markRectsDirty = () => {
      rectsDirty = true;
    };

    collect();

    const mo = new MutationObserver(() => {
      collect();
    });
    mo.observe(document.body, { childList: true, subtree: true });

    const clearAll = () => {
      for (let i = 0; i < elements.length; i++) {
        const el = elements[i];
        if (!el) continue;
        el.style.setProperty("--mp", "0");
        if (el.classList.contains("card-lift")) {
          el.style.removeProperty("--px");
          el.style.removeProperty("--py");
        }
      }
    };

    const step = () => {
      raf = 0;
      if (!active) {
        clearAll();
        return;
      }

      // Smooth spring-like lerp so the border light glides silkily across glass edges
      if (curX < -5000) {
        curX = targetX;
        curY = targetY;
      } else if (motionOk) {
        curX += (targetX - curX) * 0.24;
        curY += (targetY - curY) * 0.24;
      } else {
        curX = targetX;
        curY = targetY;
      }

      if (rectsDirty || cachedRects.length !== elements.length) {
        cachedRects = elements.map((el) => el.getBoundingClientRect());
        rectsDirty = false;
      }

      const vh = window.innerHeight;
      const vw = window.innerWidth;

      for (let i = 0; i < elements.length; i++) {
        const el = elements[i];
        const r = cachedRects[i];
        if (!el || !r || r.width === 0 || r.height === 0) continue;

        // Skip off-screen cards completely for zero wasted work
        if (r.bottom < -PROXIMITY_RADIUS || r.top > vh + PROXIMITY_RADIUS || r.right < -PROXIMITY_RADIUS || r.left > vw + PROXIMITY_RADIUS) {
          continue;
        }

        // Shortest distance from cursor to the element's bounding box (0 when inside)
        const dx = Math.max(r.left - curX, 0, curX - r.right);
        const dy = Math.max(r.top - curY, 0, curY - r.bottom);
        const dist = Math.hypot(dx, dy);

        if (dist < PROXIMITY_RADIUS) {
          const t = 1 - dist / PROXIMITY_RADIUS;
          // Smooth cubic ease so illumination blooms organically as cursor approaches
          const intensity = (t * t * (3 - 2 * t)).toFixed(3);
          el.style.setProperty("--mx", `${(curX - r.left).toFixed(1)}px`);
          el.style.setProperty("--my", `${(curY - r.top).toFixed(1)}px`);
          el.style.setProperty("--mp", intensity);

          // Subtle magnetic micro-glide on interactive lift cards when cursor is near or over them
          if (motionOk && el.classList.contains("card-lift")) {
            const cx = r.left + r.width * 0.5;
            const cy = r.top + r.height * 0.5;
            const nx = Math.max(-1, Math.min(1, (curX - cx) / Math.max(r.width * 0.75, 120)));
            const ny = Math.max(-1, Math.min(1, (curY - cy) / Math.max(r.height * 0.75, 120)));
            const pull = t * t;
            el.style.setProperty("--px", `${(nx * 2.2 * pull).toFixed(2)}px`);
            el.style.setProperty("--py", `${(ny * 2.2 * pull - (dist === 0 ? 2.5 : 0)).toFixed(2)}px`);
          }
        } else if (el.style.getPropertyValue("--mp") !== "0" && el.style.getPropertyValue("--mp") !== "") {
          el.style.setProperty("--mp", "0");
          if (el.classList.contains("card-lift")) {
            el.style.setProperty("--px", "0px");
            el.style.setProperty("--py", "0px");
          }
        }
      }

      if (motionOk && (Math.abs(targetX - curX) > 0.35 || Math.abs(targetY - curY) > 0.35)) {
        raf = requestAnimationFrame(step);
      }
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(step);
    };

    const onMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      active = true;
      schedule();
    };

    const onLeave = () => {
      active = false;
      curX = -9999;
      curY = -9999;
      schedule();
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave, { passive: true });
    document.addEventListener("mouseleave", onLeave, { passive: true });
    window.addEventListener("scroll", markRectsDirty, { passive: true, capture: true });
    window.addEventListener("resize", markRectsDirty, { passive: true });

    return () => {
      if (raf) cancelAnimationFrame(raf);
      mo.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("scroll", markRectsDirty, true);
      window.removeEventListener("resize", markRectsDirty);
    };
  }, [motionOk]);

  return null;
}

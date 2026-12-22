import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePrefs } from "@/lib/prefs";

/** Shared spring physics matching the crisp Detent pill & surface transitions. */
export const PILL_SPRING = { type: "spring", stiffness: 500, damping: 38, mass: 0.72 } as const;
export const SOFT_SPRING = { type: "spring", stiffness: 260, damping: 28, mass: 0.85 } as const;
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/** True when animation is allowed (OS setting and the in-app Motion toggle). */
export function useMotionOk() {
  const reduced = useReducedMotion();
  const { motion: pref } = usePrefs();
  return !reduced && pref;
}

/** Fade + rise on mount with crisp cubic-bezier easing. `i` staggers siblings by 50ms each. */
export function Reveal({ children, i = 0, y = 12, className }: { children: ReactNode; i?: number; y?: number; className?: string }) {
  const ok = useMotionOk();
  if (!ok) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: EASE_OUT, delay: Math.min(i, 10) * 0.045 }}
    >
      {children}
    </motion.div>
  );
}

/** Animated horizontal meter bar (confidence/share bars like the video's 78% / 81% threshold meters). */
export function AnimatedMeter({ pct, tone = "emerald", className }: { pct: number; tone?: "emerald" | "amber"; className?: string }) {
  const ok = useMotionOk();
  const clamped = Math.max(3, Math.min(100, pct));
  const fill =
    tone === "amber"
      ? "bg-gradient-to-r from-[#D97706] via-[#F59E0B] to-[#FBBF24] shadow-[0_0_14px_rgb(245_158_11/0.4)]"
      : "bg-gradient-to-r from-[#15803D] via-[#22C55E] to-[#4ADE80] shadow-[0_0_14px_rgb(34_197_94/0.4)]";
  if (!ok) {
    return (
      <div className={`h-1.5 overflow-hidden rounded-full bg-surface ${className ?? ""}`}>
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${clamped}%` }} />
      </div>
    );
  }
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-surface ${className ?? ""}`}>
      <motion.div
        className={`h-full rounded-full ${fill}`}
        initial={{ width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.7, ease: EASE_OUT }}
      />
    </div>
  );
}

/** Count from 0 to `value` once it scrolls into view. Final text always comes from `format`. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const ok = useMotionOk();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (!ok) { setShown(value); return; }
    if (!inView) { setShown(0); return; }
    const c = animate(0, value, { duration: 0.85, ease: EASE_OUT, onUpdate: setShown });
    return () => c.stop();
  }, [value, ok, inView]);
  return <span ref={ref}>{format(shown)}</span>;
}

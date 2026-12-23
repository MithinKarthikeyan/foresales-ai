import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePrefs } from "@/lib/prefs";

/** Silky spring & cubic-bezier presets (GPU-composited transform/opacity only). */
export const PILL_SPRING = { type: "spring", stiffness: 410, damping: 33, mass: 0.76 } as const;
export const BUBBLE_SPRING = { type: "spring", stiffness: 360, damping: 22, mass: 0.88 } as const;
export const HOVER_SPRING = { type: "spring", stiffness: 360, damping: 26, mass: 0.7 } as const;
export const SOFT_SPRING = { type: "spring", stiffness: 260, damping: 28, mass: 0.85 } as const;
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/** True when animation is allowed (OS setting and the in-app Motion toggle). */
export function useMotionOk() {
  const reduced = useReducedMotion();
  const { motion: pref } = usePrefs();
  return !reduced && pref;
}

/** Crisp optical de-blur + gentle rise on mount. `i` staggers siblings by 36ms each (capped so lists never lag). */
export function Reveal({ children, i = 0, y = 10, className }: { children: ReactNode; i?: number; y?: number; className?: string }) {
  const ok = useMotionOk();
  if (!ok) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, scale: 0.988, filter: "blur(4px)" }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
      transition={{ duration: 0.38, ease: EASE_OUT, delay: Math.min(i, 7) * 0.036 }}
    >
      {children}
    </motion.div>
  );
}

/** GPU-composited horizontal meter bar (scaleX on compositor, matching the video's threshold meters). */
export function AnimatedMeter({ pct, tone = "emerald", className }: { pct: number; tone?: "emerald" | "amber"; className?: string }) {
  const ok = useMotionOk();
  const clamped = Math.max(3, Math.min(100, pct));
  const fill =
    tone === "amber"
      ? "bg-gradient-to-r from-[#D97706] via-[#F59E0B] to-[#FBBF24] shadow-[0_0_14px_rgb(245_158_11/0.45)]"
      : "bg-gradient-to-r from-[#15803D] via-[#22C55E] to-[#4ADE80] shadow-[0_0_14px_rgb(34_197_94/0.45)]";
  return (
    <div className={`glass-well h-1.5 overflow-hidden rounded-full border-0 ${className ?? ""}`}>
      {ok ? (
        <motion.div
          className={`h-full origin-left rounded-full ${fill}`}
          style={{ width: `${clamped}%` }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.72, ease: EASE_OUT }}
        />
      ) : (
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${clamped}%` }} />
      )}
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

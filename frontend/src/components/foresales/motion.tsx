import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePrefs } from "@/lib/prefs";

/** True when animation is allowed (OS setting and the in-app Motion toggle). */
export function useMotionOk() {
  const reduced = useReducedMotion();
  const { motion: pref } = usePrefs();
  return !reduced && pref;
}

/** Fade + rise on mount. `i` staggers siblings by 60ms each. */
export function Reveal({ children, i = 0, className }: { children: ReactNode; i?: number; className?: string }) {
  const ok = useMotionOk();
  if (!ok) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: "easeOut", delay: Math.min(i, 8) * 0.06 }}>
      {children}
    </motion.div>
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
    const c = animate(0, value, { duration: 0.9, ease: "easeOut", onUpdate: setShown });
    return () => c.stop();
  }, [value, ok, inView]);
  return <span ref={ref}>{format(shown)}</span>;
}

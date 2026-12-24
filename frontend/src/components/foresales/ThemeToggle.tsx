import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { BUBBLE_SPRING, useMotionOk } from "./motion";
import { cn } from "@/lib/utils";

type Phase = "idle" | "eclipse";

/**
 * Curved 3D Oval Liquid Glass Eclipse Theme Toggle:
 * - Deeply curved stadium track (86×40px) in warm smoked titanium (dark) or champagne ivory (light).
 * - Wide, smoothly curved 3D oval glass dome (42×34px) that glides to center during transition,
 *   igniting a golden Solar Eclipse corona ring + diamond-ring flare while radially transitioning
 *   the theme across the viewport, then settles onto Sun or Crescent Moon.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const prefs = usePrefs();
  const motionOk = useMotionOk();
  const isDark = prefs.theme === "dark";
  const [phase, setPhase] = useState<Phase>("idle");
  const [targetDark, setTargetDark] = useState(isDark);
  const btnRef = useRef<HTMLButtonElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (phase === "idle") setTargetDark(isDark);
  }, [isDark, phase]);

  useEffect(() => () => {
    timers.current.forEach((id) => window.clearTimeout(id));
  }, []);

  const triggerTheme = (nextDark: boolean) => {
    if (phase === "eclipse") return;
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];

    const nextTheme = nextDark ? "dark" : "light";

    if (!motionOk) {
      setPrefs({ theme: nextTheme });
      return;
    }

    setTargetDark(nextDark);
    setPhase("eclipse");

    const t1 = window.setTimeout(() => {
      const el = btnRef.current;
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished?: Promise<void> };
      };

      if (el && typeof doc.startViewTransition === "function") {
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxR = Math.hypot(
          Math.max(cx, window.innerWidth - cx),
          Math.max(cy, window.innerHeight - cy),
        );
        try {
          const vt = doc.startViewTransition(() => {
            setPrefs({ theme: nextTheme });
          });
          vt.ready
            .then(() => {
              document.documentElement.animate(
                {
                  clipPath: [
                    `circle(0px at ${cx}px ${cy}px)`,
                    `circle(${maxR}px at ${cx}px ${cy}px)`,
                  ],
                },
                {
                  duration: 460,
                  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                  pseudoElement: "::view-transition-new(root)",
                },
              );
            })
            .catch(() => {});
          vt.finished?.finally(() => {
            setPhase("idle");
          });
        } catch {
          setPrefs({ theme: nextTheme });
          setPhase("idle");
        }
      } else {
        setPrefs({ theme: nextTheme });
        setPhase("idle");
      }
    }, 180);

    const t2 = window.setTimeout(() => {
      setPhase("idle");
    }, 760);

    timers.current = [t1, t2];
  };

  // Track: 86px wide, 3px pad -> 80px inner; oval dome: 42px wide (left=3, center=22, right=41)
  const knobX = phase === "eclipse" ? 22 : targetDark ? 41 : 3;

  return (
    <button
      ref={btnRef}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? "Switch to pure white light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to White theme" : "Switch to Dark theme"}
      onClick={() => triggerTheme(!isDark)}
      className={cn(
        "press relative inline-flex h-10 w-[86px] shrink-0 cursor-pointer items-center rounded-full border p-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
        "border-white/25 bg-white/[0.06] shadow-[inset_0_1.5px_2px_rgb(255_255_255/0.35),inset_0_-1.5px_2px_rgb(0_0_0/0.35)]",
        "[html.light_&]:border-white/95 [html.light_&]:bg-slate-900/[0.045] [html.light_&]:shadow-[inset_0_1.5px_3px_rgb(15_23_42/0.08),0_0_0_1px_rgb(15_23_42/0.06),0_2px_8px_rgb(15_23_42/0.05)]",
        className,
      )}
    >
      {/* Subtle warm golden ambient glow inside track during eclipse peak */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 rounded-full transition-opacity duration-200",
          phase === "eclipse" ? "opacity-100" : "opacity-0",
        )}
        style={{
          background:
            "radial-gradient(ellipse at 50% 50%, rgb(253 224 138 / 0.28) 0%, transparent 72%)",
        }}
      />

      {/* Left icon: Sun (Light mode) */}
      <span
        aria-hidden
        className={cn(
          "relative z-10 grid h-8 w-[38px] place-items-center transition-[opacity,transform,color] duration-200",
          phase === "eclipse"
            ? "scale-75 opacity-0"
            : !targetDark
              ? "scale-100 text-[#0F172A] opacity-100"
              : "scale-95 text-white/55 opacity-80",
        )}
      >
        <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none">
          <circle
            cx="12"
            cy="12"
            r="4.2"
            fill={!targetDark ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <path
            d="M12 2.5v2.1M12 19.4v2.1M4.6 4.6l1.5 1.5M17.9 17.9l1.5 1.5M2.5 12h2.1M19.4 12h2.1M4.6 19.4l1.5-1.5M17.9 6.1l1.5-1.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      </span>

      {/* Right icon: Crescent Moon (Dark mode) */}
      <span
        aria-hidden
        className={cn(
          "relative z-10 ml-auto grid h-8 w-[38px] place-items-center transition-[opacity,transform,color] duration-200",
          phase === "eclipse"
            ? "scale-75 opacity-0"
            : targetDark
              ? "scale-100 text-white opacity-100 drop-shadow-[0_0_6px_rgb(255_255_255/0.45)]"
              : "scale-95 text-[#475569]/75 opacity-80",
        )}
      >
        <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none">
          <path
            d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z"
            fill={targetDark ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>

      {/* Wide curved 3D oval Liquid Glass dome knob */}
      <motion.span
        aria-hidden
        animate={{
          x: knobX,
          scaleX: phase === "eclipse" ? 1.08 : 1,
          scaleY: phase === "eclipse" ? 0.96 : 1,
        }}
        transition={motionOk ? BUBBLE_SPRING : { duration: 0 }}
        className={cn(
          "liquid-lens pointer-events-none absolute top-[3px] left-0 z-20 grid h-[34px] w-[42px] place-items-center overflow-hidden rounded-full border transition-colors duration-200",
          phase === "eclipse"
            ? "border-[#FDE68A]/75 bg-[radial-gradient(ellipse_at_50%_50%,rgb(12_11_10/0.86)_0%,rgb(26_22_16/0.58)_62%,rgb(253_224_138/0.24)_100%)] shadow-[inset_0_2px_3px_rgb(255_255_255/0.78),inset_0_-2px_4px_rgb(253_224_138/0.55),0_0_18px_rgb(253_224_138/0.40)]"
            : targetDark
              ? "border-white/55 bg-[linear-gradient(180deg,rgb(255_255_255/0.24)_0%,rgb(255_255_255/0.06)_52%,rgb(255_255_255/0.16)_100%)] shadow-[inset_0_2px_3px_rgb(255_255_255/0.85),inset_0_-2px_4px_rgb(255_255_255/0.35),0_4px_14px_rgb(0_0_0/0.42)]"
              : "border-white/95 bg-[linear-gradient(180deg,rgb(255_255_255/0.95)_0%,rgb(241_245_249/0.68)_58%,rgb(255_255_255/0.88)_100%)] shadow-[inset_0_2px_3px_#FFFFFF,inset_0_-1.5px_2px_rgb(15_23_42/0.05),0_0_0_1px_rgb(15_23_42/0.07),0_4px_12px_rgb(15_23_42/0.12)]",
        )}
      >
        {/* Top curved convex glass specular arc */}
        <span className="pointer-events-none absolute inset-x-2 top-[2px] h-[44%] rounded-full bg-gradient-to-b from-white/55 to-transparent" />

        {/* Solar Eclipse Golden Corona Ring + Diamond-Ring Flare */}
        <AnimatePresence>
          {phase === "eclipse" && (
            <motion.span
              key="eclipse-ring"
              initial={{ scale: 0.45, opacity: 0, rotate: -25 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              exit={{ scale: 0.55, opacity: 0, rotate: 20 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative grid h-[17px] w-[17px] place-items-center rounded-full bg-[#090A0D] ring-[1.6px] ring-[#FDE68A] shadow-[0_0_10px_rgb(253_224_138/0.92),inset_0_0_4px_rgb(253_224_138/0.52)]"
            >
              <span className="absolute -right-[2px] -top-[1px] h-[5px] w-[5px] rounded-full bg-white shadow-[0_0_8px_2px_rgb(255_250_220/0.98),0_0_12px_3px_rgb(251_191_36/0.82)]" />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.span>
    </button>
  );
}

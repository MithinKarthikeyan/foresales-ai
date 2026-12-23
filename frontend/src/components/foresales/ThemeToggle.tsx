import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { BUBBLE_SPRING, useMotionOk } from "./motion";
import { cn } from "@/lib/utils";

type Phase = "idle" | "eclipse";

/**
 * Liquid Glass Eclipse Theme Toggle:
 * - Sculpted translucent capsule track with Sun (left, Warm Cream Light) and Crescent Moon (right, Obsidian Dark).
 * - On toggle (click or drag), the Liquid Glass knob glides to the center, igniting a glowing golden
 *   solar-eclipse ring with a diamond-ring flare while smoothly morphing the entire page & aurora theme,
 *   then settles onto the destination icon with a bouncy bubble spring.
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
    if (phase === "eclipse" && nextDark === targetDark) return;
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];

    const nextTheme = nextDark ? "dark" : "light";

    if (!motionOk) {
      setPrefs({ theme: nextTheme });
      return;
    }

    setTargetDark(nextDark);
    setPhase("eclipse");

    // Stage 2: At peak eclipse (center), expand circular radial theme transition from toggle center
    const t1 = window.setTimeout(() => {
      const el = btnRef.current;
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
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
                  duration: 560,
                  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                  pseudoElement: "::view-transition-new(root)",
                },
              );
            })
            .catch(() => {});
        } catch {
          setPrefs({ theme: nextTheme });
        }
      } else {
        setPrefs({ theme: nextTheme });
      }
    }, 230);

    // Stage 3: Settle glass bubble onto destination Sun / Moon
    const t2 = window.setTimeout(() => {
      setPhase("idle");
    }, 520);

    timers.current = [t1, t2];
  };

  // Horizontal knob position inside 76px track (34px knob, 3px inset -> left=3, center=21, right=39)
  const knobX = phase === "eclipse" ? 21 : targetDark ? 39 : 3;

  return (
    <button
      ref={btnRef}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? "Switch to warm cream light theme" : "Switch to obsidian dark theme"}
      title={isDark ? "Switch to Light theme" : "Switch to Dark theme"}
      onClick={() => triggerTheme(!isDark)}
      className={cn(
        "press glass-well liquid-lens relative inline-flex h-10 w-[76px] shrink-0 cursor-pointer items-center rounded-full p-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {/* Subtle track inner rim glow during eclipse */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 rounded-full transition-opacity duration-300",
          phase === "eclipse" ? "opacity-100" : "opacity-0",
        )}
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgb(253 224 138 / 0.28) 0%, transparent 72%)",
        }}
      />

      {/* Left icon: Sun (Light mode) */}
      <span
        aria-hidden
        className={cn(
          "relative z-10 grid h-8 w-8 place-items-center transition-all duration-300",
          phase === "eclipse"
            ? "scale-75 opacity-0"
            : !targetDark
              ? "scale-100 text-[#231C14] opacity-100"
              : "scale-90 text-white/55 opacity-75",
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
          "relative z-10 ml-auto grid h-8 w-8 place-items-center transition-all duration-300",
          phase === "eclipse"
            ? "scale-75 opacity-0"
            : targetDark
              ? "scale-100 text-white opacity-100 drop-shadow-[0_0_8px_rgb(255_255_255/0.65)]"
              : "scale-90 text-[#45392D]/65 opacity-75",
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

      {/* Floating 3D Liquid Glass bubble knob with centered Golden Eclipse ring */}
      <motion.span
        aria-hidden
        animate={{
          x: knobX,
          scaleX: phase === "eclipse" ? 1.12 : 1,
          scaleY: phase === "eclipse" ? 0.96 : 1,
        }}
        transition={motionOk ? BUBBLE_SPRING : { duration: 0 }}
        className={cn(
          "liquid-lens pointer-events-none absolute top-[3px] left-0 z-20 grid h-[34px] w-[34px] place-items-center overflow-hidden rounded-full border transition-colors duration-300",
          phase === "eclipse"
            ? "border-[#FDE68A]/75 bg-[radial-gradient(circle_at_50%_50%,rgb(8_10_9/0.86)_0%,rgb(20_16_10/0.62)_62%,rgb(253_224_138/0.24)_100%)] shadow-[inset_0_1.5px_2px_rgb(255_255_255/0.75),inset_0_-2px_4px_rgb(253_224_138/0.62),0_0_20px_rgb(253_224_138/0.45)]"
            : targetDark
              ? "border-white/60 bg-[linear-gradient(180deg,rgb(255_255_255/0.24)_0%,rgb(255_255_255/0.06)_52%,rgb(255_255_255/0.16)_100%)] shadow-[inset_0_2px_2px_rgb(255_255_255/0.82),inset_0_-2px_3px_rgb(255_255_255/0.35),0_4px_14px_rgb(0_0_0/0.45)]"
              : "border-white/95 bg-[linear-gradient(180deg,rgb(255_255_255/0.72)_0%,rgb(255_252_246/0.26)_55%,rgb(255_255_255/0.58)_100%)] shadow-[inset_0_2px_2px_rgb(255_255_255/0.98),inset_0_-2px_3px_rgb(160_130_95/0.24),0_4px_14px_rgb(45_32_18/0.16)]",
        )}
      >
        {/* Top curved glass meniscus reflection */}
        <span className="pointer-events-none absolute inset-x-1.5 top-0.5 h-[42%] rounded-full bg-gradient-to-b from-white/50 to-transparent" />

        {/* Solar Eclipse Golden Corona Ring + Diamond-Ring Flare (mid-transition) */}
        <AnimatePresence>
          {phase === "eclipse" && (
            <motion.span
              key="eclipse-ring"
              initial={{ scale: 0.45, opacity: 0, rotate: -30 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              exit={{ scale: 0.55, opacity: 0, rotate: 25 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative grid h-[17px] w-[17px] place-items-center rounded-full bg-[#060706] ring-[1.6px] ring-[#FDE68A] shadow-[0_0_10px_rgb(253_224_138/0.95),inset_0_0_4px_rgb(253_224_138/0.55)]"
            >
              {/* Diamond-ring pinpoint flare on upper-right eclipse rim */}
              <span
                className="absolute -right-[2px] -top-[1px] h-[5px] w-[5px] rounded-full bg-white shadow-[0_0_8px_2px_rgb(255_250_220/0.98),0_0_14px_3px_rgb(251_191_36/0.85)]"
              />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.span>
    </button>
  );
}

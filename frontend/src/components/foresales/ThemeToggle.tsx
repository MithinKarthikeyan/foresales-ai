import { useEffect, useRef, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { useMotionOk } from "./motion";
import { cn } from "@/lib/utils";

/**
 * Compact icon-only theme toggle (36x36, same look as the other navbar icon buttons).
 * Shows the sun in light theme and the moon in dark theme. Switching uses a short circular
 * View Transition reveal when the browser supports it and motion is allowed.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const prefs = usePrefs();
  const motionOk = useMotionOk();
  const isDark = prefs.theme === "dark";
  const btnRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => setBusy(false), []);

  const toggle = () => {
    if (busy) return;
    const nextTheme = isDark ? "light" : "dark";
    const el = btnRef.current;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished?: Promise<void> };
    };
    if (!motionOk || !el || typeof doc.startViewTransition !== "function") {
      setPrefs({ theme: nextTheme });
      return;
    }
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy));
    setBusy(true);
    try {
      const vt = doc.startViewTransition(() => setPrefs({ theme: nextTheme }));
      vt.ready
        .then(() => {
          document.documentElement.animate(
            { clipPath: [`circle(0px at ${cx}px ${cy}px)`, `circle(${maxR}px at ${cx}px ${cy}px)`] },
            { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
          );
        })
        .catch(() => {});
      void (vt.finished ?? Promise.resolve()).finally(() => setBusy(false));
    } catch {
      setPrefs({ theme: nextTheme });
      setBusy(false);
    }
  };

  return (
    <button
      ref={btnRef}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={toggle}
      className={cn(
        "press inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-white/[0.06] text-foreground outline-none transition-[transform,background-color,border-color] duration-150 hover:border-white/35 hover:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-ring",
        "[html.light_&]:border-slate-900/10 [html.light_&]:bg-white [html.light_&]:hover:bg-slate-100",
        className,
      )}
    >
      {isDark ? <Moon className="h-4 w-4" aria-hidden /> : <Sun className="h-4 w-4" aria-hidden />}
    </button>
  );
}

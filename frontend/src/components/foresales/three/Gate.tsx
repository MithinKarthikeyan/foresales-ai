/**
 * Decides between a 3D scene and its 2D fallback. This file never imports three.js,
 * so pages stay light: the lazy scene (its own chunk) only loads when 3D is actually used.
 */
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Box, Square } from "lucide-react";
import { detectEnv, setPrefs, shouldUse3D, usePrefs, type Env } from "@/lib/prefs";

const SSR_ENV: Env = { webgl: false, reducedMotion: false, narrow: false };

export function ThreeOrFallback({ scene, fallback, summary, height = 380, className, showToggle = true }: {
  /** The lazy 3D element. Only mounted when 3D is allowed. */
  scene: ReactNode;
  /** Plain 2D version of the same chart. */
  fallback: ReactNode;
  /** Text description of what the 3D scene shows (for screen readers). */
  summary: string;
  height?: number;
  className?: string;
  showToggle?: boolean;
}) {
  const prefs = usePrefs();
  const [env, setEnv] = useState<Env>(SSR_ENV);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setEnv(detectEnv());
    setReady(true);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setEnv(detectEnv());
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  const { use3D, reason } = shouldUse3D(prefs, env);
  // On a phone the scene is shorter, never replaced silently.
  const h = env.narrow ? Math.round(height * 0.7) : height;

  return (
    <div className={className}>
      {ready && use3D ? (
        <div className="dark relative overflow-hidden rounded-2xl border border-white/5 bg-[radial-gradient(80%_90%_at_50%_0%,#2B1E16_0%,#121011_60%,#0B0B0D_100%)] text-white" style={{ height: h }} role="img" aria-label={summary}>
          <Suspense fallback={<div className="skeleton h-full w-full" />}>{scene}</Suspense>
          {showToggle && (
            <button onClick={() => setPrefs({ fx3d: false })} aria-label="Switch to 2D chart"
              className="print-hide absolute right-3 top-3 inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11.5px] text-white/80 backdrop-blur hover:bg-white/20 hover:text-white">
              <Square className="h-3 w-3" aria-hidden /> 2D
            </button>
          )}
        </div>
      ) : (
        <div>
          {ready && showToggle && prefs.fx3d === false && env.webgl && (
            <div className="mb-2 flex justify-end">
              <button onClick={() => setPrefs({ fx3d: true })} aria-label="Switch to 3D view" className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] text-muted-foreground hover:text-foreground">
                <Box className="h-3 w-3" aria-hidden /> 3D
              </button>
            </div>
          )}
          {fallback}
          {ready && reason && <p className="mt-2 text-[11px] text-muted-foreground">{reason}</p>}
        </div>
      )}
      <p className="sr-only">{summary}</p>
    </div>
  );
}

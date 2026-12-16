import { lazy, Suspense, useEffect, useState } from "react";
import { detectEnv, shouldUse3D, usePrefs } from "@/lib/prefs";

const LogoMark3D = lazy(() => import("./three/LogoMark3D"));

/** Small spinning 3D mark when allowed; the flat SVG mark otherwise. */
export function AnimatedLogoMark({ className = "h-8 w-8" }: { className?: string }) {
  const prefs = usePrefs();
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(shouldUse3D(prefs, detectEnv()).use3D); }, [prefs]);
  if (!on) return <LogoMark className={className} />;
  return <div className={className} aria-hidden><Suspense fallback={<LogoMark className={className} />}><LogoMark3D /></Suspense></div>;
}

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="lg-fire" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--primary)" />
          <stop offset="100%" stopColor="var(--ember)" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="var(--surface)" stroke="url(#lg-fire)" strokeOpacity=".5" />
      <rect x="7" y="19" width="3.2" height="6" rx="1" fill="url(#lg-fire)" opacity=".5" />
      <rect x="12.4" y="15" width="3.2" height="10" rx="1" fill="url(#lg-fire)" opacity=".75" />
      <path d="M8 15.5 L14 11 L18 14 L24.5 7.5" fill="none" stroke="url(#lg-fire)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 7 h5 v5" fill="none" stroke="url(#lg-fire)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="17.8" y="17.5" width="3.2" height="7.5" rx="1" fill="url(#lg-fire)" />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <AnimatedLogoMark />
      <div className="leading-none">
        <div className="font-display text-[16px] font-semibold tracking-tight">Fore<span className="text-fire">Sales</span></div>
        <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Sales Intelligence</div>
      </div>
    </div>
  );
}

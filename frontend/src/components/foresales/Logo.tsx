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

/** Sleek obsidian-titanium 3D beveled keycap housing a monochrome ivory geometric "F" prism. */
export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <defs>
        <linearGradient id="fs-shell" x1="0" y1="0" x2="0" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#262B33" />
          <stop offset="52%" stopColor="#14171D" />
          <stop offset="100%" stopColor="#0A0C10" />
        </linearGradient>
        <linearGradient id="fs-rim" x1="2" y1="1" x2="38" y2="39" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.58" />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#D6C7B2" stopOpacity="0.34" />
        </linearGradient>
        <linearGradient id="fs-ivory" x1="12" y1="10" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E4E4E7" />
        </linearGradient>
      </defs>
      {/* 3D keycap base with soft inner depth */}
      <rect x="1.5" y="1.5" width="37" height="37" rx="11" fill="url(#fs-shell)" />
      <path d="M9.5 3 H30.5 C34.1 3 37 5.9 37 9.5 V11.5 C30 13.8 10 13.8 3 11.5 V9.5 C3 5.9 5.9 3 9.5 3 Z" fill="#FFFFFF" fillOpacity="0.09" />
      <rect x="1.75" y="1.75" width="36.5" height="36.5" rx="10.75" fill="none" stroke="url(#fs-rim)" strokeWidth="1.2" />

      {/* Monochrome ivory geometric "F" prism blades */}
      <path d="M12.2 29.2 V14 C12.2 12.1 13.7 10.6 15.6 10.6 H26.8 L24.2 14.8 H16.8 V29.2 Z" fill="url(#fs-ivory)" />
      <path d="M16.8 18.7 H24.8 L22.4 22.8 H16.8 Z" fill="url(#fs-ivory)" fillOpacity="0.92" />
      {/* Subtle refined emerald-champagne apex accent */}
      <circle cx="28.6" cy="12.7" r="2.1" fill="#10B981" />
    </svg>
  );
}

/** Brand mark + crisp monochrome display wordmark (no tacky dual-color gradients). */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={`group inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <BrandMark className="h-8 w-8 shrink-0 transition-transform duration-150 group-hover:scale-[1.04]" />
      <span className="font-display text-[17.5px] font-semibold tracking-[-0.035em] text-foreground max-[419px]:sr-only">
        ForeSales
      </span>
    </span>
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

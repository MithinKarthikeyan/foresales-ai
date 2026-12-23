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

/** Rounded-squircle Liquid Glass emerald brand mark with rising analytics glyph (header and login). */
export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden>
      <defs>
        <linearGradient id="fs-brand" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="52%" stopColor="#16A34A" />
          <stop offset="100%" stopColor="#064E28" />
        </linearGradient>
        <linearGradient id="fs-dome" x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="34" height="34" rx="10.5" fill="url(#fs-brand)" stroke="rgb(255 255 255 / 0.48)" strokeWidth="1.1" />
      <rect x="3" y="2.2" width="30" height="13" rx="7" fill="url(#fs-dome)" />
      <rect x="9.5" y="20" width="3.4" height="6.5" rx="1.3" fill="#fff" opacity=".68" />
      <rect x="15.3" y="16.5" width="3.4" height="10" rx="1.3" fill="#fff" opacity=".86" />
      <rect x="21.1" y="18.5" width="3.4" height="8" rx="1.3" fill="#fff" />
      <path d="M10 15.5 L16 11.2 L19.6 13.8 L26 8.5" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M21.8 8.2 h4.6 v4.6" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Brand mark + wordmark using theme foreground ink. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 ${className ?? ""}`}>
      <BrandMark />
      <span className="font-display text-[19px] font-semibold tracking-[-0.03em] text-foreground max-[419px]:sr-only">ForeSales</span>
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

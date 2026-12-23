import { useEffect, useState } from "react";

/**
 * Builds an exact stadium/capsule signed-distance-field (SDF) displacement map
 * (R = X, G = Y, 128 = neutral) using true semicircular end-cap geometry (r = height / 2).
 * Only the curved glass rim bends the backdrop inward — keeping the interior flat & sharp
 * with a single ultra-fast `feDisplacementMap` pass suitable for locked 120Hz compositing.
 */
function buildCapsuleMapDataUrl(w: number, h: number, rimRatio = 0.28): string | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    return null;
  }
  if (!ctx) return null;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const r = h * 0.5;
  const halfCore = Math.max(0, w * 0.5 - r);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const rimWidth = Math.max(2, r * rimRatio);

  for (let y = 0; y < h; y++) {
    const py = y + 0.5 - cy;
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - cx;
      // Closest point on capsule centerline segment
      const qx = Math.max(-halfCore, Math.min(halfCore, px));
      const vx = px - qx;
      const vy = py;
      const distFromAxis = Math.hypot(vx, vy);
      // Distance inward from outer semicircular rim (0 at rim, positive inside)
      const distFromEdge = r - distFromAxis;

      let dx = 0;
      let dy = 0;
      if (distFromEdge < rimWidth && distFromAxis > 0.001) {
        const t = Math.max(0, Math.min(1, 1 - distFromEdge / rimWidth));
        // Smooth convex glass bezel curve
        const strength = t * t * (3 - 2 * t);
        // Pull backdrop inward along capsule surface normal
        dx = -(vx / distFromAxis) * strength;
        dy = -(vy / distFromAxis) * strength;
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 124)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 124)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

export function LiquidGlassDefs() {
  const [maps, setMaps] = useState<{ bar: string; pill: string; hero: string } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const ua = navigator.userAgent;
    const isChromium = /Chrome|Edg|Chromium|OPR|CriOS/.test(ua) && !/Firefox|FxiOS/.test(ua);
    const supportsBackdrop = typeof CSS !== "undefined" && CSS.supports?.("backdrop-filter", "blur(1px)");
    if (!isChromium || !supportsBackdrop) return;

    const bar = buildCapsuleMapDataUrl(512, 64, 0.34);
    const pill = buildCapsuleMapDataUrl(128, 96, 0.38);
    const hero = buildCapsuleMapDataUrl(320, 220, 0.22);
    if (!bar || !pill || !hero) return;
    setMaps({ bar, pill, hero });
    document.documentElement.classList.add("has-liquid-refract");
    return () => {
      document.documentElement.classList.remove("has-liquid-refract");
    };
  }, []);

  if (!maps) return null;

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none fixed h-0 w-0 overflow-hidden"
      style={{ position: "fixed", width: 0, height: 0 }}
    >
      <defs>
        {/* Single-pass capsule refraction for the floating top dock */}
        <filter id="liquid-bar-refract" x="-4%" y="-6%" width="108%" height="112%" colorInterpolationFilters="sRGB">
          <feImage href={maps.bar} result="lensMap" preserveAspectRatio="none" />
          <feDisplacementMap in="SourceGraphic" in2="lensMap" scale="18" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {/* Single-pass oval capsule refraction for the active navbar bubble & theme toggle dome */}
        <filter id="liquid-pill-refract" x="-6%" y="-6%" width="112%" height="112%" colorInterpolationFilters="sRGB">
          <feImage href={maps.pill} result="lensMap" preserveAspectRatio="none" />
          <feDisplacementMap in="SourceGraphic" in2="lensMap" scale="16" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {/* Single-pass capsule refraction for the primary focal hero card (UploadLanding / AuthGate) */}
        <filter id="liquid-hero-refract" x="-3%" y="-4%" width="106%" height="108%" colorInterpolationFilters="sRGB">
          <feImage href={maps.hero} result="lensMap" preserveAspectRatio="none" />
          <feDisplacementMap in="SourceGraphic" in2="lensMap" scale="16" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}

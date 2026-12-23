import { useEffect, useState } from "react";

/**
 * Generates a smooth 2D rounded-lens displacement map (R = X, G = Y, 128 = neutral)
 * so Chromium's `backdrop-filter: url(#liquid-glass-refract)` optically bends and
 * magnifies the background around the perimeter of every glass card, pill, and bar
 * while keeping the center crisp and readable.
 */
function buildLensMapDataUrl(size = 128, inner = 0.88): string | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    return null;
  }
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rim = 1 - inner;

  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const ax = Math.max(Math.abs(nx) - inner, 0);
      const ay = Math.max(Math.abs(ny) - inner, 0);
      const d = Math.min(1, Math.hypot(ax, ay) / rim);

      let dx = 0;
      let dy = 0;
      if (d > 0.001) {
        // Smooth convex lens curve: gentle near inner glass, strong refraction at outer bezel
        const s = d * d * (3 - 2 * d);
        const len = Math.hypot(ax, ay) || 1;
        const dirX = (nx >= 0 ? 1 : -1) * (ax / len);
        const dirY = (ny >= 0 ? 1 : -1) * (ay / len);
        // Pull backdrop inward toward the lens center along the curved edge
        dx = -dirX * s;
        dy = -dirY * s;
      }

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(128 + dx * 124);
      data[idx + 1] = Math.round(128 + dy * 124);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

export function LiquidGlassDefs() {
  const [maps, setMaps] = useState<{ card: string; pill: string } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const ua = navigator.userAgent;
    const isChromium = /Chrome|Edg|Chromium|OPR|CriOS/.test(ua) && !/Firefox|FxiOS/.test(ua);
    const supportsBackdrop = typeof CSS !== "undefined" && CSS.supports?.("backdrop-filter", "blur(1px)");
    if (!isChromium || !supportsBackdrop) return;

    const card = buildLensMapDataUrl(128, 0.89);
    const pill = buildLensMapDataUrl(128, 0.76);
    if (!card || !pill) return;
    setMaps({ card, pill });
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
        <filter id="liquid-glass-refract" x="-4%" y="-4%" width="108%" height="108%" colorInterpolationFilters="sRGB">
          <feImage href={maps.card} result="lensMap" preserveAspectRatio="none" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="lensMap"
            scale="20"
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
          <feGaussianBlur in="refracted" stdDeviation="0.4" result="soft" />
        </filter>
        <filter id="liquid-pill-refract" x="-4%" y="-4%" width="108%" height="108%" colorInterpolationFilters="sRGB">
          <feImage href={maps.pill} result="lensMap" preserveAspectRatio="none" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="lensMap"
            scale="22"
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
        </filter>
      </defs>
    </svg>
  );
}

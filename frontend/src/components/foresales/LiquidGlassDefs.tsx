import { useEffect, useState } from "react";

/**
 * Generates a high-precision 2D convex glass lens displacement map (R = X, G = Y, 128 = neutral).
 * - The interior (`|x|, |y| <= inner`) is 100% neutral (128, 128) so text stays razor-sharp.
 * - The outer curved bezel ramps smoothly with a steep optical lens profile so Chromium's
 *   `backdrop-filter: url(#liquid-*-refract)` visibly bends and magnifies the backdrop
 *   around every edge and corner — with real RGB chromatic dispersion — at 0px blur.
 */
function buildLensMapDataUrl(size = 256, inner = 0.86): string | null {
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
        // Steep convex glass bezel refraction profile (matches Apple Liquid Glass curved rim)
        const s = Math.pow(d, 1.65) * (2.0 - d);
        const len = Math.hypot(ax, ay) || 1;
        const dirX = (nx >= 0 ? 1 : -1) * (ax / len);
        const dirY = (ny >= 0 ? 1 : -1) * (ay / len);
        // Bend backdrop pixels sharply inward along the curved edge normal
        dx = -dirX * s;
        dy = -dirY * s;
      }

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 126)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 126)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

function ChromaticLensFilter({ id, href, scaleR, scaleG, scaleB }: {
  id: string;
  href: string;
  scaleR: number;
  scaleG: number;
  scaleB: number;
}) {
  return (
    <filter id={id} x="-8%" y="-8%" width="116%" height="116%" colorInterpolationFilters="sRGB">
      <feImage href={href} result="lensMap" preserveAspectRatio="none" />

      {/* Red channel — strongest edge bend for authentic prismatic caustics */}
      <feDisplacementMap in="SourceGraphic" in2="lensMap" scale={scaleR} xChannelSelector="R" yChannelSelector="G" result="dispR" />
      <feColorMatrix in="dispR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="onlyR" />

      {/* Green channel — middle refractive index */}
      <feDisplacementMap in="SourceGraphic" in2="lensMap" scale={scaleG} xChannelSelector="R" yChannelSelector="G" result="dispG" />
      <feColorMatrix in="dispG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="onlyG" />

      {/* Blue channel — subtle chromatic fringe at outer glass curve */}
      <feDisplacementMap in="SourceGraphic" in2="lensMap" scale={scaleB} xChannelSelector="R" yChannelSelector="G" result="dispB" />
      <feColorMatrix in="dispB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="onlyB" />

      {/* Recombine RGB channels cleanly with zero blur */}
      <feComposite in="onlyR" in2="onlyG" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="rg" />
      <feComposite in="rg" in2="onlyB" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="rgb" />
    </filter>
  );
}

export function LiquidGlassDefs() {
  const [maps, setMaps] = useState<{ card: string; pill: string } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const ua = navigator.userAgent;
    const isChromium = /Chrome|Edg|Chromium|OPR|CriOS/.test(ua) && !/Firefox|FxiOS/.test(ua);
    const supportsBackdrop = typeof CSS !== "undefined" && CSS.supports?.("backdrop-filter", "blur(1px)");
    if (!isChromium || !supportsBackdrop) return;

    const card = buildLensMapDataUrl(256, 0.87);
    const pill = buildLensMapDataUrl(256, 0.72);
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
        <ChromaticLensFilter id="liquid-glass-refract" href={maps.card} scaleR={50} scaleG={44} scaleB={38} />
        <ChromaticLensFilter id="liquid-pill-refract" href={maps.pill} scaleR={38} scaleG={33} scaleB={28} />
      </defs>
    </svg>
  );
}

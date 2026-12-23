import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { usePrefs } from "@/lib/prefs";

/** Text label as a camera-facing sprite (no DOM inside the canvas, no font downloads). */
export function Label3D({ text, position, scale = 1 }: { text: string; position: [number, number, number]; scale?: number }) {
  const { theme } = usePrefs();
  const isLight = theme === "light";
  const { tex, aspect } = useMemo(() => {
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    const font = "600 28px Geist, Inter, system-ui, sans-serif";
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(text).width) + 28, h = 44;
    c.width = w; c.height = h;
    ctx.font = font;
    ctx.fillStyle = isLight ? "rgba(255,255,255,0.92)" : "rgba(8,14,11,0.82)";
    ctx.beginPath(); ctx.roundRect(1, 1, w - 2, h - 2, 12); ctx.fill();
    ctx.strokeStyle = isLight ? "rgba(15,23,42,0.14)" : "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = isLight ? "#0F172A" : "#F5F5F7";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 14, h / 2 + 1);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { tex: t, aspect: w / h };
  }, [text, isLight]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <sprite position={position} scale={[0.32 * aspect * scale, 0.32 * scale, 1]}>
      <spriteMaterial map={tex} transparent depthWrite={false} />
    </sprite>
  );
}

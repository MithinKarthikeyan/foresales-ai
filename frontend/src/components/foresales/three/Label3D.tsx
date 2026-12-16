import { useEffect, useMemo } from "react";
import * as THREE from "three";

/** Text label as a camera-facing sprite (no DOM inside the canvas, no font downloads). */
export function Label3D({ text, position, scale = 1 }: { text: string; position: [number, number, number]; scale?: number }) {
  const { tex, aspect } = useMemo(() => {
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    const font = "600 28px Inter, system-ui, sans-serif";
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(text).width) + 28, h = 44;
    c.width = w; c.height = h;
    ctx.font = font;
    ctx.fillStyle = "rgba(10,10,14,0.72)";
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, 12); ctx.fill();
    ctx.fillStyle = "#f5f5f7"; ctx.textBaseline = "middle"; ctx.fillText(text, 14, h / 2 + 1);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { tex: t, aspect: w / h };
  }, [text]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <sprite position={position} scale={[0.32 * aspect * scale, 0.32 * scale, 1]}>
      <spriteMaterial map={tex} transparent depthWrite={false} />
    </sprite>
  );
}

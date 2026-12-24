import { Canvas } from "@react-three/fiber";
import { AdaptiveDpr, PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import * as THREE from "three";

/** Quality drops automatically when the frame rate does (integrated GPUs). */
const QualityCtx = createContext<"high" | "low">("high");
export const useQuality = () => useContext(QualityCtx);

const probe = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;

/** Read a CSS colour variable from the active theme on `document.documentElement`. */
export function cssColor(name: string, fallback = "#10B981"): THREE.Color {
  if (!probe || typeof document === "undefined") return new THREE.Color(fallback);
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#000";
  probe.fillStyle = raw || fallback;
  probe.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data;
  return new THREE.Color(r / 255, g / 255, b / 255);
}

/** Theme colours for scenes, refreshed when the light/dark class changes. */
export function useSceneColors() {
  const read = () => ({ primary: cssColor("--orange-vivid"), ember: cssColor("--ember"), predict: cssColor("--predict", "#5fd0e8"), muted: cssColor("--muted-foreground", "#999"), fg: cssColor("--foreground", "#fff") });
  const [c, setC] = useState(read);
  useEffect(() => {
    const mo = new MutationObserver(() => setC(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return c;
}

export default function CanvasBase({ children, camera = [0, 5, 9], fov = 42, bloom = false, still = false }: {
  children: ReactNode; camera?: [number, number, number]; fov?: number; bloom?: boolean; still?: boolean;
}) {
  const [q, setQ] = useState<"high" | "low">("high");
  const [dpr, setDpr] = useState(1.25);
  const [isDark, setIsDark] = useState(() =>
    typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : false,
  );
  useEffect(() => {
    const sync = () => setIsDark(document.documentElement.classList.contains("dark"));
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return (
    <QualityCtx.Provider value={q}>
      <Canvas aria-hidden="true" dpr={Math.min(dpr, 1.5)} camera={{ position: camera, fov }} frameloop={still ? "demand" : "always"}
        gl={{ antialias: q === "high", alpha: true, powerPreference: "low-power" }}>
        <PerformanceMonitor onDecline={() => { setQ("low"); setDpr(1); }} onIncline={() => { setQ("high"); setDpr(1.5); }} />
        <AdaptiveDpr pixelated />
        <ambientLight intensity={isDark ? 0.7 : 0.9} />
        <directionalLight position={[5, 9, 5]} intensity={1.6} />
        <directionalLight position={[-4, 5, -4]} intensity={0.55} />
        {children}
        {bloom && isDark && q === "high" && (
          <EffectComposer multisampling={0}>
            <Bloom intensity={0.7} luminanceThreshold={0.55} luminanceSmoothing={0.25} mipmapBlur />
          </EffectComposer>
        )}
      </Canvas>
    </QualityCtx.Provider>
  );
}

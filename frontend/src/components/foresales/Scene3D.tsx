/**
 * Decorative 3D "bar city" that reacts to the mouse. Loaded lazily (three.js is
 * kept out of the main bundle). Falls back to a CSS gradient when WebGL is
 * missing, and holds still for users who prefer reduced motion.
 */
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

const N = 15;

function Bars({ energy, still }: { energy: number; still: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const group = useRef<THREE.Group>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lo = useMemo(() => new THREE.Color("#ff303b"), []);
  const hi = useMemo(() => new THREE.Color("#ffb347"), []);
  const col = useMemo(() => new THREE.Color(), []);
  const smooth = useRef(energy);

  useFrame(({ clock, pointer }) => {
    const m = mesh.current, g = group.current;
    if (!m || !g) return;
    const t = still ? 2 : clock.elapsedTime;
    smooth.current += (energy - smooth.current) * 0.05;   // ease towards the target energy
    let i = 0;
    for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) {
      const wave = Math.sin(x * 0.55 + t * 0.9) + Math.cos(z * 0.6 + t * 0.7) + Math.sin((x + z) * 0.3 + t * 0.5);
      const h = 0.25 + (wave + 3) * 0.28 * (0.35 + smooth.current);
      dummy.position.set((x - N / 2) * 0.6, h / 2, (z - N / 2) * 0.6);
      dummy.scale.set(0.42, h, 0.42);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, col.copy(lo).lerp(hi, Math.min(1, h / 2.6)));
      i++;
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    g.rotation.y = still ? 0.6 : t * 0.07 + pointer.x * 0.35;
    g.rotation.x = still ? 0 : pointer.y * 0.08;
  });

  return (
    <group ref={group}>
      <instancedMesh ref={mesh} args={[undefined, undefined, N * N]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.35} metalness={0.25} />
      </instancedMesh>
    </group>
  );
}

function webglOk() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { return false; }
}

export default function Scene3D({ energy = 0.5, className }: { energy?: number; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(true);
  const [still, setStill] = useState(false);

  useEffect(() => {
    setOk(webglOk());
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const el = host.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold: 0.01 });
    io.observe(el);
    const vis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, []);

  return (
    <div ref={host} className={className} aria-hidden="true">
      {ok ? (
        <Canvas dpr={[1, 1.75]} camera={{ position: [0, 5.2, 8.5], fov: 42 }} frameloop={still ? "demand" : visible ? "always" : "never"} gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}>
          <ambientLight intensity={0.55} />
          <pointLight position={[4, 8, 4]} intensity={90} color="#ff8a3c" />
          <pointLight position={[-6, 4, -4]} intensity={40} color="#ff303b" />
          <Bars energy={energy} still={still} />
        </Canvas>
      ) : (
        <div className="h-full w-full bg-[radial-gradient(60%_60%_at_60%_40%,oklch(0.65_0.235_23/35%),transparent_70%)]" />
      )}
    </div>
  );
}

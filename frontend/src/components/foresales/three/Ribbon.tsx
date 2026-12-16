/** Forecast Ribbon: history as a warm solid tube, forecast as a cyan glowing tube, optional 80% band. */
import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import CanvasBase, { useSceneColors } from "./CanvasBase";

export type RibbonPoint = { value: number; lower?: number; upper?: number };

function Scene({ history, forecast, flyKey }: { history: RibbonPoint[]; forecast: RibbonPoint[]; flyKey: number }) {
  const colors = useSceneColors();
  const { camera } = useThree();
  const t0 = useRef<number | null>(null);
  const lastKey = useRef(flyKey);
  const n = history.length + forecast.length;
  const all = useMemo(() => [...history, ...forecast], [history, forecast]);
  const max = Math.max(1, ...all.map((p) => p.upper ?? p.value), ...all.map((p) => p.value));
  const X = (i: number) => (i - n / 2) * 0.28;
  const Y = (v: number) => (v / max) * 3.2;

  const geo = useMemo(() => {
    const pts = (arr: RibbonPoint[], off: number) => arr.map((p, i) => new THREE.Vector3(X(i + off), Y(p.value), 0));
    const h = pts(history, 0);
    const f = [h[h.length - 1], ...pts(forecast, history.length)].filter((v): v is THREE.Vector3 => !!v);   // join without a gap
    const tube = (v: THREE.Vector3[], r: number) => (v.length > 1 ? new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), v.length * 6, r, 8, false) : null);
    // band: a ribbon surface between lower and upper across the forecast days
    let band: THREE.BufferGeometry | null = null;
    const withBand = forecast.every((p) => p.lower != null && p.upper != null) && forecast.length > 1;
    if (withBand) {
      const pos: number[] = [], idx: number[] = [];
      forecast.forEach((p, i) => { const x = X(history.length + i); pos.push(x, Y(p.lower!), 0, x, Y(p.upper!), 0); });
      for (let i = 0; i < forecast.length - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      band = new THREE.BufferGeometry();
      band.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      band.setIndex(idx);
      band.computeVertexNormals();
    }
    return { hist: tube(h, 0.07), fc: tube(f, 0.07), band };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, forecast, max]);

  // camera fly-through along the timeline when the button is pressed
  useFrame(({ clock }) => {
    if (flyKey !== lastKey.current) { lastKey.current = flyKey; t0.current = clock.elapsedTime; }
    if (t0.current == null) return;
    const p = Math.min(1, (clock.elapsedTime - t0.current) / 6);
    const x = X(0) + (X(n - 1) - X(0)) * p;
    camera.position.set(x - 2.5, 2.2, 4.2);
    camera.lookAt(x + 1.5, 1.6, 0);
    if (p >= 1) t0.current = null;
  });

  return (
    <group>
      {geo.hist && <mesh geometry={geo.hist}><meshStandardMaterial color={colors.ember} emissive={colors.primary} emissiveIntensity={0.35} roughness={0.4} /></mesh>}
      {geo.fc && <mesh geometry={geo.fc}><meshStandardMaterial color={colors.predict} emissive={colors.predict} emissiveIntensity={1.2} roughness={0.3} /></mesh>}
      {geo.band && <mesh geometry={geo.band}><meshBasicMaterial color={colors.predict} transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} /></mesh>}
      <gridHelper args={[16, 32, colors.muted, colors.muted]} position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]} />
    </group>
  );
}

export default function Ribbon({ history, forecast, flyKey = 0 }: { history: RibbonPoint[]; forecast: RibbonPoint[]; flyKey?: number }) {
  return (
    <CanvasBase camera={[0, 2.4, 9]} fov={45} bloom>
      <Scene history={history} forecast={forecast} flyKey={flyKey} />
      <OrbitControls enablePan={false} minDistance={3} maxDistance={16} target={[0, 1.5, 0]} />
    </CanvasBase>
  );
}

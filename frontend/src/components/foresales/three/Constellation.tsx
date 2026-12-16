/** Model Constellation: star brightness = accuracy rank, chosen model largest and pulsing, lines = blend weights. */
import { Line, OrbitControls } from "@react-three/drei";
import { Label3D } from "./Label3D";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import CanvasBase, { useSceneColors } from "./CanvasBase";

export type Star = { key: string; label: string; error: number; chosen: boolean };

function Stars({ stars, weights }: { stars: Star[]; weights: Record<string, number> }) {
  const colors = useSceneColors();
  const refs = useRef<Record<string, THREE.Mesh | null>>({});
  const lo = Math.min(...stars.map((s) => s.error)), hi = Math.max(...stars.map((s) => s.error));
  const pos = useMemo(() => {
    const m: Record<string, THREE.Vector3> = {};
    stars.forEach((s, i) => {
      const a = (i / stars.length) * Math.PI * 2;
      m[s.key] = new THREE.Vector3(Math.cos(a) * 3.2, Math.sin(i * 1.7) * 0.9, Math.sin(a) * 3.2);
    });
    return m;
  }, [stars]);
  const hub = stars.find((s) => s.key === "stack");   // lines only make sense for the stack: its members, weighted
  const bright = (e: number) => (hi === lo ? 1 : 1 - (e - lo) / (hi - lo));        // 1 = most accurate (lowest error)

  useFrame(({ clock }) => {
    for (const s of stars) {
      const m = refs.current[s.key];
      if (m && s.chosen) m.scale.setScalar(1 + Math.sin(clock.elapsedTime * 2) * 0.06);
    }
  });

  return (
    <group>
      {Object.entries(weights).filter(([k, w]) => w > 0.005 && pos[k] && hub && k !== hub.key).map(([k, w]) => (
        <Line key={k} points={[pos[k]!, pos[hub!.key]!]} color={colors.predict} lineWidth={1 + w * 10} transparent opacity={0.7} />
      ))}
      {stars.map((s) => (
        <group key={s.key} position={pos[s.key]!}>
          <mesh ref={(m) => { refs.current[s.key] = m; }}>
            <sphereGeometry args={[s.chosen ? 0.5 : 0.22 + bright(s.error) * 0.12, 32, 32]} />
            <meshStandardMaterial color={s.chosen ? colors.ember : colors.fg} emissive={s.chosen ? colors.primary : colors.ember} emissiveIntensity={0.3 + bright(s.error) * 1.6} />
          </mesh>
          <Label3D text={s.label} position={[0, s.chosen ? 0.85 : 0.5, 0]} />
        </group>
      ))}
    </group>
  );
}

export default function Constellation({ stars, weights }: { stars: Star[]; weights: Record<string, number> }) {
  return (
    <CanvasBase camera={[0, 3.5, 8]} bloom>
      <Stars stars={stars} weights={weights} />
      <OrbitControls autoRotate autoRotateSpeed={0.5} enablePan={false} minDistance={5} maxDistance={14} />
    </CanvasBase>
  );
}

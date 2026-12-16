/** Category Orbit: sphere size = revenue share; click a sphere to focus the camera on it. */
import { useFrame, useThree } from "@react-three/fiber";
import { Label3D } from "./Label3D";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import CanvasBase, { useSceneColors } from "./CanvasBase";

type Cat = { label: string; value: number };

function Planets({ cats, selected, onSelect }: { cats: Cat[]; selected: string | null; onSelect: (l: string | null) => void }) {
  const colors = useSceneColors();
  const { camera } = useThree();
  const refs = useRef<Record<string, THREE.Group | null>>({});
  const total = cats.reduce((s, c) => s + c.value, 0) || 1;
  const look = useRef(new THREE.Vector3());
  const spec = useMemo(() => cats.map((c, i) => ({ ...c, r: 0.35 + Math.sqrt(c.value / total) * 1.5, orbit: 2.2 + i * 0.95, speed: 0.12 / (1 + i * 0.5), phase: i * 2.1 })), [cats, total]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (const s of spec) {
      const g = refs.current[s.label];
      if (g) g.position.set(Math.cos(t * s.speed + s.phase) * s.orbit, 0, Math.sin(t * s.speed + s.phase) * s.orbit);
    }
    const sel = selected ? refs.current[selected] : null;
    const goal = sel ? sel.position : new THREE.Vector3(0, 0, 0);
    look.current.lerp(goal, 0.06);
    const camGoal = sel ? new THREE.Vector3(goal.x * 1.5, 1.6, goal.z * 1.5 + 3.5) : new THREE.Vector3(0, 8, 13);
    camera.position.lerp(camGoal, 0.04);
    camera.lookAt(look.current);
  });

  return (
    <group>
      <mesh><sphereGeometry args={[0.35, 24, 24]} /><meshStandardMaterial color={colors.ember} emissive={colors.primary} emissiveIntensity={1.4} /></mesh>
      {spec.map((s, i) => (
        <group key={s.label} ref={(g) => { refs.current[s.label] = g; }}>
          <mesh onClick={(e) => { e.stopPropagation(); onSelect(selected === s.label ? null : s.label); }}
            onPointerOver={() => { document.body.style.cursor = "pointer"; }} onPointerOut={() => { document.body.style.cursor = ""; }}>
            <sphereGeometry args={[s.r, 32, 32]} />
            <meshStandardMaterial color={selected === s.label ? colors.predict.clone().lerp(colors.ember, 1) : colors.primary.clone().lerp(colors.ember, i / Math.max(1, spec.length - 1))} roughness={0.35} metalness={0.2}
              emissive={colors.primary} emissiveIntensity={selected === s.label ? 0.7 : 0.15} />
          </mesh>
          <Label3D text={s.label} position={[0, s.r + 0.3, 0]} />
        </group>
      ))}
      {spec.map((s) => (
        <mesh key={`ring-${s.label}`} rotation={[Math.PI / 2, 0, 0]}><ringGeometry args={[s.orbit - 0.01, s.orbit + 0.01, 96]} /><meshBasicMaterial color={colors.muted} transparent opacity={0.18} side={THREE.DoubleSide} /></mesh>
      ))}
    </group>
  );
}

export default function Orbit(props: { cats: Cat[]; selected: string | null; onSelect: (l: string | null) => void }) {
  return <CanvasBase camera={[0, 8, 13]} bloom><Planets {...props} /></CanvasBase>;
}

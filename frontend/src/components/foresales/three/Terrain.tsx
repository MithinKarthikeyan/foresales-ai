/** Sales Terrain: one row per category, one column per week, height = sales. */
import { OrbitControls, Html } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import CanvasBase, { useSceneColors } from "./CanvasBase";
import { fmtDate, fmtMoney } from "@/lib/format";
import type { CategoryWeekly } from "@/services/api";

const GAP = 0.9;

function Bars({ data }: { data: CategoryWeekly }) {
  const colors = useSceneColors();
  const mesh = useRef<THREE.InstancedMesh>(null);
  const [hover, setHover] = useState<number | null>(null);
  const rows = data.categories.length, cols = data.weeks.length;
  const max = useMemo(() => Math.max(1, ...data.categories.flatMap((c) => c.sales)), [data]);

  const cells = useMemo(() => data.categories.flatMap((c, r) => c.sales.map((v, k) => ({ r, k, v, cat: c.category, week: data.weeks[k] ?? "", full: data.complete_week[k] ?? true }))), [data]);

  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const d = new THREE.Object3D(), col = new THREE.Color();
    cells.forEach((c, i) => {
      const h = Math.max(0.04, (c.v / max) * 4);
      d.position.set((c.k - cols / 2) * GAP, h / 2, (c.r - rows / 2) * GAP * 1.4);
      d.scale.set(0.7, h, 0.7);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
      col.copy(colors.primary).lerp(colors.ember, c.v / max);
      if (!c.full) col.multiplyScalar(0.45);            // partial weeks at the edges are dimmed, not hidden
      if (hover === i) col.copy(colors.predict);
      m.setColorAt(i, col);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  const hovered = hover != null ? cells[hover] : null;
  const onMove = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHover(e.instanceId ?? null); };

  return (
    <group>
      <instancedMesh ref={mesh} args={[undefined, undefined, cells.length]} onPointerMove={onMove} onPointerOut={() => setHover(null)}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.4} metalness={0.2} emissive={colors.primary} emissiveIntensity={0.25} />
      </instancedMesh>
      {hovered && (
        <Html position={[(hovered.k - cols / 2) * GAP, (hovered.v / max) * 4 + 0.6, (hovered.r - rows / 2) * GAP * 1.4]} center style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-lg border border-glass-border bg-popover px-2.5 py-1.5 text-xs text-foreground shadow-lg">
            <div className="font-medium">{hovered.cat}</div>
            <div className="text-muted-foreground">Week of {fmtDate(hovered.week)}{hovered.full ? "" : " (partial)"}</div>
            <div className="num">{fmtMoney(hovered.v)}</div>
          </div>
        </Html>
      )}
    </group>
  );
}

export default function Terrain({ data }: { data: CategoryWeekly }) {
  return (
    <CanvasBase camera={[0, 7.5, 15]} bloom>
      <Bars data={data} />
      <OrbitControls autoRotate autoRotateSpeed={0.6} enablePan={false} minDistance={6} maxDistance={18} maxPolarAngle={Math.PI / 2.1} />
    </CanvasBase>
  );
}

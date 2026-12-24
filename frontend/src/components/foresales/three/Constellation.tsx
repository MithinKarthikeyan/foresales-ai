/** Model Constellation: 3D spiral galaxy where star size/glow = accuracy rank, chosen model is the brightest star, lines = blend weights / constellation links. */
import { Line, OrbitControls } from "@react-three/drei";
import { Label3D } from "./Label3D";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import CanvasBase, { useQuality, useSceneColors } from "./CanvasBase";

export type Star = { key: string; label: string; error: number; chosen: boolean };

/** Lightweight single-draw-call spiral galaxy + deep-space starfield. */
function SpiralGalaxy() {
  const colors = useSceneColors();
  const quality = useQuality();
  const groupRef = useRef<THREE.Group | null>(null);

  const spiral = useMemo(() => {
    const count = quality === "low" ? 700 : 1600;
    const positions = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const arms = 3;

    const coreColor = colors.ember.clone().lerp(new THREE.Color("#ffffff"), 0.45);
    const midColor = colors.primary.clone();
    const outerColor = colors.predict.clone();

    // Deterministic pseudo-random so the galaxy stays stable across renders.
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const radius = Math.pow(rand(), 1.35) * 9.5;
      const spinAngle = radius * 0.72;
      const branchAngle = ((i % arms) / arms) * Math.PI * 2;
      const spread = 0.25 + radius * 0.085;

      const rx = (rand() - 0.5) * spread * 2;
      const ry = (rand() - 0.5) * (0.22 + radius * 0.03);
      const rz = (rand() - 0.5) * spread * 2;

      positions[i3] = Math.cos(branchAngle + spinAngle) * radius + rx;
      positions[i3 + 1] = ry - 0.25;
      positions[i3 + 2] = Math.sin(branchAngle + spinAngle) * radius + rz;

      const t = Math.min(1, radius / 9.5);
      const mixed = t < 0.35
        ? coreColor.clone().lerp(midColor, t / 0.35)
        : midColor.clone().lerp(outerColor, (t - 0.35) / 0.65);

      col[i3] = mixed.r;
      col[i3 + 1] = mixed.g;
      col[i3 + 2] = mixed.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return geo;
  }, [colors.ember, colors.primary, colors.predict, quality]);

  const dust = useMemo(() => {
    const count = quality === "low" ? 180 : 380;
    const positions = new Float32Array(count * 3);
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const r = 10 + rand() * 14;
      const s = Math.sqrt(1 - u * u);
      positions[i * 3] = r * s * Math.cos(theta);
      positions[i * 3 + 1] = r * u * 0.7;
      positions[i * 3 + 2] = r * s * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [quality]);

  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.04;
    }
  });

  return (
    <group ref={groupRef} rotation={[0.14, 0, -0.08]}>
      {/* Galactic core glow */}
      <mesh position={[0, -0.25, 0]}>
        <sphereGeometry args={[0.75, 24, 24]} />
        <meshBasicMaterial color={colors.primary} transparent opacity={0.14} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh position={[0, -0.25, 0]}>
        <sphereGeometry args={[1.65, 24, 24]} />
        <meshBasicMaterial color={colors.predict} transparent opacity={0.05} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>

      {/* Spiral arms */}
      <points geometry={spiral}>
        <pointsMaterial
          size={0.075}
          sizeAttenuation
          vertexColors
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>

      {/* Distant background stars */}
      <points geometry={dust}>
        <pointsMaterial
          size={0.055}
          sizeAttenuation
          color={colors.fg}
          transparent
          opacity={0.45}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  );
}

function Stars({ stars, weights }: { stars: Star[]; weights: Record<string, number> }) {
  const colors = useSceneColors();
  const refs = useRef<Record<string, THREE.Group | null>>({});
  const lo = Math.min(...stars.map((s) => s.error));
  const hi = Math.max(...stars.map((s) => s.error));

  const pos = useMemo(() => {
    const m: Record<string, THREE.Vector3> = {};
    stars.forEach((s, i) => {
      const a = (i / Math.max(1, stars.length)) * Math.PI * 2;
      const radius = s.chosen ? 2.5 : 3.4;
      m[s.key] = new THREE.Vector3(Math.cos(a) * radius, Math.sin(i * 1.7) * 0.75, Math.sin(a) * radius);
    });
    return m;
  }, [stars]);

  const hub = stars.find((s) => s.key === "stack") ?? stars.find((s) => s.chosen);
  const hasWeights = Object.values(weights).some((w) => w > 0.005);
  const bright = (e: number) => (hi === lo ? 1 : 1 - (e - lo) / (hi - lo));

  useFrame(({ clock }) => {
    for (const s of stars) {
      const g = refs.current[s.key];
      if (g && s.chosen) g.scale.setScalar(1 + Math.sin(clock.elapsedTime * 2) * 0.07);
    }
  });

  return (
    <group>
      {/* Subtle orbital ring */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.1, 0]}>
        <ringGeometry args={[3.38, 3.42, 96]} />
        <meshBasicMaterial color={colors.predict} transparent opacity={0.14} side={THREE.DoubleSide} />
      </mesh>

      {/* Blend weights (for stacked models) or faint constellation links from the winning star */}
      {hub &&
        (hasWeights
          ? Object.entries(weights)
              .filter(([k, w]) => w > 0.005 && pos[k] && k !== hub.key)
              .map(([k, w]) => (
                <Line key={k} points={[pos[k]!, pos[hub.key]!]} color={colors.predict} lineWidth={1 + w * 10} transparent opacity={0.75} />
              ))
          : stars
              .filter((s) => s.key !== hub.key)
              .map((s) => (
                <Line key={s.key} points={[pos[s.key]!, pos[hub.key]!]} color={colors.predict} lineWidth={1} transparent opacity={0.28} />
              )))}

      {stars.map((s) => {
        const b = bright(s.error);
        const r = s.chosen ? 0.44 : 0.2 + b * 0.12;
        return (
          <group key={s.key} position={pos[s.key]!}>
            <group ref={(g) => { refs.current[s.key] = g; }}>
              {/* Core star */}
              <mesh>
                <sphereGeometry args={[r, 32, 32]} />
                <meshStandardMaterial
                  color={s.chosen ? colors.ember : colors.fg}
                  emissive={s.chosen ? colors.primary : colors.predict}
                  emissiveIntensity={s.chosen ? 1.8 : 0.35 + b * 1.1}
                />
              </mesh>
              {/* Soft outer star corona */}
              <mesh>
                <sphereGeometry args={[r * 1.7, 20, 20]} />
                <meshBasicMaterial
                  color={s.chosen ? colors.primary : colors.predict}
                  transparent
                  opacity={s.chosen ? 0.22 : 0.08 + b * 0.08}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
            </group>
            <Label3D text={s.label} position={[0, r + 0.38, 0]} />
          </group>
        );
      })}
    </group>
  );
}

export default function Constellation({ stars, weights }: { stars: Star[]; weights: Record<string, number> }) {
  return (
    <CanvasBase camera={[0, 4.2, 9.2]} bloom>
      <SpiralGalaxy />
      <Stars stars={stars} weights={weights} />
      <OrbitControls autoRotate autoRotateSpeed={0.45} enablePan={false} minDistance={5} maxDistance={15} />
    </CanvasBase>
  );
}

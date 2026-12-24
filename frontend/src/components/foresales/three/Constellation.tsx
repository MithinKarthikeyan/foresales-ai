/** Model Constellation: realistic 3D Solar System inside a spiral galaxy.
 * A glowing Sun sits at the center casting real light onto textured, rotating model planets. */
import { OrbitControls } from "@react-three/drei";
import { Label3D } from "./Label3D";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import CanvasBase, { useQuality, useSceneColors } from "./CanvasBase";

export type Star = { key: string; label: string; error: number; chosen: boolean };

/** Deterministic PRNG so procedural planet textures never flicker. */
function makeRand(seedInit: number) {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/** Generate a soft circular radial-glow sprite so stars render as realistic glowing points, not square pixels. */
function createStarTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.18, "rgba(255,255,255,0.85)");
  g.addColorStop(0.45, "rgba(210,240,255,0.28)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Generate a procedural equirectangular planet/sun surface texture on an offscreen canvas. */
function createBodyTexture(palette: [string, string, string], seed: number, bands = 6): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const w = 256;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const rand = makeRand(seed);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, palette[0]);
  grad.addColorStop(0.5, palette[1]);
  grad.addColorStop(1, palette[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Atmospheric bands / surface mottling
  for (let i = 0; i < bands * 4; i++) {
    const y = rand() * h;
    const bh = 2 + rand() * (h / (bands * 1.4));
    ctx.fillStyle = i % 2 === 0 ? palette[0] : palette[2];
    ctx.globalAlpha = 0.14 + rand() * 0.22;
    ctx.fillRect(0, y, w, bh);
  }

  // Organic cloud / surface patches
  for (let i = 0; i < 65; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const rx = 6 + rand() * 26;
    const ry = 2 + rand() * 8;
    ctx.fillStyle = rand() > 0.45 ? palette[2] : palette[0];
    ctx.globalAlpha = 0.12 + rand() * 0.2;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const DEFAULT_PALETTE: [string, string, string] = ["#065f46", "#10b981", "#a7f3d0"];

const PLANET_PALETTES: [string, string, string][] = [
  DEFAULT_PALETTE, // Winning model: lush emerald-cyan world
  ["#1e3a8a", "#38bdf8", "#e0f2fe"], // Ice-blue Neptune-like
  ["#7c2d12", "#d97706", "#fde68a"], // Warm ochre/amber Jupiter-like
  ["#4c1d95", "#8b5cf6", "#ddd6fe"], // Deep violet-amethyst world
  ["#334155", "#94a3b8", "#f1f5f9"], // Silver rocky world
];

/** Lightweight single-draw-call spiral galaxy + realistic multi-layer starfield. */
function SpiralGalaxy() {
  const colors = useSceneColors();
  const quality = useQuality();
  const groupRef = useRef<THREE.Group | null>(null);
  const brightMatRef = useRef<THREE.PointsMaterial | null>(null);
  const starTex = useMemo(() => createStarTexture(), []);

  useEffect(() => () => { starTex?.dispose(); }, [starTex]);

  const spiral = useMemo(() => {
    const count = quality === "low" ? 600 : 1400;
    const positions = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const arms = 3;
    const rand = makeRand(1337);

    const coreColor = colors.ember.clone().lerp(new THREE.Color("#fff7ed"), 0.55);
    const midColor = colors.primary.clone();
    const outerColor = colors.predict.clone();

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const radius = 2.2 + Math.pow(rand(), 1.25) * 9.5;
      const spinAngle = radius * 0.65;
      const branchAngle = ((i % arms) / arms) * Math.PI * 2;
      const spread = 0.3 + radius * 0.085;

      positions[i3] = Math.cos(branchAngle + spinAngle) * radius + (rand() - 0.5) * spread * 2;
      positions[i3 + 1] = (rand() - 0.5) * (0.3 + radius * 0.03) - 0.4;
      positions[i3 + 2] = Math.sin(branchAngle + spinAngle) * radius + (rand() - 0.5) * spread * 2;

      const t = Math.min(1, radius / 11.5);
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

  const buildStarLayer = (count: number, seed: number, rMin: number, rSpan: number) => {
    const positions = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const rand = makeRand(seed);
    const spectral = [
      new THREE.Color("#ffffff"),
      new THREE.Color("#dbeafe"), // blue-white
      new THREE.Color("#fef3c7"), // warm gold-white
      new THREE.Color("#bae6fd"), // ice blue
    ];
    for (let i = 0; i < count; i++) {
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const r = rMin + rand() * rSpan;
      const s = Math.sqrt(1 - u * u);
      positions[i * 3] = r * s * Math.cos(theta);
      positions[i * 3 + 1] = r * u * 0.72;
      positions[i * 3 + 2] = r * s * Math.sin(theta);

      const c = spectral[Math.floor(rand() * spectral.length)] ?? spectral[0]!;
      const dim = 0.6 + rand() * 0.4;
      col[i * 3] = c.r * dim;
      col[i * 3 + 1] = c.g * dim;
      col[i * 3 + 2] = c.b * dim;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return geo;
  };

  const dust = useMemo(() => buildStarLayer(quality === "low" ? 220 : 520, 4242, 10, 15), [quality]);
  const brightStars = useMemo(() => buildStarLayer(quality === "low" ? 45 : 95, 7777, 11, 13), [quality]);

  useFrame(({ clock }, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.025;
    }
    if (brightMatRef.current) {
      brightMatRef.current.opacity = 0.76 + Math.sin(clock.elapsedTime * 1.6) * 0.14;
    }
  });

  return (
    <group ref={groupRef} rotation={[0.14, 0, -0.08]}>
      <points geometry={spiral}>
        <pointsMaterial
          map={starTex}
          size={0.14}
          sizeAttenuation
          vertexColors
          transparent
          opacity={0.65}
          alphaTest={0.01}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
      <points geometry={dust}>
        <pointsMaterial
          map={starTex}
          size={0.11}
          sizeAttenuation
          vertexColors
          transparent
          opacity={0.68}
          alphaTest={0.01}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
      <points geometry={brightStars}>
        <pointsMaterial
          ref={brightMatRef}
          map={starTex}
          size={0.28}
          sizeAttenuation
          vertexColors
          transparent
          opacity={0.85}
          alphaTest={0.01}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  );
}

/** Glowing procedural Sun at the center that illuminates all orbiting planets. */
function Sun() {
  const sunRef = useRef<THREE.Mesh | null>(null);
  const texture = useMemo(() => createBodyTexture(["#fef08a", "#f97316", "#ea580c"], 909, 8), []);

  useEffect(() => () => { texture?.dispose(); }, [texture]);

  useFrame((_, delta) => {
    if (sunRef.current) {
      sunRef.current.rotation.y += delta * 0.12;
    }
  });

  return (
    <group>
      {/* Real light source radiating from the Sun onto the planets */}
      <pointLight position={[0, 0, 0]} intensity={24} distance={30} decay={1.2} color="#fff3d6" />

      {/* Sun photosphere */}
      <mesh ref={sunRef}>
        <sphereGeometry args={[0.72, 48, 48]} />
        <meshStandardMaterial
          map={texture}
          emissiveMap={texture}
          emissive="#ff9a2e"
          emissiveIntensity={1.9}
          roughness={0.4}
        />
      </mesh>

      {/* Inner & outer solar corona */}
      <mesh>
        <sphereGeometry args={[0.92, 32, 32]} />
        <meshBasicMaterial color="#fb923c" transparent opacity={0.22} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[1.25, 32, 32]} />
        <meshBasicMaterial color="#f59e0b" transparent opacity={0.08} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
}

function SolarSystem({ stars }: { stars: Star[]; weights: Record<string, number> }) {
  const colors = useSceneColors();
  const orbitRefs = useRef<Record<string, THREE.Group | null>>({});
  const spinRefs = useRef<Record<string, THREE.Mesh | null>>({});
  const lo = Math.min(...stars.map((s) => s.error));
  const hi = Math.max(...stars.map((s) => s.error));
  const bright = (e: number) => (hi === lo ? 1 : 1 - (e - lo) / (hi - lo));

  // Best/chosen model sits closest to the Sun or prominently in the inner-mid orbit; others spread outward.
  const planets = useMemo(() => {
    const ordered = [...stars].sort((a, b) => (a.chosen === b.chosen ? a.error - b.error : a.chosen ? -1 : 1));
    return ordered.map((s, i) => {
      const b = bright(s.error);
      const orbit = 1.95 + i * 0.95;
      const radius = s.chosen ? 0.36 : 0.18 + b * 0.11;
      const speed = 0.26 / (1 + i * 0.35);
      const phase = i * 1.75;
      const tilt = ((i % 3) - 1) * 0.08;
      const palette: [string, string, string] =
        (s.chosen ? PLANET_PALETTES[0] : PLANET_PALETTES[1 + (i % (PLANET_PALETTES.length - 1))]) ?? DEFAULT_PALETTE;
      const texture = createBodyTexture(palette, 100 + i * 73, 5 + (i % 4));
      return { ...s, orbit, radius, speed, phase, tilt, palette, texture };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stars]);

  useEffect(() => {
    return () => {
      for (const p of planets) p.texture?.dispose();
    };
  }, [planets]);

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    for (const p of planets) {
      const g = orbitRefs.current[p.key];
      if (g) {
        g.position.set(
          Math.cos(t * p.speed + p.phase) * p.orbit,
          Math.sin(t * p.speed + p.phase) * p.orbit * p.tilt,
          Math.sin(t * p.speed + p.phase) * p.orbit,
        );
      }
      const mesh = spinRefs.current[p.key];
      if (mesh) {
        mesh.rotation.y += delta * (p.chosen ? 0.45 : 0.28);
      }
    }
  });

  return (
    <group>
      <Sun />

      {/* Subtle orbital tracks */}
      {planets.map((p) => (
        <mesh key={`orbit-${p.key}`} rotation={[Math.PI / 2 + p.tilt * 0.4, 0, 0]}>
          <ringGeometry args={[p.orbit - 0.012, p.orbit + 0.012, 128]} />
          <meshBasicMaterial
            color={p.chosen ? colors.primary : colors.muted}
            transparent
            opacity={p.chosen ? 0.28 : 0.14}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}

      {/* Realistic rotating planets */}
      {planets.map((p) => (
        <group key={p.key} ref={(g) => { orbitRefs.current[p.key] = g; }}>
          <mesh
            ref={(m) => { spinRefs.current[p.key] = m; }}
            rotation={[0.18, 0, 0.12]}
          >
            <sphereGeometry args={[p.radius, 48, 48]} />
            <meshStandardMaterial
              map={p.texture}
              bumpMap={p.texture}
              bumpScale={0.015}
              roughness={0.62}
              metalness={0.08}
              emissive={p.palette[0]}
              emissiveIntensity={p.chosen ? 0.22 : 0.08}
            />
          </mesh>

          {/* Subtle atmospheric rim glow */}
          <mesh>
            <sphereGeometry args={[p.radius * 1.12, 32, 32]} />
            <meshBasicMaterial
              color={p.palette[1]}
              transparent
              opacity={p.chosen ? 0.18 : 0.09}
              blending={THREE.AdditiveBlending}
              side={THREE.BackSide}
              depthWrite={false}
            />
          </mesh>

          {/* Planetary ring on the winning model */}
          {p.chosen && (
            <mesh rotation={[Math.PI / 2.4, 0.2, 0]}>
              <ringGeometry args={[p.radius * 1.38, p.radius * 1.88, 64]} />
              <meshStandardMaterial
                color={p.palette[2]}
                transparent
                opacity={0.48}
                roughness={0.5}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}

          <Label3D text={p.label} position={[0, p.radius + 0.34, 0]} />
        </group>
      ))}
    </group>
  );
}

export default function Constellation({ stars, weights }: { stars: Star[]; weights: Record<string, number> }) {
  return (
    <CanvasBase camera={[0, 4.0, 8.8]} bloom>
      <SpiralGalaxy />
      <SolarSystem stars={stars} weights={weights} />
      <OrbitControls enablePan={false} minDistance={4.5} maxDistance={16} />
    </CanvasBase>
  );
}

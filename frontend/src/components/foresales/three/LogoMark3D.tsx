import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";
import { cssColor } from "./CanvasBase";

function Mark() {
  const g = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (g.current) g.current.rotation.y += dt * 0.6; });
  const a = cssColor("--primary"), b = cssColor("--ember");
  return (
    <group ref={g} rotation={[0.35, 0, 0]}>
      {[0.5, 0.85, 1.2].map((h, i) => (
        <mesh key={i} position={[(i - 1) * 0.42, h / 2 - 0.5, 0]}>
          <boxGeometry args={[0.3, h, 0.3]} />
          <meshStandardMaterial color={i === 2 ? b : a} emissive={i === 2 ? b : a} emissiveIntensity={0.4} />
        </mesh>
      ))}
    </group>
  );
}

export default function LogoMark3D() {
  return (
    <Canvas aria-hidden="true" dpr={1} camera={{ position: [0, 0.4, 3.2], fov: 38 }} gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}>
      <ambientLight intensity={0.8} /><directionalLight position={[2, 3, 3]} intensity={2} />
      <Mark />
    </Canvas>
  );
}

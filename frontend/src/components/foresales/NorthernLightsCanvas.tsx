import { useEffect, useRef } from "react";
import { usePrefs } from "@/lib/prefs";
import { useMotionOk } from "./motion";

const VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/**
 * Analytic 3D sculpted architectural ribbon surface (0 noise loops, 0 blur, locked 120Hz):
 * - Computes a smooth 3D heightfield h(p, t) from 3 harmonic waves.
 * - Uses exact analytic partial derivatives (dh/dx, dh/dy) for crisp 3D surface normals.
 * - Shades with Blinn-Phong directional specular + Fresnel rim lighting.
 * - Dark mode: obsidian-graphite with warm champagne & subtle emerald specular ridges.
 * - Light mode: alabaster-cream with sunlit champagne/sandstone contour highlights.
 */
const FRAG = `
precision highp float;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_light;

void main() {
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  // Subtle 3D camera parallax driven by pointer
  vec2 cam = (u_mouse - vec2(0.5, 0.45)) * vec2(0.18, 0.12);
  p += cam;

  float t = u_time * 0.24;

  // Wave 1: broad diagonal architectural contour
  float a1 = p.x * 2.15 + p.y * 1.45 + t;
  float s1 = sin(a1);
  float c1 = cos(a1);

  // Wave 2: sweeping cross-ridge
  float a2 = p.x * 1.35 - p.y * 2.35 - t * 0.78 + s1 * 0.55;
  float s2 = sin(a2);
  float c2 = cos(a2);

  // Wave 3: gentle secondary fold
  float a3 = p.x * 3.10 + p.y * 0.90 - t * 0.52 + s2 * 0.42;
  float s3 = sin(a3);
  float c3 = cos(a3);

  // Heightfield value (for ambient shadow valleys)
  float h = 0.52 * s1 + 0.34 * s2 + 0.16 * s3;

  // Exact analytic partial derivatives (chain rule)
  float da2dx = 1.35 + c1 * 0.55 * 2.15;
  float da2dy = -2.35 + c1 * 0.55 * 1.45;
  float da3dx = 3.10 + c2 * 0.42 * da2dx;
  float da3dy = 0.90 + c2 * 0.42 * da2dy;

  float dhdx = 0.52 * c1 * 2.15 + 0.34 * c2 * da2dx + 0.16 * c3 * da3dx;
  float dhdy = 0.52 * c1 * 1.45 + 0.34 * c2 * da2dy + 0.16 * c3 * da3dy;

  // Crisp 3D surface normal
  vec3 N = normalize(vec3(-dhdx * 0.28, -dhdy * 0.28, 1.0));
  vec3 V = normalize(vec3(-p * 0.22, 1.0));

  // Key directional light (tracks pointer slightly for live 3D feel)
  vec3 L1 = normalize(vec3(-0.55 + cam.x * 1.4, 0.72 - cam.y * 1.4, 0.85));
  vec3 H1 = normalize(L1 + V);
  float diff1 = max(dot(N, L1), 0.0);
  float spec1 = pow(max(dot(N, H1), 0.0), 42.0);
  float ridge1 = pow(max(dot(N, H1), 0.0), 12.0);

  // Secondary cool/emerald fill rim light from lower-right
  vec3 L2 = normalize(vec3(0.75, -0.45, 0.65));
  vec3 H2 = normalize(L2 + V);
  float diff2 = max(dot(N, L2), 0.0);
  float spec2 = pow(max(dot(N, H2), 0.0), 32.0);

  // Subtle Fresnel rim highlight along steep folds
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

  // Soft radial edge vignette
  float vig = smoothstep(1.38, 0.25, length(p * vec2(0.86, 1.04)));

  // ---- DARK PALETTE: Obsidian-Graphite + Brushed Titanium / Warm Champagne + Subtle Deep Emerald ----
  vec3 dBase = vec3(0.031, 0.035, 0.047);     // #08090C
  vec3 dMid = vec3(0.067, 0.078, 0.098);      // #111419
  vec3 dChampagne = vec3(0.839, 0.780, 0.698); // #D6C7B2
  vec3 dEmerald = vec3(0.118, 0.357, 0.227);   // #1E5B3A

  float hNorm = clamp(h * 0.5 + 0.5, 0.0, 1.0);
  vec3 darkCol = mix(dBase, dMid, smoothstep(0.15, 0.90, hNorm) * 0.92);
  darkCol += dMid * diff1 * 0.48;
  darkCol += dEmerald * (diff2 * 0.28 + spec2 * 0.24 + fresnel * 0.16);
  darkCol += dChampagne * (ridge1 * 0.11 + spec1 * 0.26 + fresnel * 0.08);
  // Crisp thin architectural ridge crest accent
  float crest = pow(clamp(1.0 - abs(h - 0.18), 0.0, 1.0), 18.0);
  darkCol += dChampagne * crest * 0.12 * (0.4 + diff1 * 0.6);
  darkCol *= mix(0.66, 1.05, vig);

  // ---- LIGHT PALETTE: Warm Alabaster-Cream + Sunlit Champagne / Sandstone Contour ----
  vec3 lBase = vec3(0.925, 0.890, 0.827);     // #ECE3D3
  vec3 lHigh = vec3(0.965, 0.945, 0.906);     // #F6F1E7
  vec3 lSand = vec3(0.845, 0.785, 0.695);
  vec3 lSun = vec3(1.0, 0.988, 0.960);

  vec3 lightCol = mix(lBase, lHigh, smoothstep(0.12, 0.88, hNorm));
  lightCol = mix(lightCol, lSand, (1.0 - diff1) * 0.24);
  lightCol += lSun * (ridge1 * 0.22 + spec1 * 0.34 + fresnel * 0.12);
  lightCol += vec3(0.88, 0.94, 0.90) * spec2 * 0.08;
  lightCol -= vec3(0.035, 0.030, 0.025) * crest * (1.0 - diff1);
  lightCol *= mix(0.93, 1.02, vig);

  vec3 col = mix(darkCol, lightCol, clamp(u_light, 0.0, 1.0));
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export function NorthernLightsCanvas({ className = "", fixed = true }: { className?: string; fixed?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prefs = usePrefs();
  const motionOk = useMotionOk();
  const isLight = prefs.theme === "light";
  const lightRef = useRef(isLight);
  lightRef.current = isLight;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof WebGLRenderingContext === "undefined") return;

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = (canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" }) ||
        canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    const uLight = gl.getUniformLocation(prog, "u_light");

    let width = 0;
    let height = 0;
    const resize = () => {
      const parent = canvas.parentElement;
      const cw = parent ? parent.clientWidth : window.innerWidth;
      const ch = parent ? parent.clientHeight : window.innerHeight;
      // Capped at 1.25 DPR for locked 120Hz crispness even on integrated GPUs
      const scale = Math.min(window.devicePixelRatio || 1, 1.25);
      const nw = Math.max(2, Math.floor(cw * scale));
      const nh = Math.max(2, Math.floor(ch * scale));
      if (nw !== width || nh !== height) {
        width = nw;
        height = nh;
        canvas.width = nw;
        canvas.height = nh;
        gl!.viewport(0, 0, nw, nh);
      }
    };
    resize();

    let targetX = 0.5;
    let targetY = 0.45;
    let curX = 0.5;
    let curY = 0.45;

    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        targetX = (e.clientX - rect.left) / rect.width;
        targetY = (e.clientY - rect.top) / rect.height;
      }
    };

    window.addEventListener("resize", resize, { passive: true });
    if (motionOk) {
      window.addEventListener("pointermove", onPointer, { passive: true });
    }

    let raf = 0;
    const t0 = performance.now();
    let curLight = lightRef.current ? 1.0 : 0.0;

    const draw = (now: number) => {
      if (document.hidden) {
        if (motionOk) raf = requestAnimationFrame(draw);
        return;
      }
      curX += (targetX - curX) * 0.06;
      curY += (targetY - curY) * 0.06;
      const targetLight = lightRef.current ? 1.0 : 0.0;
      curLight += (targetLight - curLight) * (motionOk ? 0.1 : 1.0);

      gl!.uniform2f(uRes, width, height);
      gl!.uniform1f(uTime, motionOk ? (now - t0) * 0.001 : 3.2);
      gl!.uniform2f(uMouse, curX, curY);
      gl!.uniform1f(uLight, curLight);
      gl!.drawArrays(gl!.TRIANGLES, 0, 6);

      if (motionOk) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      gl?.deleteBuffer(buf);
      gl?.deleteProgram(prog);
      gl?.deleteShader(vs);
      gl?.deleteShader(fs);
    };
  }, [motionOk]);

  return (
    <div aria-hidden className={`ambient-canvas ${className}`} style={{ position: fixed ? "fixed" : "absolute" }}>
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="grain" />
    </div>
  );
}

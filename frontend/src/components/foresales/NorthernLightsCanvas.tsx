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
 * Domain-warped silk curtain / Northern Lights shader:
 * - Pitch-obsidian valleys (#020302) for dramatic depth and high contrast
 * - Flowing electric emerald silk curtains (#0B8A34 -> #1CE858 -> #8CFFA8)
 * - Sweeping burnt-amber / copper silk folds (#7C2D08 -> #D96B12 -> #F59E0B)
 * - Smooth cursor-reactive fluid warp + warm cream/sage palette in Light theme (u_light = 1.0)
 */
const FRAG = `
precision highp float;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_light;

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

// Smooth 2D gradient (Perlin) noise with quintic interpolation — zero grid facets or polygon creases
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

  float a = dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));

  return 0.5 + 0.5 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

mat2 rot(float a) {
  float s = sin(a), c = cos(a);
  return mat2(c, -s, s, c);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 m = rot(0.58);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = m * p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  // Subtle fluid displacement around the cursor (northern lights bend smoothly near pointer)
  vec2 mp = vec2((u_mouse.x - 0.5) * aspect, (1.0 - u_mouse.y) - 0.5);
  vec2 d = p - mp;
  float mDist = length(d);
  float mPull = exp(-mDist * mDist * 4.2);
  p -= d * mPull * 0.11;

  float t = u_time * 0.22;

  // Domain-warped flowing silk coordinates (smooth, crease-free warp)
  vec2 q = vec2(
    fbm(p * 1.35 + vec2(t * 0.45, -t * 0.28)),
    fbm(p * 1.35 + vec2(-t * 0.35, t * 0.40) + 4.3)
  );
  vec2 r = vec2(
    fbm(p * 1.75 + 1.45 * q + vec2(1.7, 9.2) + t * 0.35),
    fbm(p * 1.75 + 1.45 * q + vec2(8.3, 2.8) - t * 0.30)
  );

  // Primary diagonal emerald northern-lights curtain folds (silky Gaussian ribbons, zero cusp artifacts)
  float wave1 = sin((p.x * 2.0 - p.y * 1.6) + r.x * 2.4 + q.y * 1.5 - t * 1.0);
  float ridge1 = exp(-wave1 * wave1 * 3.6);
  float sheen1 = exp(-pow(wave1 + 0.14, 2.0) * 9.0);

  // Secondary sweeping aurora curtain (upper-right to lower-left)
  float wave2 = sin((p.x * 1.35 + p.y * 2.2) - r.y * 2.2 + q.x * 1.4 + t * 0.8);
  float ridge2 = exp(-wave2 * wave2 * 4.2);
  float sheen2 = exp(-pow(wave2 - 0.10, 2.0) * 10.0);

  // Warm burnt-amber / copper silk folds
  float waveAmber = sin((p.x * 1.65 + p.y * 1.25) + r.x * 1.9 - r.y * 1.6 + t * 0.65 + 1.9);
  float amberFold = exp(-waveAmber * waveAmber * 4.6);

  // Spatial envelope so dark obsidian valleys stay dramatic and text stays crisp
  float envEmerald = smoothstep(0.12, 0.88, fbm(p * 1.15 + q * 0.9 - t * 0.18));
  float envAmber = smoothstep(0.30, 0.92, fbm(p * 1.25 - r * 0.75 + vec2(5.1, 2.4)));

  float emCore = (ridge1 * 0.95 + ridge2 * 0.72) * (0.42 + 0.82 * envEmerald);
  float emCrest = (sheen1 * 0.85 + sheen2 * 0.65) * (0.35 + 0.85 * envEmerald);
  float ambCore = amberFold * envAmber * 0.85;

  // Extra cursor aurora bloom on the silk curtains
  emCrest += mPull * 0.14 * (ridge1 + ridge2);

  // Pitch-obsidian emerald silk dark theme
  vec3 darkCol = vec3(0.008, 0.013, 0.009);
  vec3 deepGreen = vec3(0.024, 0.24, 0.082);
  vec3 neonEmerald = vec3(0.095, 0.86, 0.30);
  vec3 silkHighlight = vec3(0.56, 1.0, 0.68);
  vec3 burntCopper = vec3(0.46, 0.17, 0.025);
  vec3 warmAmber = vec3(0.92, 0.46, 0.07);

  darkCol += deepGreen * smoothstep(0.06, 0.78, emCore) * 0.92;
  darkCol += neonEmerald * pow(clamp(emCore, 0.0, 1.15), 1.55) * 0.70;
  darkCol += silkHighlight * clamp(emCrest, 0.0, 1.0) * 0.34;

  float valley = smoothstep(0.18, 0.72, r.y * (1.0 - ridge1 * 0.75));
  darkCol *= mix(1.0, 0.32, valley * 0.65);

  darkCol += burntCopper * ambCore * 0.95;
  darkCol += warmAmber * pow(clamp(ambCore, 0.0, 1.0), 1.9) * 0.62;

  float vig = smoothstep(1.28, 0.28, length(p * vec2(0.88, 1.04)));
  darkCol *= mix(0.48, 1.04, vig);
  // Keep the glow calm behind the navbar: fade the top band, let the colour live lower on the page
  darkCol *= mix(1.0, 0.38, smoothstep(0.66, 0.97, uv.y));

  // Luminous Porcelain-White Silk Light Theme (inspired by flowing pearlescent silk in white light)
  vec3 porcelainTop = vec3(0.992, 0.996, 1.000);
  vec3 porcelainLow = vec3(0.946, 0.964, 0.986);
  vec3 iceMint = vec3(0.18, 0.80, 0.58);
  vec3 skyPearl = vec3(0.36, 0.72, 0.98);
  vec3 silkWhite = vec3(1.0, 1.0, 1.0);

  vec3 lightCol = mix(porcelainLow, porcelainTop, clamp(uv.y * 0.65 + r.y * 0.35 + 0.12, 0.0, 1.0));
  // Soft pearlescent ice-mint primary silk fold
  float lRibbon1 = smoothstep(0.08, 0.95, emCore);
  lightCol = mix(lightCol, mix(lightCol, iceMint, 0.22), lRibbon1 * 0.58);
  // Subtle sky-pearl secondary silk fold
  float lRibbon2 = smoothstep(0.10, 0.90, ambCore + ridge2 * 0.32 * envEmerald);
  lightCol = mix(lightCol, mix(lightCol, skyPearl, 0.18), lRibbon2 * 0.52);
  // Crisp pure-white specular silk crests & cursor-reactive pearl sheen
  lightCol = mix(lightCol, silkWhite, clamp(emCrest * 0.36 + mPull * 0.18, 0.0, 0.45));

  vec3 col = mix(darkCol, lightCol, clamp(u_light, 0.0, 1.0));
  col += (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.010;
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

/**
 * Full-bleed GPU Northern Lights silk curtain background.
 * Automatically degrades to CSS `.ambient-canvas` when WebGL is unavailable (e.g., jsdom tests).
 */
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
      // Balanced 0.85x scale (capped at 1.0 DPR) keeps smooth silk waves sharp and fast at 120Hz
      const scale = Math.min(window.devicePixelRatio || 1, 1.0) * 0.85;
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
    let targetY = 0.38;
    let curX = 0.5;
    let curY = 0.38;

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
      const hasVt = typeof (document as Document & { startViewTransition?: unknown }).startViewTransition === "function";
      curLight += (targetLight - curLight) * (!motionOk || hasVt ? 1.0 : 0.14);

      gl!.uniform2f(uRes, width, height);
      gl!.uniform1f(uTime, motionOk ? (now - t0) * 0.001 : 4.2);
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
      <canvas ref={canvasRef} className="block h-full w-full object-cover" />
      <div className="grain" />
    </div>
  );
}

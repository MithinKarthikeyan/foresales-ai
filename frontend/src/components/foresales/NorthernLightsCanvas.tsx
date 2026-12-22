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
 * Domain-warped silk curtain / Northern Lights shader replicating the reference video:
 * - Pitch-obsidian valleys (#020302) for dramatic depth and high contrast
 * - Sharp, folded electric neon-emerald silk curtains (#0B8A34 -> #1CE858 -> #8CFFA8)
 * - Sweeping burnt-amber / copper silk folds (#7C2D08 -> #D96B12 -> #F59E0B)
 * - Smooth cursor-proximity fluid warp + warm cream palette in Light theme (u_light = 1.0)
 */
const FRAG = `
precision highp float;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_light;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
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

  // Domain-warped flowing silk coordinates
  vec2 q = vec2(
    fbm(p * 1.55 + vec2(t * 0.55, -t * 0.35)),
    fbm(p * 1.55 + vec2(-t * 0.42, t * 0.48) + 4.3)
  );
  vec2 r = vec2(
    fbm(p * 2.15 + 2.2 * q + vec2(1.7, 9.2) + t * 0.45),
    fbm(p * 2.15 + 2.2 * q + vec2(8.3, 2.8) - t * 0.38)
  );

  // Primary diagonal emerald northern-lights curtain folds (sharp luminous silk ridges)
  float wave1 = sin((p.x * 2.35 - p.y * 1.85) + r.x * 4.8 + q.y * 2.4 - t * 1.15);
  float ridge1 = pow(clamp(1.0 - abs(wave1), 0.0, 1.0), 3.1);
  float sheen1 = pow(clamp(1.0 - abs(wave1 + 0.12), 0.0, 1.0), 9.0);

  // Secondary sweeping aurora curtain (upper-right to lower-left)
  float wave2 = sin((p.x * 1.55 + p.y * 2.65) - r.y * 4.4 + q.x * 2.1 + t * 0.92);
  float ridge2 = pow(clamp(1.0 - abs(wave2), 0.0, 1.0), 3.6);
  float sheen2 = pow(clamp(1.0 - abs(wave2 - 0.08), 0.0, 1.0), 10.0);

  // Warm burnt-amber / copper silk folds (weaving through lower & side valleys like the video)
  float waveAmber = sin((p.x * 1.9 + p.y * 1.45) + r.x * 3.6 - r.y * 2.9 + t * 0.72 + 1.9);
  float amberFold = pow(clamp(1.0 - abs(waveAmber), 0.0, 1.0), 4.0);

  // Spatial envelope so dark obsidian valleys stay dramatic and text stays crisp
  float envEmerald = smoothstep(0.12, 0.88, fbm(p * 1.15 + q * 0.9 - t * 0.18));
  float envAmber = smoothstep(0.30, 0.92, fbm(p * 1.25 - r * 0.75 + vec2(5.1, 2.4)));

  float emCore = (ridge1 * 0.95 + ridge2 * 0.72) * (0.42 + 0.82 * envEmerald);
  float emCrest = (sheen1 * 0.85 + sheen2 * 0.65) * (0.35 + 0.85 * envEmerald);
  float ambCore = amberFold * envAmber * 0.85;

  // Extra cursor aurora bloom on the silk curtains
  emCrest += mPull * 0.14 * (ridge1 + ridge2);

  if (u_light < 0.5) {
    // Pitch-obsidian base matching Detent reference video
    vec3 col = vec3(0.008, 0.013, 0.009);

    vec3 deepGreen = vec3(0.024, 0.24, 0.082);
    vec3 neonEmerald = vec3(0.095, 0.86, 0.30);
    vec3 silkHighlight = vec3(0.56, 1.0, 0.68);

    vec3 burntCopper = vec3(0.46, 0.17, 0.025);
    vec3 warmAmber = vec3(0.92, 0.46, 0.07);

    col += deepGreen * smoothstep(0.05, 0.75, emCore) * 0.95;
    col += neonEmerald * pow(clamp(emCore, 0.0, 1.25), 1.45) * 0.88;
    col += silkHighlight * clamp(emCrest, 0.0, 1.0) * 0.56;

    // Carve deep obsidian shadow valleys so silk folds stay razor-defined, not washed out
    float valley = smoothstep(0.18, 0.72, r.y * (1.0 - ridge1 * 0.75));
    col *= mix(1.0, 0.32, valley * 0.65);

    col += burntCopper * ambCore * 0.95;
    col += warmAmber * pow(clamp(ambCore, 0.0, 1.0), 1.9) * 0.62;

    // Subtle edge vignette matching the video frame
    float vig = smoothstep(1.28, 0.28, length(p * vec2(0.88, 1.04)));
    col *= mix(0.48, 1.04, vig);

    // Subtle organic dithering to eliminate 8-bit banding across dark silk gradients
    col += (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.012;

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  } else {
    // Warm Cream Light Theme counterpart (#F6EFE2 base with soft emerald-sage & warm amber silk ribbons)
    vec3 creamBase = vec3(0.965, 0.938, 0.888);
    vec3 warmBeige = vec3(0.925, 0.882, 0.804);
    vec3 sageSilk = vec3(0.16, 0.74, 0.36);
    vec3 amberSilk = vec3(0.90, 0.54, 0.12);

    vec3 col = mix(creamBase, warmBeige, clamp(r.y * 0.7, 0.0, 1.0));
    col = mix(col, mix(col, sageSilk, 0.26), clamp(emCore * 0.75, 0.0, 1.0));
    col += vec3(0.18, 0.45, 0.24) * clamp(emCrest, 0.0, 1.0) * 0.10;
    col = mix(col, mix(col, amberSilk, 0.24), clamp(ambCore * 0.85, 0.0, 1.0));
    col += (hash(gl_FragCoord.xy) - 0.5) * 0.006;

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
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
      // Silk waves are smooth gradients, so 0.65x internal scale upscaled bilinearly is razor-smooth and super fast
      const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.65;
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

    const draw = (now: number) => {
      if (document.hidden) {
        if (motionOk) raf = requestAnimationFrame(draw);
        return;
      }
      curX += (targetX - curX) * 0.06;
      curY += (targetY - curY) * 0.06;

      gl!.uniform2f(uRes, width, height);
      gl!.uniform1f(uTime, motionOk ? (now - t0) * 0.001 : 4.2);
      gl!.uniform2f(uMouse, curX, curY);
      gl!.uniform1f(uLight, isLight ? 1.0 : 0.0);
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
  }, [isLight, motionOk]);

  return (
    <div aria-hidden className={`ambient-canvas ${className}`} style={{ position: fixed ? "fixed" : "absolute" }}>
      <canvas ref={canvasRef} className="block h-full w-full object-cover" />
      <div className="grain" />
    </div>
  );
}

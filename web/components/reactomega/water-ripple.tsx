"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

/** Anything the browser can upload as a texture, or a URL. */
export type WaterFloor = string | HTMLImageElement | HTMLCanvasElement;

export interface WaterRippleProps {
  /** How long ripples last, 0 to 1. @default 0.985 */
  damping?: number;
  /** Size of one simulation cell in px. Smaller is finer and slower. @default 4 */
  cell?: number;
  /** Colour the water turns white light. Paler is clearer water. @default "#bfe3df" */
  color?: string;
  /** What lies on the bottom: `"tiles"`, `"stone"`, or a picture to cover it with. @default "tiles" */
  floor?: "tiles" | "stone" | WaterFloor;
  /** How deep the water is, 0.1 to 1. Deeper bends the floor more. @default 0.42 */
  depth?: number;
  /** Strength of the breeze that keeps the light moving, 0 to 1. At 0 the water goes still. @default 0.4 */
  breeze?: number;
  /** What a screen reader calls it. @default "A shallow pool of water" */
  label?: string;
  /** Extra class names for the canvas. */
  className?: string;
}

const UNIT = 400; // px per world unit, so waves and tiles keep their size
const SUN = (() => {
  const v = [-0.42, 0.5, 1];
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
})();

function rgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.replace(/./g, "$&$&");
  const n = /^[0-9a-f]{6}$/i.test(h) ? parseInt(h, 16) : 0xa9d6d3;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const HEAD = `#version 300 es
precision highp float;
uniform vec2 uSize;        // canvas in world units
uniform float uTime, uBreeze, uDepth;
uniform vec3 uSun;
uniform sampler2D uSlope;  // slope of the simulated surface

// Breeze: a handful of long, slow waves crossing at uneven angles. Summed as
// slopes, because slope is all that light cares about.
vec2 breeze(vec2 p) {
  vec2 s = vec2(0.0);
  p += 0.10 * vec2(sin(p.y * 3.1 + uTime * 0.17), sin(p.x * 2.7 - uTime * 0.13));
  p += 0.035 * vec2(sin(p.y * 9.7 + p.x * 4.0 - uTime * 0.31), sin(p.x * 8.3 - p.y * 5.0 + uTime * 0.27));
  float a = 0.6, k = 8.0, amp = 0.052;
  for (int i = 0; i < 8; i++) {
    vec2 d = vec2(cos(a), sin(a));
    float ph = dot(p, d) * k + uTime * sqrt(k) * 0.52 + float(i) * 1.7;
    s += d * cos(ph + 0.9 * sin(dot(p, d.yx) * k * 0.31 + uTime * 0.21)) * amp;
    a += 2.399; k *= 1.21; amp *= 0.93;
  }
  return s * uBreeze;
}
// B-spline lookup in four taps; plain bilinear shows the grid in the glints.
vec2 rippleAt(vec2 p) {
  vec2 res = vec2(textureSize(uSlope, 0));
  vec2 t = p / uSize * res - 0.5, i = floor(t), f = t - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w3 = f * f * f / 6.0;
  vec2 w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 q0 = (i - 0.5 + w1 / a) / res, q1 = (i + 1.5 + w3 / b) / res;
  return (texture(uSlope, q0).rg * a.x + texture(uSlope, vec2(q1.x, q0.y)).rg * b.x) * a.y
       + (texture(uSlope, vec2(q0.x, q1.y)).rg * a.x + texture(uSlope, q1).rg * b.x) * b.y;
}
vec2 slopeAt(vec2 p) { return rippleAt(p) + breeze(p); }
`;

const SCREEN_VS = `#version 300 es
void main() { gl_Position = vec4(vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0, 0.0, 1.0); }`;

// Caustics, the honest way: a sheet of sunlight is laid on the surface as a
// mesh, every vertex is refracted down to the floor, and wherever the mesh
// bunches up the floor is brighter by exactly that ratio.
const LIGHT_VS = `${HEAD}
uniform ivec2 uGrid;
out vec2 vFrom, vTo;
const ivec2 Q[6] = ivec2[6](ivec2(0,0), ivec2(1,0), ivec2(0,1), ivec2(0,1), ivec2(1,0), ivec2(1,1));
void main() {
  int cell = gl_VertexID / 6;
  vec2 g = vec2(ivec2(cell % uGrid.x, cell / uGrid.x) + Q[gl_VertexID % 6]) / vec2(uGrid);
  vec2 p = (g * 1.24 - 0.12) * uSize;
  vec2 s = slopeAt(p);
  vec3 straight = refract(-uSun, vec3(0.0, 0.0, 1.0), 0.75);
  vec3 bent = refract(-uSun, normalize(vec3(-s, 1.0)), 0.75);
  vec2 to = p + (bent.xy / -bent.z - straight.xy / -straight.z) * uDepth * 3.1;
  vFrom = p; vTo = to;
  gl_Position = vec4(to / uSize * 2.0 - 1.0, 0.0, 1.0);
}`;
const LIGHT_FS = `#version 300 es
precision highp float;
in vec2 vFrom, vTo;
out vec4 frag;
void main() {
  float a = abs(dFdx(vFrom.x) * dFdy(vFrom.y) - dFdx(vFrom.y) * dFdy(vFrom.x));
  float b = abs(dFdx(vTo.x) * dFdy(vTo.y) - dFdx(vTo.y) * dFdy(vTo.x));
  frag = vec4(min(a / max(b, 1e-9), 14.0) * 0.12);
}`;

const WATER_FS = `${HEAD}
uniform vec2 uPixels;
uniform vec3 uTint;
uniform float uKind;       // 0 tiles, 1 stone, 2 picture
uniform vec2 uCover;       // cover-fit scale for the picture
uniform sampler2D uLight, uPicture;
out vec4 frag;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }

vec3 bottom(vec2 p, float blur) {
  if (uKind > 1.5) {
    vec3 c = texture(uPicture, (vec2(p.x, uSize.y - p.y) / uSize - 0.5) * uCover + 0.5).rgb;
    return c * c;
  }
  if (uKind > 0.5) {
    float bed = fbm(p * vec2(2.2, 5.0) + fbm(p * 3.0) * 1.4);
    float vein = 1.0 - smoothstep(0.0, 0.035, abs(fbm(p * 1.7 + 9.0) - 0.47));
    vec3 c = mix(vec3(0.60, 0.555, 0.47), vec3(0.82, 0.79, 0.71), smoothstep(0.25, 0.75, bed));
    return c * (0.93 + 0.12 * noise(p * 90.0)) * (1.0 - 0.16 * vein);
  }
  // Hand-set tesserae: slightly uneven joints, every tile its own glaze.
  vec2 t = p / 0.064;
  t += (vec2(noise(p * 6.0), noise(p * 6.0 + 31.0)) - 0.5) * 0.14;
  vec2 id = floor(t), f = fract(t) - 0.5;
  float n = hash(id);
  float w = max(fwidth(t.x), blur);
  float d = max(abs(f.x), abs(f.y)) + 0.05 * dot(f, f);
  float tile = 1.0 - smoothstep(0.452 - w, 0.452 + w, d);
  vec3 glaze = mix(vec3(0.70, 0.78, 0.755), vec3(0.86, 0.885, 0.845), n);
  if (hash(id + 71.0) > 0.93) glaze *= vec3(0.80, 0.93, 0.95);
  glaze *= 0.95 + 0.07 * (f.y - f.x) + 0.07 * noise(p * 30.0 + n * 40.0);
  return mix(vec3(0.50, 0.52, 0.49), glaze, tile);
}

float glow(vec2 q) {
  vec2 t = 1.3 / vec2(textureSize(uLight, 0));
  return (texture(uLight, q).r * 2.0 + texture(uLight, q + t).r + texture(uLight, q - t).r
        + texture(uLight, q + vec2(t.x, -t.y)).r + texture(uLight, q + vec2(-t.x, t.y)).r) / 0.72;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uPixels;
  vec2 p = uv * uSize;
  vec2 s = slopeAt(p);
  vec3 N = normalize(vec3(-s, 1.0));
  vec3 I = normalize(vec3((uv - 0.5) * uSize * 0.22, -1.0));

  vec3 rg = refract(I, N, 0.75);
  vec3 rb = refract(I, N, 0.744);
  vec3 flat_ = refract(I, vec3(0.0, 0.0, 1.0), 0.75);
  float bend = uDepth * 1.25;
  vec2 g = p + (rg.xy / -rg.z - flat_.xy / -flat_.z) * bend;
  vec2 b = p + (rb.xy / -rb.z - flat_.xy / -flat_.z) * bend;

  vec3 floor_ = bottom(g, 0.02);
  vec2 lg = clamp(g / uSize, 0.0, 1.0), lb = clamp(b / uSize, 0.0, 1.0);
  float c0 = glow(lg);
  float c1 = glow(mix(lg, lb, 2.4));
  vec3 sun = vec3(c1, c0, c0 * 0.5 + c1 * 0.5);

  // The rim throws a shadow on the floor from the sunny sides.
  float reach = uDepth * 0.62;
  float left = smoothstep(-0.02, 0.05, g.x - reach * 0.42 + 0.02 * c0);
  float top = smoothstep(-0.02, 0.05, uSize.y - g.y - reach * 0.5 + 0.02 * c0);
  float open = left * top;
  float corner = min(min(g.x, uSize.x - g.x), min(g.y, uSize.y - g.y));
  float ao = 0.72 + 0.28 * smoothstep(0.0, 0.22, corner);

  vec3 warm = vec3(1.0, 0.965, 0.89), air = vec3(0.70, 0.83, 0.93);
  vec3 lit = air * 0.42 * ao + warm * open * (0.06 + 0.66 * pow(max(sun, 0.0), vec3(1.15)));
  vec3 col = floor_ * lit;

  // Two trips through the water: sunlight down, and back up to the eye.
  col *= pow(max(uTint, 0.02), vec3(1.0 + uDepth * 2.2));

  float F = 0.02 + 0.98 * pow(1.0 - max(dot(-I, N), 0.0), 5.0);
  vec3 R = reflect(I, N);
  vec3 sky = mix(vec3(0.80, 0.88, 0.95), vec3(0.42, 0.62, 0.82), smoothstep(0.55, 1.0, R.z));
  sky += vec3(0.5) * smoothstep(0.15, 0.75, dot(R.xy, normalize(vec2(-0.6, 0.8))));
  col = mix(col, sky, clamp(F * 1.6, 0.0, 1.0));
  // Soft sheen of the bright side of the sky on tilted water, then the sun itself.
  float lean = dot(N.xy, uSun.xy);
  col += vec3(0.95, 0.98, 1.0) * max(lean, 0.0) * 0.22;
  col *= 1.0 + min(lean, 0.0) * 0.7;
  float hot = max(dot(R, uSun), 0.0);
  col += warm * (smoothstep(0.985, 0.999, hot) * 1.5 + pow(hot, 40.0) * 0.10);

  col = col / (1.0 + col * 0.12) * 1.12;
  frag = vec4(sqrt(clamp(col, 0.0, 1.0)), 1.0);
}`;

/**
 * WaterRipple: shallow water over a floor you can see. Touch it and a drop
 * falls; drag and you leave a wake. Ripples are a height field on a small grid
 * stepped on the CPU, and the GPU turns its slopes into refraction, caustics
 * and glints. The floor can be tiles, stone, or any picture.
 *
 * It rests off screen, and with `breeze={0}` whenever the water is still.
 * Reduced motion gets one still frame, and without WebGL2 the floor picture or
 * a flat colour stands in.
 */
export function WaterRipple({
  damping = 0.985,
  cell = 4,
  color = "#bfe3df",
  floor = "tiles",
  depth = 0.42,
  breeze = 0.4,
  label = "A shallow pool of water",
  className,
}: WaterRippleProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [flatOnly, setFlatOnly] = useState(false);
  const reduced = usePrefersReducedMotion();
  const live = useRef({ damping, color, floor, depth, breeze });
  live.current = { damping, color, floor, depth, breeze };
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    setFlatOnly(!gl);

    let w = 0;
    let h = 0;
    let nx = 0;
    let ny = 0;
    let height = new Float32Array(0);
    let speed = new Float32Array(0);
    let slope = new Float32Array(0);
    let raf = 0;
    let last = 0;
    let carry = 0;
    let time = 14;
    let calm = 99;
    let seen = true;
    let dead = false;
    let picture: HTMLImageElement | HTMLCanvasElement | null = null;
    let asked: unknown;

    /* ---- surface ---- */
    const grid = () => {
      const c = Math.max(2, cell, Math.sqrt((w * h) / 42000));
      nx = Math.max(16, Math.round(w / c));
      ny = Math.max(16, Math.round(h / c));
      height = new Float32Array(nx * ny);
      speed = new Float32Array(nx * ny);
      slope = new Float32Array(nx * ny * 2);
    };
    const step = (keep: number) => {
      let energy = 0;
      for (let y = 0; y < ny; y++) {
        const up = y > 0 ? -nx : 0;
        const dn = y < ny - 1 ? nx : 0;
        for (let x = 0; x < nx; x++) {
          const i = y * nx + x;
          const l = x > 0 ? -1 : 0;
          const r = x < nx - 1 ? 1 : 0;
          // Nine-point Laplacian, so a ring stays round on a square grid.
          const side = height[i + up] + height[i + dn] + height[i + l] + height[i + r];
          const diag = height[i + up + l] + height[i + up + r] + height[i + dn + l] + height[i + dn + r];
          speed[i] = (speed[i] + (side * 0.2 + diag * 0.05 - height[i]) * 0.62) * keep;
        }
      }
      for (let i = 0; i < height.length; i++) {
        height[i] = (height[i] + speed[i]) * 0.9996;
        energy += speed[i] * speed[i];
      }
      return energy / height.length;
    };
    /** Push the surface down at a point and pile the same water up around it. */
    const drop = (px: number, py: number, radius: number, force: number) => {
      const cx = (px / w) * nx;
      const cy = (1 - py / h) * ny;
      const r = Math.max(1.5, (radius / w) * nx);
      const reach = Math.ceil(r * 3);
      for (let y = Math.max(0, Math.floor(cy) - reach); y <= Math.min(ny - 1, cy + reach); y++)
        for (let x = Math.max(0, Math.floor(cx) - reach); x <= Math.min(nx - 1, cx + reach); x++) {
          const d = ((x - cx) ** 2 + (y - cy) ** 2) / (r * r);
          height[y * nx + x] -= force * (1 - d) * Math.exp(-d);
        }
      calm = 0;
      wake();
    };
    const tilt = () => {
      const kx = (nx * UNIT) / w / 2;
      const ky = (ny * UNIT) / h / 2;
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const i = y * nx + x;
          slope[i * 2] = (height[x < nx - 1 ? i + 1 : i] - height[x > 0 ? i - 1 : i]) * kx;
          slope[i * 2 + 1] = (height[y < ny - 1 ? i + nx : i] - height[y > 0 ? i - nx : i]) * ky;
        }
    };

    /* ---- gl ---- */
    type Prog = { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null };
    let light: Prog | null = null;
    let water: Prog | null = null;
    let vao: WebGLVertexArrayObject | null = null;
    let slopeTex: WebGLTexture | null = null;
    let lightTex: WebGLTexture | null = null;
    let picTex: WebGLTexture | null = null;
    let fbo: WebGLFramebuffer | null = null;
    let lw = 0;
    let lh = 0;
    let slopeSize = "";

    const make = (vs: string, fs: string): Prog | null => {
      const p = gl!.createProgram();
      if (!p) return null;
      for (const [type, src] of [[gl!.VERTEX_SHADER, vs], [gl!.FRAGMENT_SHADER, fs]] as const) {
        const s = gl!.createShader(type);
        if (!s) return null;
        gl!.shaderSource(s, src);
        gl!.compileShader(s);
        if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS) && !gl!.isContextLost()) console.error("[WaterRipple] " + gl!.getShaderInfoLog(s));
        gl!.attachShader(p, s);
        gl!.deleteShader(s);
      }
      gl!.linkProgram(p);
      if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) return null;
      const memo = new Map<string, WebGLUniformLocation | null>();
      return { p, u: (n) => (memo.has(n) ? memo.get(n)! : (memo.set(n, gl!.getUniformLocation(p, n)), memo.get(n)!)) };
    };
    const texture = (filter: number) => {
      const t = gl!.createTexture();
      gl!.bindTexture(gl!.TEXTURE_2D, t);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, filter);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
      return t;
    };
    const uploadPicture = () => {
      if (!gl || !water || !picture) return;
      gl.activeTexture(gl.TEXTURE2);
      picTex ??= texture(gl.LINEAR_MIPMAP_LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, picTex);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
        gl.generateMipmap(gl.TEXTURE_2D);
      } catch {
        picture = null; // a cross-origin picture without CORS headers
      }
    };
    const build = () => {
      if (!gl || gl.isContextLost()) return;
      light = make(LIGHT_VS, LIGHT_FS);
      water = make(SCREEN_VS, WATER_FS);
      vao = gl.createVertexArray();
      gl.activeTexture(gl.TEXTURE0);
      slopeTex = texture(gl.LINEAR);
      slopeSize = "";
      gl.activeTexture(gl.TEXTURE1);
      lightTex = texture(gl.LINEAR);
      lw = 0;
      fbo = gl.createFramebuffer();
      picTex = null;
      uploadPicture();
    };

    const flat = () => {
      const x = canvas.getContext("2d");
      if (!x) return;
      x.fillStyle = live.current.color;
      x.fillRect(0, 0, canvas.width, canvas.height);
      if (picture) {
        const pw = (picture as HTMLImageElement).naturalWidth || picture.width;
        const ph = (picture as HTMLImageElement).naturalHeight || picture.height;
        const k = Math.max(canvas.width / pw, canvas.height / ph);
        x.globalCompositeOperation = "multiply";
        x.drawImage(picture, (canvas.width - pw * k) / 2, (canvas.height - ph * k) / 2, pw * k, ph * k);
        x.globalCompositeOperation = "source-over";
      }
    };

    const render = () => {
      if (!w) return;
      if (!gl) return flat();
      if (!light || !water || gl.isContextLost()) return;
      const s = live.current;
      const size = [w / UNIT, h / UNIT];
      const common = (p: Prog) => {
        gl.useProgram(p.p);
        gl.uniform2f(p.u("uSize"), size[0], size[1]);
        gl.uniform1f(p.u("uTime"), time);
        gl.uniform1f(p.u("uBreeze"), Math.max(0, s.breeze) * 1.7);
        gl.uniform1f(p.u("uDepth"), Math.min(1, Math.max(0.05, s.depth)));
        gl.uniform3f(p.u("uSun"), SUN[0], SUN[1], SUN[2]);
        gl.uniform1i(p.u("uSlope"), 0);
      };
      tilt();
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, slopeTex);
      if (slopeSize !== `${nx},${ny}`) {
        slopeSize = `${nx},${ny}`;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, nx, ny, 0, gl.RG, gl.FLOAT, slope);
      } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RG, gl.FLOAT, slope);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, lightTex);
      const tw = Math.min(1024, Math.round(canvas.width * 0.75));
      const th = Math.max(1, Math.round((tw * h) / w));
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      if (tw !== lw || th !== lh) {
        lw = tw;
        lh = th;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, lw, lh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lightTex, 0);
      }
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.viewport(0, 0, lw, lh);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      common(light);
      const gx = Math.min(240, Math.max(60, Math.round(w / 3.2)));
      const gy = Math.min(200, Math.max(40, Math.round(h / 3.2)));
      gl.uniform2i(light.u("uGrid"), gx, gy);
      gl.drawArrays(gl.TRIANGLES, 0, gx * gy * 6);
      gl.disable(gl.BLEND);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, lightTex);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, picTex);
      common(water);
      gl.uniform2f(water.u("uPixels"), canvas.width, canvas.height);
      const [r, g, b] = rgb(s.color);
      gl.uniform3f(water.u("uTint"), r, g, b);
      gl.uniform1i(water.u("uLight"), 1);
      gl.uniform1i(water.u("uPicture"), 2);
      gl.uniform1f(water.u("uKind"), picture && picTex ? 2 : s.floor === "stone" ? 1 : 0);
      if (picture) {
        const pr = ((picture as HTMLImageElement).naturalWidth || picture.width) / ((picture as HTMLImageElement).naturalHeight || picture.height);
        const cr = w / h;
        gl.uniform2f(water.u("uCover"), Math.min(1, cr / pr), Math.min(1, pr / cr));
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    /* ---- loop ---- */
    const frame = (now: number) => {
      raf = 0;
      if (dead || !seen || document.hidden) return;
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
      last = now;
      time += dt;
      carry += dt;
      while (carry > 0) {
        carry -= 1 / 120;
        if (calm < 60) calm = step(Math.sqrt(Math.min(0.9999, live.current.damping))) < 1e-13 ? calm + 1 : 0;
      }
      render();
      if (live.current.breeze > 0 || calm < 60) wake();
      else last = 0;
    };
    const wake = () => {
      if (!raf && !dead && gl && !reduced) raf = requestAnimationFrame(frame);
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.round(r.width * px);
      const ch = Math.round(r.height * px);
      if (cw === canvas.width && ch === canvas.height && w) return;
      canvas.width = cw;
      canvas.height = ch;
      w = r.width;
      h = r.height;
      grid();
      if (reduced) {
        // A still that shows what it is: one drop, a third of a second old.
        drop(w * 0.62, h * 0.42, 13, 0.0075);
        for (let i = 0; i < 96; i++) step(0.995);
      }
      render();
      wake();
    };

    refresh.current = () => {
      const f = live.current.floor;
      if (f !== asked) {
        asked = f;
        if (f === "tiles" || f === "stone") picture = null;
        else if (typeof f === "string") {
          const im = new Image();
          im.crossOrigin = "anonymous";
          im.onload = () => {
            if (dead || asked !== f) return;
            picture = im;
            uploadPicture();
            render();
          };
          im.src = f;
        } else {
          picture = f;
          uploadPicture();
        }
      }
      render();
      wake();
    };

    /* ---- hand ---- */
    const held = new Map<number, { x: number; y: number }>();
    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      const p = local(e);
      held.set(e.pointerId, p);
      drop(p.x, p.y, 11, 0.011);
    };
    const move = (e: PointerEvent) => {
      const p = local(e);
      const from = held.get(e.pointerId);
      held.set(e.pointerId, p);
      if (!from) return;
      const d = Math.hypot(p.x - from.x, p.y - from.y);
      if (d < 0.5 || d > 300) return;
      const pressed = e.pressure > 0 || e.buttons > 0;
      const steps = Math.min(12, Math.ceil(d / 6));
      for (let i = 1; i <= steps; i++)
        drop(from.x + ((p.x - from.x) * i) / steps, from.y + ((p.y - from.y) * i) / steps, pressed ? 10 : 8, ((pressed ? 0.0045 : 0.0016) * Math.min(1, d / 14)) / Math.sqrt(steps));
    };
    const leave = (e: PointerEvent) => held.delete(e.pointerId);
    const lift = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") held.delete(e.pointerId);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      if (!e.repeat) drop(w * (0.25 + Math.random() * 0.5), h * (0.25 + Math.random() * 0.5), 11, 0.011);
    };

    const lost = (e: Event) => {
      e.preventDefault();
      light = water = null;
    };
    const back = () => {
      build();
      render();
      wake();
    };
    build();
    resize();
    refresh.current();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      last = 0;
      if (seen) wake();
    });
    io.observe(canvas);
    const shown = () => {
      last = 0;
      if (!document.hidden) wake();
    };
    document.addEventListener("visibilitychange", shown);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", back);
    if (gl && !reduced) {
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerleave", leave);
      canvas.addEventListener("pointercancel", leave);
      canvas.addEventListener("pointerup", lift);
      canvas.addEventListener("keydown", key);
    }
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", shown);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("pointercancel", leave);
      canvas.removeEventListener("pointerup", lift);
      canvas.removeEventListener("keydown", key);
      refresh.current = () => {};
      if (gl) {
        // The context itself is left alone: the canvas hands back the same one
        // on the next mount, so losing it here would break that mount.
        [light, water].forEach((p) => p && gl.deleteProgram(p.p));
        [slopeTex, lightTex, picTex].forEach((t) => gl.deleteTexture(t));
        gl.deleteVertexArray(vao);
        gl.deleteFramebuffer(fbo);
      }
    };
  }, [cell, reduced]);

  useEffect(() => refresh.current(), [color, floor, depth, breeze]);

  const still = reduced || flatOnly;
  return (
    <canvas
      ref={ref}
      role={still ? "img" : "button"}
      tabIndex={still ? undefined : 0}
      aria-label={still ? label : `${label}. Press Enter to let a drop fall.`}
      className={cn(
        "block h-full w-full touch-pan-y select-none outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ro-fg,#16181a)]",
        className,
      )}
    />
  );
}

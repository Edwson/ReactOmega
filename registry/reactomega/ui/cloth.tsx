"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

/** Anything the browser can upload as a texture, or a URL. */
export type ClothPrint = string | HTMLImageElement | HTMLCanvasElement;

export interface ClothProps {
  className?: string;
  /** Points across the weave of the simulation. @default 52 */
  cols?: number;
  /** Points down the simulation. @default 38 */
  rows?: number;
  /** Weight of the fabric. @default 0.4 */
  gravity?: number;
  /** Constraint passes per step. More is stiffer and slower. @default 9 */
  iterations?: number;
  /** Velocity kept from step to step, 0 to 1. @default 0.985 */
  damping?: number;
  /** How close to the cloth a press has to land, in px. @default 44 */
  dragRadius?: number;
  /** Colour of the yarn. @default "#e2d8c6" */
  color?: string;
  /** Picture printed on the fabric. White areas stay plain cloth. */
  print?: ClothPrint;
  /** Width divided by height. Follows the print, or the container, when left out. */
  ratio?: number;
  /** Number of brass pins along the top edge. @default 4 */
  pins?: number;
  /** What a screen reader calls it. @default "A piece of cloth pinned to the wall" */
  label?: string;
}

const EYE = 5; // camera distance; the plane z = 0 is two units tall on screen
const WALL = -0.13;
const LIGHT = norm([-0.62, 0.86, 1.05]);

function norm(v: number[]) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function rgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.replace(/./g, "$&$&");
  const n = /^[0-9a-f]{6}$/i.test(h) ? parseInt(h, 16) : 0xe2d8c6;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/* ------------------------------------------------------------------ fabric */

/** Position-based verlet cloth in three dimensions. Knows nothing about drawing. */
function createFabric(cols: number, rows: number, width: number, height: number, pinCount: number) {
  const n = cols * rows;
  const p = new Float32Array(n * 3);
  const q = new Float32Array(n * 3); // previous positions
  const mass = new Float32Array(n).fill(1); // inverse mass, 0 = pinned
  const sx = width / (cols - 1);
  const sy = height / (rows - 1);
  const gather = 0.86; // pinned narrower than it is cut, which is what makes folds
  const top = height / 2 + 0.05;

  const pins: number[] = [];
  const k = Math.max(2, Math.min(cols, Math.round(pinCount)));
  for (let i = 0; i < k; i++) pins.push(Math.round((i / (k - 1)) * (cols - 1)));

  // Start already gathered: a wave deep enough that the arc length is right.
  const waves = (k - 1) * 1;
  const depth = (width / (waves * Math.PI)) * Math.sqrt(1 / (gather * gather) - 1) * 0.9;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = (r * cols + c) * 3;
      const u = c / (cols - 1);
      const v = r / (rows - 1);
      const wander = Math.sin(v * 2.3 + u * 5.1) * 0.22 * v;
      p[i] = (u - 0.5) * width * gather;
      p[i + 1] = top - r * sy;
      p[i + 2] = depth * Math.sin((u * waves + wander) * Math.PI * 2 - Math.PI / 2) * Math.min(1, v * 6 + 0.15) + 0.02;
    }
  for (const c of pins) {
    mass[c] = 0;
    p[c * 3 + 2] = 0;
  }
  q.set(p);

  const link = (a: number, b: number, rest: number, stiff: number) => {
    const wa = mass[a];
    const wb = mass[b];
    const w = wa + wb;
    if (!w) return;
    const i = a * 3;
    const j = b * 3;
    const dx = p[j] - p[i];
    const dy = p[j + 1] - p[i + 1];
    const dz = p[j + 2] - p[i + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    const f = ((d - rest) / d / w) * stiff;
    p[i] += dx * f * wa;
    p[i + 1] += dy * f * wa;
    p[i + 2] += dz * f * wa;
    p[j] -= dx * f * wb;
    p[j + 1] -= dy * f * wb;
    p[j + 2] -= dz * f * wb;
  };

  const diag = Math.hypot(sx, sy);
  /** Advances one 1/60 s step and returns the mean squared movement. */
  const step = (g: number, keep: number, passes: number) => {
    let motion = 0;
    for (let i = 0; i < n; i++) {
      if (!mass[i]) continue;
      const j = i * 3;
      const vx = (p[j] - q[j]) * keep;
      const vy = (p[j + 1] - q[j + 1]) * keep;
      const vz = (p[j + 2] - q[j + 2]) * keep;
      motion += vx * vx + vy * vy + vz * vz;
      q[j] = p[j];
      q[j + 1] = p[j + 1];
      q[j + 2] = p[j + 2];
      p[j] += vx;
      p[j + 1] += vy - g;
      p[j + 2] += vz;
    }
    for (let it = 0; it < passes; it++) {
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          if (r < rows - 1) link(i, i + cols, sy, 1);
          if (c < cols - 1) link(i, i + 1, sx, 1);
          if (r < rows - 1 && c < cols - 1) {
            link(i, i + cols + 1, diag, 0.35);
            link(i + 1, i + cols, diag, 0.35);
          }
          // Skipping a neighbour resists creasing, so folds stay round.
          if (c < cols - 3) link(i, i + 3, sx * 3, 0.07);
          if (r < rows - 3) link(i, i + cols * 3, sy * 3, 0.05);
        }
    }
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      if (p[j + 2] < WALL + 0.012) {
        p[j + 2] = WALL + 0.012;
        q[j] += (p[j] - q[j]) * 0.4; // drag against the wall
        q[j + 1] += (p[j + 1] - q[j + 1]) * 0.4;
      }
    }
    return motion / n;
  };

  return { p, q, mass, pins, step, n, cols, rows, sx, sy };
}
type Fabric = ReturnType<typeof createFabric>;

/** Smooth normals plus an occlusion term from how cupped the cloth is. */
function surface(f: Fabric, out: Float32Array) {
  const { p, cols, rows } = f;
  const at = (c: number, r: number) => (Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))) * 3;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const a = at(c - 1, r);
      const b = at(c + 1, r);
      const u = at(c, r - 1);
      const d = at(c, r + 1);
      const ax = p[b] - p[a], ay = p[b + 1] - p[a + 1], az = p[b + 2] - p[a + 2];
      const bx = p[u] - p[d], by = p[u + 1] - p[d + 1], bz = p[u + 2] - p[d + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const a4 = at(c - 4, r), b4 = at(c + 4, r);
      const i = (r * cols + c) * 3;
      const cup =
        ((p[a4] + p[b4]) / 2 - p[i]) * nx + ((p[a4 + 1] + p[b4 + 1]) / 2 - p[i + 1]) * ny + ((p[a4 + 2] + p[b4 + 2]) / 2 - p[i + 2]) * nz;
      const o = (r * cols + c) * 7;
      out[o] = p[i];
      out[o + 1] = p[i + 1];
      out[o + 2] = p[i + 2];
      out[o + 3] = nx;
      out[o + 4] = ny;
      out[o + 5] = nz;
      out[o + 6] = cup / (f.sx * 4);
    }
}

/* ----------------------------------------------------------------- shaders */

const HEAD = `#version 300 es
precision highp float;
`;

const LIGHT_SPACE = /* glsl */ `
uniform vec3 uL;
uniform float uSpan;
vec3 toLight(vec3 p) {
  vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), uL));
  vec3 y = cross(uL, x);
  return vec3(dot(p, x) / uSpan, dot(p, y) / uSpan, -dot(p, uL) * 0.25);
}`;

const SHADOW = /* glsl */ `
uniform highp sampler2D uDepth;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// Percentage-closer soft shadows: the further the blocker, the wider the blur.
float shade(vec3 p, float bias, float wide) {
  vec3 s = toLight(p) * 0.5 + 0.5;
  float turn = ign(gl_FragCoord.xy) * 6.2831;
  float near = 0.0, hits = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996 + turn, r = sqrt((float(i) + 0.5) / 12.0) * wide;
    float d = texture(uDepth, s.xy + r * vec2(cos(a), sin(a))).r;
    if (d < s.z - bias) { near += d; hits += 1.0; }
  }
  if (hits < 0.5) return 1.0;
  float gap = (s.z - near / hits) * 8.0;
  float rad = clamp(gap * 0.085, 0.0022, wide);
  float lit = 0.0;
  for (int i = 0; i < 28; i++) {
    float a = float(i) * 2.39996 + turn, r = sqrt((float(i) + 0.5) / 28.0) * rad;
    float d = texture(uDepth, s.xy + r * vec2(cos(a), sin(a))).r;
    lit += smoothstep(-bias * 1.6, -bias * 0.4, d - s.z);
  }
  return lit / 28.0;
}`;

const CAMERA = /* glsl */ `
uniform float uAspect;
vec4 project(vec3 p) {
  float w = (${EYE.toFixed(1)} - p.z) / ${EYE.toFixed(1)};
  return vec4(p.x / uAspect, p.y, (-p.z * 0.4) * w, w);
}`;

const DEPTH_VS = `${HEAD}${LIGHT_SPACE}
layout(location=0) in vec3 aPos;
void main() { gl_Position = vec4(toLight(aPos), 1.0); }`;
const DEPTH_FS = `${HEAD}void main() {}`;

const CLOTH_VS = `${HEAD}${CAMERA}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in float aCup;
layout(location=3) in vec2 aUv;
out vec3 vPos; out vec3 vNor; out float vCup; out vec2 vUv;
void main() { vPos = aPos; vNor = aNor; vCup = aCup; vUv = aUv; gl_Position = project(aPos); }`;

const CLOTH_FS = `${HEAD}${LIGHT_SPACE}${SHADOW}
in vec3 vPos; in vec3 vNor; in float vCup; in vec2 vUv;
uniform vec3 uColor;
uniform vec2 uSize;      // cloth size in world units
uniform sampler2D uPrint;
uniform float uHasPrint;
out vec4 frag;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

// Plain weave. Each cell shows either a warp or a weft thread on top; every
// thread has its own thickness and thin spots, which is what says linen.
void weave(vec2 t, out vec2 slope, out float height, out float tone) {
  vec2 id = floor(t), f = fract(t) - 0.5;
  float over = mod(id.x + id.y, 2.0);
  float slubX = noise(vec2(id.x * 1.7, t.y * 0.09));
  float slubY = noise(vec2(id.y * 1.7 + 40.0, t.x * 0.09));
  float thick = over > 0.5 ? 0.38 + 0.16 * slubX : 0.38 + 0.16 * slubY;
  vec2 g = over > 0.5 ? f : f.yx;               // g.x across the thread, g.y along it
  float across = clamp(g.x / thick, -1.0, 1.0);
  float roundness = sqrt(max(0.0, 1.0 - across * across));
  float dive = cos(g.y * 3.14159);
  height = roundness * dive;
  vec2 s = vec2(across * 0.9, sin(g.y * 3.14159) * 0.75);
  slope = over > 0.5 ? s : s.yx;
  tone = over > 0.5 ? slubX : slubY;
}

void main() {
  vec3 N = normalize(vNor);
  vec3 V = normalize(vec3(0.0, 0.0, ${EYE.toFixed(1)}) - vPos);
  float side = dot(N, V) < 0.0 ? -1.0 : 1.0;
  N *= side;

  vec2 t = vUv * uSize * 132.0;
  vec2 w = fwidth(t);
  float detail = 1.0 - smoothstep(0.16, 0.72, max(w.x, w.y));
  vec2 slope; float h, tone;
  weave(t, slope, h, tone);
  vec3 T = normalize(dFdx(vPos) * dFdy(vUv.y) - dFdy(vPos) * dFdx(vUv.y));
  T = normalize(T - N * dot(N, T));
  vec3 B = cross(N, T);
  vec3 n = normalize(N + (T * slope.x + B * slope.y) * 0.30 * detail);

  // Hem: a folded strip with a row of stitches just inside it.
  vec2 edge = min(vUv, 1.0 - vUv) * uSize;
  float e = min(edge.x, edge.y);
  float hem = 0.034;
  float inHem = 1.0 - smoothstep(hem - 0.002, hem + 0.002, e);
  float run = edge.x < edge.y ? vUv.y * uSize.y : vUv.x * uSize.x;
  float stitch = (1.0 - smoothstep(0.0012, 0.0028, abs(e - hem * 0.82))) * smoothstep(0.2, 0.3, abs(fract(run * 62.0) - 0.5));
  float groove = 1.0 - smoothstep(0.0, 0.006, abs(e - hem));

  float ndl = dot(n, uL);
  float broad = dot(N, uL);
  float shadow = broad > 0.0 ? shade(vPos + N * 0.012, 0.0012, 0.03) : 0.0;
  float direct = clamp((ndl + 0.12) / 1.12, 0.0, 1.0) * shadow;
  float ao = clamp(1.0 - max(0.0, vCup * side) * 1.7, 0.35, 1.0);
  float sky = 0.5 + 0.5 * dot(n, normalize(vec3(0.1, 0.75, 0.65)));

  vec3 yarn = uColor * uColor;                    // to linear, near enough
  yarn *= mix(1.0, 0.80 + 0.34 * tone, 0.75);
  yarn *= mix(1.0, 0.70 + 0.40 * h, detail * 0.8);
  yarn *= 0.95 + 0.1 * noise(vUv * uSize * 9.0);
  if (uHasPrint > 0.5) {
    vec3 ink = texture(uPrint, vUv).rgb;
    ink *= ink;
    // Ink sits on the high threads and misses some of the valleys.
    float take = mix(0.94, 0.78 + 0.22 * smoothstep(0.1, 0.7, h), detail);
    yarn *= mix(vec3(1.0), ink, take);
    if (side < 0.0) yarn = mix(yarn, uColor * uColor, 0.6);
  }

  vec3 sun = vec3(1.0, 0.955, 0.88) * 1.18;
  vec3 air = vec3(0.60, 0.66, 0.74) * 0.52;
  vec3 bounce = vec3(0.70, 0.64, 0.56) * 0.16 * (0.5 - 0.5 * n.y);
  vec3 col = yarn * (sun * direct + (air * sky + bounce) * ao);
  // Light that comes through the cloth when it faces away from the lamp.
  float through = clamp(-broad, 0.0, 1.0) * 0.55 + 0.05;
  col += yarn * yarn * vec3(1.0, 0.86, 0.66) * through * 0.55 * (1.0 - 0.6 * inHem) * ao;
  // A dry sheen at grazing angles; linen is waxy.
  vec3 H = normalize(uL + V);
  col += vec3(0.09) * pow(max(dot(n, H), 0.0), 18.0) * shadow;

  col *= 1.0 + 0.03 * inHem;
  col *= 1.0 - 0.26 * groove;
  col *= 1.0 - 0.32 * stitch;
  col = col / (1.0 + col * 0.16);
  frag = vec4(sqrt(max(col, 0.0)), 1.0);
}`;

const WALL_VS = `${HEAD}${CAMERA}
out vec3 vPos;
void main() {
  vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  float w = (${EYE.toFixed(1)} - (${WALL.toFixed(3)})) / ${EYE.toFixed(1)};
  vPos = vec3(q * vec2(uAspect, 1.0) * w, ${WALL.toFixed(3)});
  gl_Position = project(vPos);
}`;
const WALL_FS = `${HEAD}${LIGHT_SPACE}${SHADOW}
in vec3 vPos;
out vec4 frag;
void main() {
  // Only the shadow is drawn, so the wall is whatever the page already is.
  float lit = shade(vPos, 0.0008, 0.045);
  frag = vec4(vec3(0.10, 0.085, 0.07) * 0.42 * (1.0 - lit), 0.42 * (1.0 - lit));
}`;

const PIN_VS = `${HEAD}${CAMERA}
uniform vec3 uPins[16];
uniform float uR;
out vec2 vQ;
void main() {
  vQ = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  gl_Position = project(uPins[gl_InstanceID] + vec3(vQ * uR * 1.6, 0.03));
  gl_Position.z = -0.9 * gl_Position.w;
}`;
const PIN_FS = `${HEAD}
uniform vec3 uL;
in vec2 vQ;
out vec4 frag;
void main() {
  vec2 q = vQ * 1.6;
  float r = length(q);
  float px = fwidth(r);
  float disc = 1.0 - smoothstep(1.0 - px, 1.0 + px, r);
  float drop = (1.0 - smoothstep(0.7, 1.35, length(q - vec2(0.24, -0.34)))) * 0.45;
  vec3 n = normalize(vec3(q, 1.15 * sqrt(max(0.0, 1.02 - r * r)) + 0.25));
  vec3 R = reflect(vec3(0.0, 0.0, -1.0), n);
  float room = smoothstep(-0.25, 0.55, R.y) * 0.62 + smoothstep(0.55, 0.62, dot(R, normalize(uL + vec3(0.0, 0.1, 0.3)))) * 0.75;
  vec3 brass = vec3(0.86, 0.66, 0.34) * (0.20 + room);
  frag = vec4(brass * disc, disc + drop * (1.0 - disc));
}`;

/* --------------------------------------------------------------- component */

/**
 * Cloth: a hemmed piece of linen, pinned up and lit from the upper left. Pull
 * it anywhere, by any corner, and let go. The simulation is verlet with
 * distance constraints in three dimensions; the picture is a real mesh with a
 * shadow map, so folds shade themselves and the shadow on the wall belongs to
 * the shape you just made. It sleeps when it comes to rest.
 *
 * The wall is transparent. Without WebGL2 the same mesh is drawn, still and
 * shaded, on a 2D canvas. Reduced motion gets the settled cloth.
 */
export function Cloth({
  className,
  cols = 52,
  rows = 38,
  gravity = 0.4,
  iterations = 9,
  damping = 0.985,
  dragRadius = 44,
  color = "#e2d8c6",
  print,
  ratio,
  pins = 4,
  label = "A piece of cloth pinned to the wall",
}: ClothProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [flatOnly, setFlatOnly] = useState(false);
  const reduced = usePrefersReducedMotion();
  const live = useRef({ gravity, iterations, damping, dragRadius, color });
  live.current = { gravity, iterations, damping, dragRadius, color };
  const redraw = useRef<() => void>(() => {});
  const setPrint = useRef<(p?: ClothPrint) => void>(() => {});
  const printRef = useRef(print);
  printRef.current = print;

  useEffect(() => redraw.current(), [color]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gc = Math.max(4, Math.min(120, Math.round(cols)));
    const gr = Math.max(4, Math.min(120, Math.round(rows)));

    let fabric: Fabric;
    let mesh = new Float32Array(gc * gr * 7);
    let size = [1, 1];
    let aspect = 1;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let carry = 0;
    let still = 0;
    let seen = true;
    let dead = false;
    let image: HTMLImageElement | HTMLCanvasElement | null = null;
    const hand = { id: -1, x: 0, y: 0, z: 0, points: [] as { i: number; w: number; dx: number; dy: number }[] };

    /* ---- shape ---- */
    const hang = () => {
      const natural = image ? (image as HTMLImageElement).naturalWidth || image.width : 0;
      const tall = image ? (image as HTMLImageElement).naturalHeight || image.height : 0;
      const rt = ratio ?? (natural && tall ? natural / tall : Math.min(1.3, Math.max(0.72, aspect * 0.86)));
      let ch = 1.42;
      let cw = ch * rt;
      const room = aspect * 2 * 0.86;
      if (cw > room) {
        cw = room;
        ch = cw / rt;
      }
      size = [cw, ch];
      fabric = createFabric(gc, gr, cw, ch, pins);
      for (let i = 0; i < (reduced || flat ? 420 : 90); i++) fabric.step(live.current.gravity * 0.0011, 0.93, 6);
      fabric.q.set(fabric.p);
      still = 0;
    };

    /* ---- gl ---- */
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "low-power" });
    const flat = gl ? null : canvas.getContext("2d");
    setFlatOnly(!gl);
    type Prog = { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null };
    let progs: { depth: Prog; cloth: Prog; wall: Prog; pin: Prog } | null = null;
    let vbo: WebGLBuffer | null = null;
    let ubo: WebGLBuffer | null = null;
    let ebo: WebGLBuffer | null = null;
    let vao: WebGLVertexArrayObject | null = null;
    let bare: WebGLVertexArrayObject | null = null;
    let depthTex: WebGLTexture | null = null;
    let fbo: WebGLFramebuffer | null = null;
    let printTex: WebGLTexture | null = null;
    const MAP = 1024;

    const make = (g: WebGL2RenderingContext, vs: string, fs: string): Prog | null => {
      const p = g.createProgram();
      if (!p) return null;
      for (const [type, src] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]] as const) {
        const s = g.createShader(type);
        if (!s) return null;
        g.shaderSource(s, src);
        g.compileShader(s);
        if (!g.getShaderParameter(s, g.COMPILE_STATUS) && !g.isContextLost()) console.error("[Cloth] " + g.getShaderInfoLog(s));
        g.attachShader(p, s);
        g.deleteShader(s);
      }
      g.linkProgram(p);
      if (!g.getProgramParameter(p, g.LINK_STATUS)) return null;
      const memo = new Map<string, WebGLUniformLocation | null>();
      return { p, u: (n) => (memo.has(n) ? memo.get(n)! : (memo.set(n, g.getUniformLocation(p, n)), memo.get(n)!)) };
    };

    const uploadPrint = () => {
      if (!gl || !progs || !image) return;
      printTex ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, printTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      try {
        // Flatten on white first so transparent artwork means unprinted cloth.
        const c = document.createElement("canvas");
        const iw = (image as HTMLImageElement).naturalWidth || image.width;
        const ih = (image as HTMLImageElement).naturalHeight || image.height;
        const s = Math.min(1, 2048 / Math.max(iw, ih));
        c.width = Math.max(1, Math.round(iw * s));
        c.height = Math.max(1, Math.round(ih * s));
        const x = c.getContext("2d")!;
        x.fillStyle = "#fff";
        x.fillRect(0, 0, c.width, c.height);
        x.drawImage(image, 0, 0, c.width, c.height);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      } catch {
        image = null; // a cross-origin picture without CORS headers
      }
    };

    const build = () => {
      if (!gl || gl.isContextLost()) return;
      const depth = make(gl, DEPTH_VS, DEPTH_FS);
      const cloth = make(gl, CLOTH_VS, CLOTH_FS);
      const wall = make(gl, WALL_VS, WALL_FS);
      const pin = make(gl, PIN_VS, PIN_FS);
      if (!depth || !cloth || !wall || !pin) return;
      progs = { depth, cloth, wall, pin };

      const uv = new Float32Array(gc * gr * 2);
      const idx = new Uint16Array((gc - 1) * (gr - 1) * 6);
      let o = 0;
      for (let r = 0; r < gr; r++)
        for (let c = 0; c < gc; c++) {
          const i = r * gc + c;
          uv[i * 2] = c / (gc - 1);
          uv[i * 2 + 1] = r / (gr - 1);
          if (r < gr - 1 && c < gc - 1) {
            // Alternate the diagonal so shading has no directional bias.
            const a = i, b = i + 1, d = i + gc, e = i + gc + 1;
            idx.set((r + c) % 2 ? [a, d, b, b, d, e] : [a, d, e, a, e, b], o);
            o += 6;
          }
        }
      vao = gl.createVertexArray();
      bare = gl.createVertexArray();
      gl.bindVertexArray(vao);
      vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.byteLength, gl.DYNAMIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, off]) => {
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, off);
      });
      ubo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ubo);
      gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
      ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);

      depthTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, depthTex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, MAP, MAP);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_2D, k, v);
      fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      printTex = null;
      uploadPrint();
    };

    const render = () => {
      surface(fabric, mesh);
      if (flat) return drawFlat(flat);
      if (!gl || !progs || gl.isContextLost()) return;
      const span = Math.max(size[0], size[1]) * 0.86 + 0.25;
      const common = (p: Prog) => {
        gl.useProgram(p.p);
        gl.uniform3fv(p.u("uL"), LIGHT);
        gl.uniform1f(p.u("uSpan"), span);
        gl.uniform1f(p.u("uAspect"), aspect);
        gl.uniform1i(p.u("uDepth"), 0);
        gl.uniform1i(p.u("uPrint"), 1);
      };
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh);
      const count = (gc - 1) * (gr - 1) * 6;

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, MAP, MAP);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      common(progs.depth);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, depthTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, printTex);

      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(bare);
      common(progs.wall);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.DEPTH_TEST);
      gl.bindVertexArray(vao);
      common(progs.cloth);
      gl.uniform3fv(progs.cloth.u("uColor"), rgb(live.current.color));
      gl.uniform2f(progs.cloth.u("uSize"), size[0], size[1]);
      gl.uniform1f(progs.cloth.u("uHasPrint"), image && printTex ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);

      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(bare);
      common(progs.pin);
      const at = new Float32Array(48);
      const shown = fabric.pins.slice(0, 16);
      shown.forEach((c, i) => at.set([fabric.p[c * 3], fabric.p[c * 3 + 1] - 0.022, fabric.p[c * 3 + 2]], i * 3));
      gl.uniform3fv(progs.pin.u("uPins"), at);
      gl.uniform1f(progs.pin.u("uR"), Math.max(0.0165, 8.5 / Math.max(1, h)));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shown.length);
      gl.bindVertexArray(null);
    };

    const drawFlat = (x: CanvasRenderingContext2D) => {
      const [r0, g0, b0] = rgb(live.current.color);
      const X = (v: number, z: number) => ((v / ((EYE - z) / EYE) / aspect) * 0.5 + 0.5) * canvas.width;
      const Y = (v: number, z: number) => (0.5 - (v / ((EYE - z) / EYE)) * 0.5) * canvas.height;
      x.clearRect(0, 0, canvas.width, canvas.height);
      const iw = image ? (image as HTMLImageElement).naturalWidth || image.width : 0;
      const ih = image ? (image as HTMLImageElement).naturalHeight || image.height : 0;
      const lit = (o: number) => 0.5 + 0.62 * Math.max(0, mesh[o + 3] * LIGHT[0] + mesh[o + 4] * LIGHT[1] + mesh[o + 5] * LIGHT[2]);
      for (let r = 0; r < gr - 1; r++)
        for (let c = 0; c < gc - 1; c++) {
          const o = (r * gc + c) * 7;
          const [ax, ay, bx, by, ex, ey, dx, dy] = [o, o + 7, o + 7 * gc + 7, o + 7 * gc].flatMap((i) => [X(mesh[i], mesh[i + 2]), Y(mesh[i + 1], mesh[i + 2])]);
          const g = x.createLinearGradient(ax, ay, bx, by);
          [o, o + 7].forEach((i, k) => g.addColorStop(k, `rgb(${[r0, g0, b0].map((v) => Math.min(255, v * 255 * lit(i))).join()})`));
          x.fillStyle = x.strokeStyle = g;
          x.beginPath();
          x.moveTo(ax, ay);
          x.lineTo(bx, by);
          x.lineTo(ex, ey);
          x.lineTo(dx, dy);
          x.closePath();
          x.fill();
          x.stroke();
          if (!image) continue;
          const sw = iw / (gc - 1);
          const sh = ih / (gr - 1);
          x.save();
          x.globalCompositeOperation = "multiply";
          x.transform((bx - ax) / sw, (by - ay) / sw, (dx - ax) / sh, (dy - ay) / sh, ax, ay);
          x.drawImage(image, c * sw, r * sh, sw, sh, 0, 0, sw, sh);
          x.restore();
        }
      for (const c of fabric.pins) {
        x.fillStyle = "#b98f45";
        x.beginPath();
        x.arc(X(fabric.p[c * 3], 0), Y(fabric.p[c * 3 + 1] - 0.02, 0), Math.max(3, canvas.height * 0.009), 0, Math.PI * 2);
        x.fill();
      }
    };

    /* ---- loop ---- */
    const frame = (now: number) => {
      raf = 0;
      if (dead || !seen || document.hidden) return;
      carry = Math.min(0.04, carry + (last ? (now - last) / 1000 : 1 / 60));
      last = now;
      let moved = 0;
      while (carry >= 1 / 60 - 0.001) {
        carry = Math.max(0, carry - 1 / 60);
        const s = live.current;
        for (const g of hand.points) {
          const j = g.i * 3;
          fabric.p[j] += (hand.x + g.dx - fabric.p[j]) * g.w;
          fabric.p[j + 1] += (hand.y + g.dy - fabric.p[j + 1]) * g.w;
          fabric.p[j + 2] += (hand.z - fabric.p[j + 2]) * g.w * 0.5;
        }
        moved = fabric.step(s.gravity * 0.0011, s.damping, Math.max(1, Math.round(s.iterations)));
      }
      render();
      still = moved < 2.5e-9 && !hand.points.length ? still + 1 : 0;
      if (still < 30) wake();
      else last = 0;
    };
    const wake = () => {
      if (!raf && !dead && !reduced && !flat) raf = requestAnimationFrame(frame);
    };
    redraw.current = () => {
      if (fabric && w) render();
    };

    /* ---- size ---- */
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = Math.min(2, window.devicePixelRatio || 1);
      const nw = Math.round(r.width * px);
      const nh = Math.round(r.height * px);
      if (nw === canvas.width && nh === canvas.height && w) return;
      canvas.width = nw;
      canvas.height = nh;
      w = r.width;
      h = r.height;
      const next = w / h;
      const reshape = !fabric || Math.abs(next - aspect) > 0.02;
      aspect = next;
      if (reshape) hang();
      render();
      wake();
    };

    /* ---- hand ---- */
    const world = (e: PointerEvent, z: number) => {
      const r = canvas.getBoundingClientRect();
      const s = (EYE - z) / EYE;
      return [(((e.clientX - r.left) / r.width) * 2 - 1) * aspect * s, (1 - ((e.clientY - r.top) / r.height) * 2) * s];
    };
    const nearest = (x: number, y: number) => {
      let best = -1;
      let bd = (live.current.dragRadius / h) * 2;
      for (let i = 0; i < fabric.n; i++) {
        const s = EYE / (EYE - fabric.p[i * 3 + 2]);
        const d = Math.hypot(fabric.p[i * 3] * s - x, fabric.p[i * 3 + 1] * s - y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      return best;
    };
    let px = 0;
    let py = 0;
    const down = (e: PointerEvent) => {
      if (hand.id !== -1 || e.button) return;
      const [x, y] = world(e, 0);
      const i = nearest(x, y);
      if (i < 0) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
      hand.id = e.pointerId;
      hand.x = fabric.p[i * 3];
      hand.y = fabric.p[i * 3 + 1];
      hand.z = 0.12;
      hand.points = [];
      // A pinch of cloth, not a single thread.
      for (let j = 0; j < fabric.n; j++) {
        if (!fabric.mass[j]) continue;
        const dx = fabric.p[j * 3] - hand.x;
        const dy = fabric.p[j * 3 + 1] - hand.y;
        const d = Math.hypot(dx, dy) / 0.075;
        if (d < 1) hand.points.push({ i: j, w: (1 - d * d) * 0.85, dx: dx * 0.6, dy: dy * 0.6 });
      }
      wake();
    };
    const move = (e: PointerEvent) => {
      const [x, y] = world(e, hand.id === e.pointerId ? hand.z : 0);
      if (hand.id === e.pointerId) {
        hand.x = x;
        hand.y = y;
      } else if (hand.id === -1 && e.pointerType === "mouse") {
        canvas.style.cursor = nearest(x, y) >= 0 ? "grab" : "";
        // A passing hand moves a little air.
        const vx = Math.max(-0.06, Math.min(0.06, x - px));
        const vy = Math.max(-0.06, Math.min(0.06, y - py));
        const push = Math.hypot(vx, vy);
        if (push > 0.004) {
          for (let i = 0; i < fabric.n; i++) {
            if (!fabric.mass[i]) continue;
            const j = i * 3;
            const d2 = ((fabric.p[j] - x) ** 2 + (fabric.p[j + 1] - y) ** 2) / 0.05;
            if (d2 > 4) continue;
            const f = Math.exp(-d2) * 0.05;
            fabric.q[j] -= vx * f;
            fabric.q[j + 1] -= vy * f;
            fabric.q[j + 2] += push * f * 0.9;
          }
          still = 0;
          wake();
        }
      }
      px = x;
      py = y;
    };
    const up = (e: PointerEvent) => {
      if (hand.id !== e.pointerId) return;
      hand.id = -1;
      hand.points = [];
      canvas.style.cursor = "";
      still = 0;
      wake();
    };
    const key = (e: KeyboardEvent) => {
      const d: Record<string, [number, number]> = { Enter: [0, 0], " ": [0, 0], ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
      const v = d[e.key];
      if (!v) return;
      e.preventDefault();
      // A tug on the lower half, or a puff of air for Enter and Space.
      for (let i = 0; i < fabric.n; i++) {
        if (!fabric.mass[i]) continue;
        const fall = Math.floor(i / gc) / (gr - 1);
        const ripple = 0.6 + 0.4 * Math.sin((i % gc) * 0.35);
        fabric.q[i * 3] -= v[0] * 0.018 * fall;
        fabric.q[i * 3 + 1] -= v[1] * 0.018 * fall;
        fabric.q[i * 3 + 2] -= 0.016 * fall * ripple * (v[0] || v[1] ? 0.35 : 1);
      }
      still = 0;
      wake();
    };

    /* ---- start ---- */
    const lost = (e: Event) => {
      e.preventDefault();
      progs = null;
    };
    const back = () => {
      build();
      render();
      wake();
    };
    build();
    let asked: ClothPrint | undefined;
    const dress = (next: typeof image) => {
      // Same proportions: change the ink and leave the folds as they are.
      const shape = (m: typeof image) => (m ? ((m as HTMLImageElement).naturalWidth || m.width) / ((m as HTMLImageElement).naturalHeight || m.height) : 0);
      const same = Math.abs(shape(next) - shape(image)) < 0.01;
      image = next;
      uploadPrint();
      if (!w) return;
      if (!same && ratio === undefined) hang();
      render();
      wake();
    };
    setPrint.current = (p) => {
      if (p === asked) return;
      asked = p;
      if (typeof p !== "string") return dress(p ?? null);
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        if (!dead && asked === p) dress(im);
      };
      im.src = p;
    };
    setPrint.current(printRef.current);
    resize();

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
    if (!reduced && !flat) {
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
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
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("keydown", key);
      canvas.style.cursor = "";
      redraw.current = () => {};
      setPrint.current = () => {};
      if (gl) {
        // The context itself is left alone: the canvas hands back the same one
        // on the next mount, so losing it here would break that mount.
        if (progs) Object.values(progs).forEach((p) => gl.deleteProgram(p.p));
        [vbo, ubo, ebo].forEach((b) => gl.deleteBuffer(b));
        [vao, bare].forEach((v) => gl.deleteVertexArray(v));
        [depthTex, printTex].forEach((t) => gl.deleteTexture(t));
        gl.deleteFramebuffer(fbo);
      }
      mesh = new Float32Array(0);
    };
  }, [cols, rows, ratio, pins, reduced]);

  useEffect(() => setPrint.current(print), [print]);

  const still = reduced || flatOnly;
  return (
    <canvas
      ref={ref}
      role={still ? "img" : "button"}
      tabIndex={still ? undefined : 0}
      aria-label={still ? label : `${label}. Press Enter to shake it, or the arrow keys to tug it.`}
      className={cn(
        "block h-full w-full touch-none select-none outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ro-fg,#16181a)]",
        className,
      )}
    />
  );
}

"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface NewtonsCradleHandle {
  /** Raise this many balls on one side and let them go. */
  lift: (balls?: number, side?: "left" | "right") => void;
  /** Bring everything to rest. */
  stop: () => void;
}

export interface NewtonsCradleProps {
  className?: string;
  /** Number of balls, 2 to 8. @default 5 */
  count?: number;
  /** Tint of the steel. @default "#eceef0" */
  color?: string;
  /** Ball radius in px. Sized to the container when left out. */
  ballRadius?: number;
  /** Speed kept at each knock, 0 to 1. Real steel is about 0.99. @default 0.992 */
  bounce?: number;
  /** Play a quiet click at each knock. @default false */
  sound?: boolean;
  /** Called at every knock with its strength, 0 to 1. */
  onKnock?: (strength: number) => void;
  /** What a screen reader calls it. @default "Newton's cradle" */
  label?: string;
}

const MAX = 8;
const L = 6.1; // pivot to ball centre, in ball radii
const TURN = -0.36; // camera yaw
const PITCH = 0.2;
const FAR = 30;
const AIM_Y = 1.72;
const OMEGA = 5.4; // small-swing angular frequency, about 1.16 s a swing

function rgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.replace(/./g, "$&$&");
  const n = /^[0-9a-f]{6}$/i.test(h) ? parseInt(h, 16) : 0xeceef0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const VS = `#version 300 es
void main() { gl_Position = vec4(vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0, 0.0, 1.0); }`;

// Everything here is an exact shape, so the picture is ray traced directly:
// spheres, capsules and one box, two mirror bounces deep.
const FS = `#version 300 es
precision highp float;
uniform vec2 uPixels;
uniform float uHalf;           // half the view height, in ball radii
uniform vec3 uBall[${MAX}];
uniform float uPivot[${MAX}];
uniform int uCount;
uniform vec3 uTint, uPage;
uniform float uDark;
out vec4 frag;

const float TOP = ${L.toFixed(2)};
const float RAIL = 2.15;       // half depth between the two rails
const float TABLE = -2.2;
const vec3 SUN = vec3(-0.46, 0.80, 0.39);
float X, BX;                   // half width of the frame and of the base

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float box2(vec2 p, vec2 c, vec2 h, float s) {
  vec2 d = h - abs(p - c);
  return smoothstep(-s, s, d.x) * smoothstep(-s, s, d.y);
}

// A small photo studio: one big soft light overhead, a strip each side, a dark
// ceiling between them. Polished steel is nothing but a picture of its room.
vec3 studio(vec3 d) {
  vec3 room = mix(vec3(0.30, 0.31, 0.33), vec3(0.085, 0.09, 0.10), smoothstep(-0.15, 0.75, d.y));
  room = mix(room, uPage * 0.55, smoothstep(0.22, -0.1, abs(d.y - 0.02)) * 0.8);
  room *= mix(1.0, 0.62, uDark);
  if (d.y > 0.0) {
    vec2 q = d.xz / (d.y + 0.05);
    room += vec3(1.0, 0.985, 0.95) * box2(q, vec2(-0.55, 0.25), vec2(0.72, 0.46), 0.05) * 1.75;
  }
  float az = atan(d.x, d.z);
  room += vec3(0.86, 0.93, 1.0) * box2(vec2(az, d.y), vec2(1.62, 0.28), vec2(0.17, 0.42), 0.05) * 1.05;
  room += vec3(1.0, 0.95, 0.88) * box2(vec2(az, d.y), vec2(-1.9, 0.22), vec2(0.10, 0.36), 0.05) * 0.8;
  return room;
}

float sphere(vec3 ro, vec3 rd, vec3 c) {
  vec3 o = ro - c;
  float b = dot(o, rd), q = dot(o, o) - 1.0, h = b * b - q;
  if (h < 0.0) return 1e9;
  float t = -b - sqrt(h);
  return t > 2e-3 ? t : 1e9;
}
float capsule(vec3 ro, vec3 rd, vec3 pa, vec3 pb, float r) {
  vec3 ba = pb - pa, oa = ro - pa;
  float baba = dot(ba, ba), bard = dot(ba, rd), baoa = dot(ba, oa), rdoa = dot(rd, oa), oaoa = dot(oa, oa);
  float a = baba - bard * bard, b = baba * rdoa - baoa * bard, c = baba * oaoa - baoa * baoa - r * r * baba;
  float h = b * b - a * c;
  if (h < 0.0) return 1e9;
  float t = (-b - sqrt(h)) / a, y = baoa + t * bard;
  if (y > 0.0 && y < baba) return t > 2e-3 ? t : 1e9;
  vec3 oc = y <= 0.0 ? oa : ro - pb;
  b = dot(rd, oc); c = dot(oc, oc) - r * r; h = b * b - c;
  if (h < 0.0) return 1e9;
  t = -b - sqrt(h);
  return t > 2e-3 ? t : 1e9;
}

const float R = 0.17;
const vec3 BASE = vec3(0.0, -1.90, 0.0);
vec3 baseHalf() { return vec3(BX, 0.30, 2.75); }

// kind: 0 nothing, 1 polished ball, 2 frame, 3 wood, 4 table
// rail: radius of the frame. Mirrors see it slightly thick, or not at all,
// because a sub-pixel reflection of a tube is only noise.
int trace(vec3 ro, vec3 rd, float rail, out float t, out vec3 n) {
  int kind = 0; t = 1e9; n = vec3(0.0, 1.0, 0.0);
  for (int i = 0; i < uCount; i++) {
    float s = sphere(ro, rd, uBall[i]);
    if (s < t) { t = s; kind = 1; n = ro + rd * s - uBall[i]; }
  }
  for (int i = 0; i < 6 && rail > 0.0; i++) {
    float z = i < 3 ? RAIL : -RAIL;
    int k = i % 3;
    vec3 a = k == 0 ? vec3(-X, BASE.y, z) : k == 1 ? vec3(X, BASE.y, z) : vec3(-X, TOP, z);
    vec3 b = k == 0 ? vec3(-X, TOP, z) : k == 1 ? vec3(X, TOP, z) : vec3(X, TOP, z);
    float s = capsule(ro, rd, a, b, rail);
    if (s < t) {
      t = s; kind = 2;
      vec3 p = ro + rd * s, ba = b - a;
      n = (p - a - ba * clamp(dot(p - a, ba) / dot(ba, ba), 0.0, 1.0)) / rail;
    }
  }
  vec3 h = baseHalf(), m = 1.0 / rd, o = m * (ro - BASE), k = abs(m) * h;
  vec3 t1 = -o - k, t2 = -o + k;
  float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z);
  if (tn < tf && tn > 1e-3 && tn < t) {
    t = tn; kind = 3;
    vec3 p = ro + rd * tn - BASE;
    // Eased edges: turn the normal over within a hair of each corner.
    vec3 e = smoothstep(h - 0.11, h, abs(p)) * sign(p);
    n = normalize(-sign(rd) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz) + e * 0.8);
  }
  if (rd.y < 0.0) {
    float s = (TABLE - ro.y) / rd.y;
    if (s > 1e-3 && s < t) { t = s; kind = 4; n = vec3(0.0, 1.0, 0.0); }
  }
  return kind;
}

// How much of the overhead light a ball takes from a point below it.
float under(vec3 p, vec3 n) {
  float o = 1.0;
  for (int i = 0; i < uCount; i++) {
    vec3 d = uBall[i] - p;
    float l = length(d);
    o *= 1.0 - clamp(dot(n, d / l), 0.0, 1.0) / (l * l) * 0.95;
    // Soft shadow from the key light.
    float b = dot(d, SUN), h = 1.0 - (l * l - b * b);
    if (b > 0.0) o *= 1.0 - 0.42 * smoothstep(-0.9, 0.9, h);
  }
  return o;
}
float tableShade(vec3 p) {
  vec3 h = baseHalf();
  vec2 q = abs(p.xz) - h.xz;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float contact = exp(-max(d, 0.0) * 5.0) * 0.62;
  vec2 s = abs(p.xz - vec2(0.34, -0.30)) - h.xz;
  float e = length(max(s, 0.0)) + min(max(s.x, s.y), 0.0);
  float thrown = (1.0 - smoothstep(-0.35, 0.9, e)) * 0.42;
  float far = exp(-max(d, 0.0) * 0.9) * 0.16;
  return 1.0 - (1.0 - contact) * (1.0 - thrown) * (1.0 - far);
}
vec3 wood(vec3 p, vec3 n) {
  vec3 q = p - BASE;
  float side = step(0.6, abs(n.x));
  vec2 g = mix(vec2(q.x, q.z + q.y * 0.8), vec2(q.z * 2.0, q.y * 3.0), side);
  float ring = g.y * 2.3 + 1.3 * noise(vec2(g.x * 0.23, g.y * 0.9)) + 0.25 * noise(g * vec2(0.9, 5.0));
  float grain = 0.5 + 0.5 * sin(ring * 6.2831);
  float pores = noise(vec2(g.x * 2.2, g.y * 46.0));
  vec3 c = mix(vec3(0.050, 0.022, 0.011), vec3(0.165, 0.080, 0.038), 0.30 + 0.55 * grain);
  return c * (0.72 + 0.5 * pores);
}
vec3 diffuseWood(vec3 p, vec3 n) {
  float key = max(dot(n, SUN), 0.0);
  return wood(p, n) * (key * 1.9 + 0.55 * (0.5 + 0.5 * n.y) + 0.22) * under(p + n * 0.02, n) * mix(1.0, 0.7, uDark);
}

vec3 far(int kind, vec3 ro, vec3 rd, float t, vec3 n) {
  vec3 p = ro + rd * t;
  if (kind == 0) return studio(rd);
  if (kind == 4) {
    vec3 c = uPage * (1.0 - tableShade(p)) * (1.0 - 0.25 * (1.0 - under(p, n)));
    return mix(c, studio(vec3(rd.x, 0.02, rd.z)), smoothstep(14.0, 34.0, length(p.xz)));
  }
  if (kind == 3) return diffuseWood(p, n);
  return studio(reflect(rd, n)) * uTint * 0.72;
}
vec3 metal(vec3 p, vec3 rd, vec3 n, float f0) {
  vec3 r = reflect(rd, n);
  float t; vec3 m;
  int k = trace(p + n * 4e-3, r, f0 > 0.75 ? 0.23 : 0.0, t, m);
  vec3 c;
  if (k == 1 || k == 2) {
    // One more bounce, for the endless row of balls inside each ball.
    vec3 p2 = p + r * t, r2 = reflect(r, m), m2; float t2;
    int k2 = trace(p2 + m * 4e-3, r2, 0.0, t2, m2);
    c = far(k2, p2, r2, t2, m2) * uTint * 0.76;
  } else c = far(k, p, r, t, m);
  float fr = f0 + (1.0 - f0) * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
  return c * mix(uTint, vec3(1.0), (fr - f0) / (1.0 - f0)) * fr;
}

void main() {
  X = float(uCount) + 1.15; BX = X + 0.75;
  vec2 uv = (gl_FragCoord.xy * 2.0 - uPixels) / uPixels.y;
  float cy = cos(${TURN.toFixed(3)}), sy = sin(${TURN.toFixed(3)}), cp = cos(${PITCH.toFixed(3)}), sp = sin(${PITCH.toFixed(3)});
  vec3 fw = -vec3(sy * cp, sp, cy * cp);
  vec3 rt = vec3(cy, 0.0, -sy);
  vec3 up = cross(rt, fw);
  vec3 ro = vec3(0.0, ${AIM_Y.toFixed(2)}, 0.0) - fw * ${FAR.toFixed(1)};
  vec3 rd = normalize(fw * ${FAR.toFixed(1)} + (rt * uv.x + up * uv.y) * uHalf);
  float px = 2.0 * uHalf / uPixels.y / ${FAR.toFixed(1)};
  float skip = ${(FAR - 13).toFixed(1)};
  ro += rd * skip;             // start near the scene, where floats are finer

  float t; vec3 n;
  int kind = trace(ro, rd, R, t, n);
  vec3 p = ro + rd * t;
  vec3 col = vec3(0.0);
  float a = 1.0;
  if (kind == 1) col = metal(p, rd, n, 0.80);
  else if (kind == 2) col = metal(p, rd, n, 0.70);
  else if (kind == 3) {
    // Oil finish: a faint, sharp reflection over the grain.
    col = diffuseWood(p, n);
    vec3 r = reflect(rd, n), m; float s;
    int k = trace(p + n * 4e-3, r, 0.2, s, m);
    float fr = 0.045 + 0.955 * pow(1.0 - max(dot(-rd, n), 0.0), 5.0);
    col += far(k, p, r, s, m) * fr * 0.85;
  } else if (kind == 4) {
    a = tableShade(p) * smoothstep(20.0, 9.0, length(p.xz));
  } else a = 0.0;

  col = col / (1.0 + col * 0.18) * 1.08;
  // Table and empty space are only shadow (premultiplied black), so the page
  // shows through.
  vec3 outc = sqrt(clamp(col, 0.0, 1.0));

  // Wires are thinner than a pixel, so draw how much of the pixel they cover.
  for (int i = 0; i < uCount * 2; i++) {
    vec3 pa = vec3(uPivot[i / 2], TOP - R * 0.6, i % 2 == 0 ? RAIL : -RAIL), pb = uBall[i / 2];
    vec3 u = pb - pa, w0 = ro - pa;
    float b = dot(rd, u), c = dot(u, u), d = dot(rd, w0), e = dot(u, w0), den = c - b * b;
    float s = clamp((e - b * d) / den, 0.0, 1.0);
    float tc = b * s - d;
    if (tc > t || tc < 0.0) continue;
    float gap = length(w0 + rd * tc - u * s), foot = px * (tc + skip);
    float cover = clamp((0.024 + foot * 0.5 - gap) / foot, 0.0, 1.0) * min(1.0, 0.048 / foot);
    vec3 dir = normalize(u);
    float glint = pow(1.0 - abs(dot(dir, normalize(SUN - rd))), 3.0);
    vec3 wc = mix(vec3(0.20, 0.205, 0.215), vec3(0.95), glint * 0.6) * mix(1.0, 1.5, uDark);
    outc = mix(outc, sqrt(wc), cover);
    a = mix(a, 1.0, cover);
  }
  frag = vec4(outc, a);
}`;

/**
 * NewtonsCradle: steel balls on wires in a chrome frame, each reflecting the
 * others. Pull a ball and every ball outside it comes along, so you can lift
 * one, two, three or four; the same number leaves the far side.
 *
 * Equal masses in a head-on knock swap velocities exactly. That is the same as
 * letting the swings pass through each other and renaming the balls in order,
 * which is how it is solved: no lost momentum, no jitter in the resting row. A
 * little speed is lost per knock and to the air, so in the end all of them sway
 * together, as real ones do.
 */
export const NewtonsCradle = forwardRef<NewtonsCradleHandle, NewtonsCradleProps>(function NewtonsCradle(
  { className, count = 5, color = "#eceef0", ballRadius, bounce = 0.992, sound = false, onKnock, label = "Newton's cradle" },
  handle,
) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = usePrefersReducedMotion();
  const live = useRef({ color, ballRadius, bounce, sound, onKnock });
  live.current = { color, ballRadius, bounce, sound, onKnock };
  const api = useRef<NewtonsCradleHandle & { redraw: () => void }>({ lift: () => {}, stop: () => {}, redraw: () => {} });
  useImperativeHandle(handle, () => ({ lift: (n, s) => api.current.lift(n, s), stop: () => api.current.stop() }), []);
  useEffect(() => api.current.redraw(), [color, ballRadius]);

  const n = Math.max(2, Math.min(MAX, Math.round(count)));

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power" });
    const flat = gl ? null : canvas.getContext("2d");

    const pivot = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * 2.003);
    const ang = new Float64Array(n);
    const vel = new Float64Array(n);
    let w = 0;
    let h = 0;
    let half = 6;
    let limit = 0.9;
    let raf = 0;
    let last = 0;
    let carry = 0;
    let seen = true;
    let dead = false;
    let page: [number, number, number] = [1, 1, 1];
    let audio: AudioContext | null = null;
    let quiet = 0;
    let slide = 0;
    // What a hand, or lift(), is holding: ball `from` and everything outside it.
    let hold: { id: number; ball: number; side: -1 | 1; want: number; at?: number } | null = null;

    /* ---- physics ---- */
    const click = (v: number) => {
      const s = Math.min(1, v / 5);
      if (s < 0.015) return;
      live.current.onKnock?.(s);
      if (!live.current.sound || !audio || audio.state !== "running" || audio.currentTime - quiet < 0.03) return;
      quiet = audio.currentTime;
      const now = audio.currentTime;
      const out = audio.createGain();
      out.gain.value = 0.09 * s ** 1.3;
      out.connect(audio.destination);
      // Two steel balls ring high and die within a few hundredths of a second.
      [[3150, 0.05, 1], [5480, 0.032, 0.7], [8120, 0.018, 0.5]].forEach(([f, d, a]) => {
        const o = audio!.createOscillator();
        const g = audio!.createGain();
        o.frequency.value = f * (0.995 + Math.random() * 0.01);
        g.gain.setValueAtTime(a, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + d);
        o.connect(g).connect(out);
        o.start(now);
        o.stop(now + d);
      });
    };
    const holds = (i: number) => !!hold && (hold.side < 0 ? i <= hold.ball : i >= hold.ball);
    const step = (dt: number) => {
      if (hold) {
        const k = 1 - Math.exp(-dt * 26);
        const next = ang[hold.ball] + (hold.want - ang[hold.ball]) * k;
        for (let i = 0; i < n; i++)
          if (holds(i)) {
            vel[i] = (next - ang[i]) / dt;
            ang[i] = next;
          }
      }
      const air = Math.exp(-dt * 0.15);
      for (let i = 0; i < n; i++) {
        if (holds(i)) continue;
        vel[i] = (vel[i] - OMEGA * OMEGA * Math.sin(ang[i]) * dt) * air;
        ang[i] += vel[i] * dt;
      }
      let hit = 0;
      const e = Math.min(1, Math.max(0, live.current.bounce));
      for (let pass = 0; pass < n; pass++) {
        let any = false;
        for (let k = 0; k < n - 1; k++) {
          const i = pass % 2 ? n - 2 - k : k;
          if (ang[i] <= ang[i + 1]) continue;
          const a = holds(i);
          const b = holds(i + 1);
          const rel = vel[i] - vel[i + 1];
          any = true;
          if (a || b) {
            // A held ball is a wall.
            const free = a ? i + 1 : i;
            ang[free] = ang[a ? i : i + 1];
            if (rel > 0) vel[free] = 0;
            continue;
          }
          [ang[i], ang[i + 1]] = [ang[i + 1], ang[i]];
          const mid = (vel[i] + vel[i + 1]) / 2;
          vel[i] = mid - (rel / 2) * e;
          vel[i + 1] = mid + (rel / 2) * e;
          hit = Math.max(hit, rel);
        }
        if (!any) break;
      }
      if (hit > 0) click(hit);
    };
    const energy = () => {
      let e = 0;
      for (let i = 0; i < n; i++) e = Math.max(e, vel[i] ** 2 + (OMEGA * ang[i]) ** 2);
      return e;
    };

    /* ---- gl ---- */
    let prog: WebGLProgram | null = null;
    let vao: WebGLVertexArrayObject | null = null;
    let locs = new Map<string, WebGLUniformLocation | null>();
    const u = (name: string) => {
      if (!locs.has(name)) locs.set(name, gl!.getUniformLocation(prog!, name));
      return locs.get(name)!;
    };
    const build = () => {
      if (!gl || gl.isContextLost()) return;
      const p = gl.createProgram();
      if (!p) return;
      for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
        const s = gl.createShader(type);
        if (!s) return;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error("[NewtonsCradle] " + gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
        gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
      prog = p;
      locs = new Map();
      vao = gl.createVertexArray();
    };
    const lookAround = () => {
      // The balls reflect the page they sit on, so find out what colour it is.
      let el: Element | null = canvas;
      while (el) {
        const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number);
        if (m && m.length >= 3 && (m[3] ?? 1) > 0.5) {
          page = [m[0] / 255, m[1] / 255, m[2] / 255];
          return;
        }
        el = el.parentElement;
      }
      page = [1, 1, 1];
    };
    const place = (i: number): [number, number] => [pivot[i] + Math.sin(ang[i]) * L, L - Math.cos(ang[i]) * L];

    const render = () => {
      if (!w) return;
      if (flat) return sketch(flat);
      if (!gl || !prog || gl.isContextLost()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      const balls = new Float32Array(MAX * 3);
      for (let i = 0; i < n; i++) balls.set([...place(i), 0], i * 3);
      gl.uniform3fv(u("uBall"), balls);
      gl.uniform1fv(u("uPivot"), new Float32Array(MAX).map((_, i) => pivot[i] ?? 0));
      gl.uniform1i(u("uCount"), n);
      gl.uniform2f(u("uPixels"), canvas.width, canvas.height);
      gl.uniform1f(u("uHalf"), half);
      const t = rgb(live.current.color);
      gl.uniform3f(u("uTint"), t[0] ** 2, t[1] ** 2, t[2] ** 2);
      gl.uniform3f(u("uPage"), page[0] ** 2, page[1] ** 2, page[2] ** 2);
      gl.uniform1f(u("uDark"), page[0] + page[1] + page[2] < 1.2 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    /** Without WebGL2: the same scene as a straight-on drawing. */
    const sketch = (x: CanvasRenderingContext2D) => {
      const s = canvas.height / 2 / half;
      const X = (v: number) => canvas.width / 2 + v * s;
      const Y = (v: number) => canvas.height / 2 - (v - AIM_Y) * s;
      x.clearRect(0, 0, canvas.width, canvas.height);
      const e = n + 1.15;
      const line = (pts: number[][], width: number, c: string) => {
        x.strokeStyle = c;
        x.lineWidth = width * s;
        x.lineJoin = x.lineCap = "round";
        x.beginPath();
        pts.forEach(([a, b]) => x.lineTo(X(a), Y(b)));
        x.stroke();
      };
      x.fillStyle = "#4a2c1b";
      x.fillRect(X(-e - 0.7), Y(-1.6), (e + 0.7) * 2 * s, 0.6 * s);
      line([[-e, -1.6], [-e, L], [e, L], [e, -1.6]], 0.34, "#8b9096");
      line([[-e, -1.6], [-e, L], [e, L], [e, -1.6]], 0.12, "#dfe2e5");
      for (let i = 0; i < n; i++) {
        const [bx, by] = place(i);
        line([[pivot[i], L], [bx, by]], 0.05, "#8b9096");
        const g = x.createRadialGradient(X(bx - 0.35), Y(by + 0.45), 0, X(bx), Y(by), s);
        g.addColorStop(0, "#fff");
        g.addColorStop(0.35, "#c5cacf");
        g.addColorStop(0.8, "#6d7379");
        g.addColorStop(1, "#a2a8ad");
        x.fillStyle = g;
        x.beginPath();
        x.arc(X(bx), Y(by), s, 0, Math.PI * 2);
        x.fill();
      }
    };

    /* ---- loop ---- */
    const frame = (now: number) => {
      raf = 0;
      if (dead || !seen || document.hidden) return;
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
      last = now;
      if (hold?.at !== undefined) {
        // lift(): raise with an ease, wait a beat, let go.
        const t = (hold.at += dt) / 0.5;
        const k = Math.min(1, t);
        hold.want = hold.side * limit * 0.82 * (1 - (1 - k) ** 3);
        if (t > 1.25) hold = null;
      }
      carry += dt;
      while (carry > 0) {
        step(1 / 480);
        carry -= 1 / 480;
      }
      if (!hold && energy() < 1e-4) {
        ang.fill(0);
        vel.fill(0);
        last = 0;
        carry = 0;
      } else wake();
      render();
    };
    const wake = () => {
      if (!raf && !dead) raf = requestAnimationFrame(frame);
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      w = r.width;
      h = r.height;
      // Always at least 2x: ray-traced edges need the extra samples.
      const scale = Math.min(2, Math.max(2, window.devicePixelRatio || 1), Math.sqrt(2.4e6 / (w * h)));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const aspect = w / h;
      const row = n - 1 + 1.3;
      const r0 = live.current.ballRadius;
      half = r0 ? h / 2 / r0 : Math.max(5.9, Math.min((row + L * 0.72) / aspect, (n + 2.9) / aspect + 0.6));
      limit = Math.max(0.3, Math.min(1.0, Math.asin(Math.min(0.85, Math.max(0.2, ((half * aspect) / Math.cos(TURN) - row) / L)))));
      lookAround();
      render();
    };

    /* ---- hand ---- */
    /** Where the pointer's ray meets the plane the balls swing in. */
    const point = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const ux = (((e.clientX - r.left) * 2 - r.width) / r.height) * half;
      const uy = ((r.height - (e.clientY - r.top) * 2) / r.height) * half;
      const [cy, sy, cp, sp] = [Math.cos(TURN), Math.sin(TURN), Math.cos(PITCH), Math.sin(PITCH)];
      const f = [-sy * cp, -sp, -cy * cp];
      const up = [-sy * sp, cp, -cy * sp];
      const d = [f[0] * FAR + cy * ux + up[0] * uy, f[1] * FAR + up[1] * uy, f[2] * FAR - sy * ux + up[2] * uy];
      const o = [-f[0] * FAR, AIM_Y - f[1] * FAR, -f[2] * FAR];
      const t = -o[2] / d[2];
      return [o[0] + d[0] * t, o[1] + d[1] * t];
    };
    const near = (x: number, y: number, slack: number) => {
      let best = -1;
      let bd = 1 + slack;
      for (let i = 0; i < n; i++) {
        const [bx, by] = place(i);
        const d = Math.hypot(bx - x, by - y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      return best;
    };
    const wantFrom = (i: number, x: number, y: number) => Math.max(-limit, Math.min(limit, Math.atan2(x - pivot[i], Math.max(0.5, L - y))));
    const listen = () => {
      if (!live.current.sound) return;
      try {
        audio ??= new AudioContext();
        void audio.resume();
      } catch {
        /* no audio here; the cradle still swings */
      }
    };
    let grip = 0;
    const down = (e: PointerEvent) => {
      if (e.button || (hold && hold.at === undefined)) return;
      const [x, y] = point(e);
      const i = near(x, y, e.pointerType === "touch" ? 0.9 : 0.25);
      if (i < 0) return;
      e.preventDefault();
      listen();
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
      grip = ang[i] - wantFrom(i, x, y);
      hold = { id: e.pointerId, ball: i, side: ang[i] > 0.02 || (Math.abs(ang[i]) <= 0.02 && i > (n - 1) / 2) ? 1 : -1, want: ang[i] };
      wake();
    };
    const move = (e: PointerEvent) => {
      const [x, y] = point(e);
      if (!hold || hold.id !== e.pointerId) {
        if (e.pointerType === "mouse" && !hold) canvas.style.cursor = near(x, y, 0.25) >= 0 ? "grab" : "";
        return;
      }
      const a = Math.max(-limit, Math.min(limit, wantFrom(hold.ball, x, y) + grip));
      if (Math.abs(a) > 0.03) hold.side = a < 0 ? -1 : 1;
      hold.want = a;
      wake();
    };
    const up = (e: PointerEvent) => {
      if (!hold || hold.id !== e.pointerId) return;
      for (let i = 0; i < n; i++) if (holds(i)) vel[i] = Math.max(-4, Math.min(4, vel[i]));
      hold = null;
      canvas.style.cursor = "";
      wake();
    };

    const lift = (balls = 1, side: "left" | "right" = "left") => {
      const k = Math.max(1, Math.min(n - 1, Math.round(balls)));
      listen();
      if (reduced) {
        // The same story in three stills: raised, passed on, at rest.
        const show = (s: number) => {
          for (let i = 0; i < n; i++) ang[i] = s && (s < 0 ? i < k : i >= n - k) ? s * limit * 0.7 : 0;
          render();
        };
        const s = side === "left" ? -1 : 1;
        window.clearTimeout(slide);
        show(s);
        slide = window.setTimeout(() => {
          show(-s);
          slide = window.setTimeout(() => show(0), 900);
        }, 900);
        return;
      }
      ang.fill(0);
      vel.fill(0);
      hold = { id: -1, ball: side === "left" ? k - 1 : n - k, side: side === "left" ? -1 : 1, want: 0, at: 0 };
      wake();
    };
    api.current = {
      lift,
      stop: () => {
        hold = null;
        ang.fill(0);
        vel.fill(0);
        render();
      },
      redraw: resize,
    };
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const d = /^[1-7]$/.test(e.key) ? Number(e.key) : 0;
      if (d && d < n) lift(d);
      else if (e.key === "Enter" || e.key === " " || e.key === "ArrowLeft") lift(1);
      else if (e.key === "ArrowRight") lift(1, "right");
      else if (e.key === "Escape") api.current.stop();
      else return;
      e.preventDefault();
    };

    const lost = (e: Event) => {
      e.preventDefault();
      prog = null;
    };
    const back = () => {
      build();
      render();
    };
    build();
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      last = 0;
      if (seen && (hold || energy() > 0)) wake();
    });
    io.observe(canvas);
    const shown = () => {
      last = 0;
      if (!document.hidden && (hold || energy() > 0)) wake();
    };
    const theme = new MutationObserver(() => {
      lookAround();
      render();
    });
    for (const el of [document.documentElement, document.body]) theme.observe(el, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    document.addEventListener("visibilitychange", shown);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", back);
    if (!reduced) {
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
    }
    canvas.addEventListener("keydown", key);
    return () => {
      dead = true;
      window.clearTimeout(slide);
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      theme.disconnect();
      document.removeEventListener("visibilitychange", shown);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("keydown", key);
      canvas.style.cursor = "";
      api.current = { lift: () => {}, stop: () => {}, redraw: () => {} };
      void audio?.close();
      if (gl) {
        // The context itself is left alone: the canvas hands back the same one
        // on the next mount, so losing it here would break that mount.
        gl.deleteProgram(prog);
        gl.deleteVertexArray(vao);
      }
    };
  }, [n, reduced]);

  return (
    <canvas
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={`${label}. Press a number from 1 to ${n - 1} to lift that many balls and let go.`}
      className={cn(
        "block h-full w-full touch-pan-y select-none outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ro-fg,#16181a)]",
        className,
      )}
    />
  );
});

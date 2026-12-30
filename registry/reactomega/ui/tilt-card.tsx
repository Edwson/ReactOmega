"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface TiltCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Greatest tilt in degrees. @default 12 */
  max?: number;
  /** Light the surface as it moves. Off leaves a plain card that still tilts. @default true */
  glare?: boolean;
  /** Size while picked up. @default 1.02 */
  scale?: number;
  /** What it is made of. @default "paper" */
  material?: "paper" | "gloss";
  /**
   * Artwork pressed into the card, stretched over its whole face. Whatever is
   * opaque stands proud of the surface; transparent stays flat.
   */
  relief?: string | HTMLImageElement | HTMLCanvasElement;
  /** Colour of metal foil stamped over the relief, for example `"#c9a25a"`. Blind embossing when left out. */
  foil?: string;
  /** Thickness of the stock in px. @default 2.5 */
  thickness?: number;
  /** Colour of the cut edge. */
  edge?: string;
  /** Classes for the outer box that holds the card and its shadow. */
  wrapperClassName?: string;
}

function rgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.replace(/./g, "$&$&");
  const n = /^[0-9a-f]{6}$/i.test(h) ? parseInt(h, 16) : 0xc9a25a;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const VS = `#version 300 es
void main() { gl_Position = vec4(vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0, 0.0, 1.0); }`;

// Draws only light: a transparent layer that darkens where the surface turns
// away from the lamp and whitens where it turns towards it. Your markup stays
// real text underneath.
const FS = `#version 300 es
precision highp float;
uniform vec2 uPx;          // face size in css px
uniform float uScale;      // device px per css px
uniform vec2 uTilt;        // rotateX, rotateY in radians
uniform float uGloss, uHasRelief, uHasFoil;
uniform vec3 uFoil;
uniform sampler2D uRelief;
out vec4 frag;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Cotton stock: soft lumps, and short fibres lying every which way.
float paper(vec2 p) {
  float h = noise(p * 0.16) * 1.3 + noise(p * 0.42 + 7.0) * 0.9 + noise(p * 0.95) * 0.45;
  h += 0.5 * noise(mat2(0.8, 0.6, -0.6, 0.8) * p * vec2(0.14, 1.1)) + 0.5 * noise(mat2(0.5, -0.86, 0.86, 0.5) * p * vec2(0.16, 1.2));
  return h;
}
float raised(vec2 p, float lod) { return textureLod(uRelief, p / uPx, lod).a; }

// The room the foil sees: a window up and to the left, a dimmer one opposite.
float room(vec3 r) {
  float window = smoothstep(0.10, 0.02, abs(dot(r.xy, vec2(0.62, -0.78)) - 0.34)) * 1.25;
  float far = smoothstep(0.09, 0.0, abs(dot(r.xy, vec2(0.55, -0.83)) + 0.30)) * 0.55;
  return 0.30 + 0.35 * smoothstep(0.5, -0.6, r.y) + window + far;
}

void main() {
  vec2 p = gl_FragCoord.xy / uScale;
  p.y = uPx.y - p.y;                                  // css space, y down
  vec2 q = (p - uPx * 0.5) / max(uPx.x, uPx.y);

  // Lamp and eye brought into the card's own frame.
  float cx = cos(uTilt.x), sx = sin(uTilt.x), cy = cos(uTilt.y), sy = sin(uTilt.y);
  mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
  mat3 ry = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
  mat3 back = transpose(rx * ry);
  vec3 at = vec3(q, 0.0);
  vec3 L = normalize(back * vec3(-0.95, -1.25, 1.55) - at);
  vec3 V = normalize(back * vec3(0.0, 0.0, 2.6) - at);
  vec3 L0 = normalize(vec3(-0.95, -1.25, 1.55));

  float e = 0.8;
  float amp = mix(0.055, 0.010, uGloss);
  vec2 g = vec2(paper(p + vec2(e, 0.0)) - paper(p - vec2(e, 0.0)), paper(p + vec2(0.0, e)) - paper(p - vec2(0.0, e))) * amp;
  float m = 0.0;
  if (uHasRelief > 0.5) {
    m = raised(p, 0.0);
    float d = 0.9;
    vec2 r = vec2(raised(p + vec2(d, 0.0), 1.0) - raised(p - vec2(d, 0.0), 1.0), raised(p + vec2(0.0, d), 1.0) - raised(p - vec2(0.0, d), 1.0)) * 0.62;
    d = 2.6;
    r += vec2(raised(p + vec2(d, 0.0), 2.6) - raised(p - vec2(d, 0.0), 2.6), raised(p + vec2(0.0, d), 2.6) - raised(p - vec2(0.0, d), 2.6)) * 0.34;
    g = g * (1.0 - 0.5 * m) + r;
  }
  vec3 N = normalize(vec3(-g, 1.0));

  // How lit this point is, compared with a flat card lying still.
  float k = max(dot(N, L), 0.0) / L0.z;
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float shine = mix(pow(nh, 14.0) * 0.10, pow(nh, 90.0) * 0.55 + pow(nh, 12.0) * 0.10, uGloss);
  float dark = clamp((1.0 - k) * 0.62, 0.0, 0.7);
  float white = clamp((k - 1.0) * 0.38, 0.0, 0.6) + shine;
  vec4 c = vec4(vec3(0.0), dark);
  c = vec4(vec3(white), white) + c * (1.0 - white);

  if (uHasFoil > 0.5 && m > 0.0) {
    // Foil is a mirror laid over the paper, so it keeps a little of the tooth.
    vec2 crinkle = vec2(noise(p * 0.055) - 0.5, noise(p * 0.055 + 19.0) - 0.5) * 0.22 + vec2(noise(p * 0.7) - 0.5, noise(p * 0.7 + 5.0) - 0.5) * 0.05;
    vec3 F = normalize(vec3(-g * 0.8 + crinkle, 1.0));
    vec3 R = rx * (ry * reflect(-V, F));
    float v = room(R);
    vec3 metal = uFoil * uFoil;
    vec3 col = metal * v * 1.15 + vec3(1.0, 0.97, 0.9) * max(v - 1.05, 0.0) * 0.55;
    c = mix(c, vec4(sqrt(clamp(col, 0.0, 1.0)), 1.0), smoothstep(0.15, 0.75, m));
  }
  frag = vec4(min(c.rgb, c.a), c.a);
}`;

/**
 * TiltCard: a printed card you can pick up by looking at it. The light stays
 * put and the card moves, so the tooth of the paper, the pressed edges and the
 * foil all catch it at the right moment; the cut edge shows on the side that
 * turns away and the shadow is the card's own outline projected on the table.
 *
 * Children stay ordinary HTML. The light is one transparent WebGL2 layer that
 * draws only while the card is moving; without WebGL2 a soft CSS sheen does the
 * job. Mouse, pen and touch drag all work, and vertical scrolling is left alone.
 * With reduced motion the card lies still.
 */
export function TiltCard({
  children,
  className,
  wrapperClassName,
  max = 12,
  glare = true,
  scale = 1.02,
  material = "paper",
  relief,
  foil,
  thickness = 2.5,
  edge = "color-mix(in srgb, var(--ro-surface, #ffffff) 78%, #000)",
  style,
  onPointerEnter,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  ...props
}: TiltCardProps) {
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const near = useRef<HTMLDivElement>(null);
  const far = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLCanvasElement>(null);
  const reduced = usePrefersReducedMotion();
  const live = useRef({ max, scale, foil, material });
  live.current = { max, scale, foil, material };
  const point = useRef<(x: number, y: number, on: boolean) => void>(() => {});
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    const card = body.current;
    const front = face.current;
    const canvas = layer.current;
    if (!card || !front) return;

    // x, y: tilt in degrees; up: 0 lying on the table, 1 in the hand.
    const s = { x: 0, y: 0, up: 0, vx: 0, vy: 0, vu: 0, tx: 0, ty: 0, tu: 0 };
    let raf = 0;
    let last = 0;
    let dead = false;
    let w = 0;
    let h = 0;

    /* ---- light ---- */
    const gl = canvas?.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power" }) ?? null;
    const flat = gl ? null : (canvas?.getContext("2d") ?? null);
    let prog: WebGLProgram | null = null;
    let vao: WebGLVertexArrayObject | null = null;
    let tex: WebGLTexture | null = null;
    let art: HTMLImageElement | HTMLCanvasElement | null = null;
    let px = 1;
    const u = (n: string) => gl!.getUniformLocation(prog!, n);

    const upload = () => {
      if (!gl || !prog || !art) return;
      tex ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      } catch {
        art = null; // a cross-origin picture without CORS headers
      }
    };
    const build = () => {
      if (!gl || gl.isContextLost()) return;
      const p = gl.createProgram();
      if (!p) return;
      for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
        const sh = gl.createShader(type);
        if (!sh) return;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error("[TiltCard] " + gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
        gl.deleteShader(sh);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
      prog = p;
      vao = gl.createVertexArray();
      tex = null;
      upload();
    };
    const shine = () => {
      if (!canvas || !w) return;
      const o = live.current;
      if (flat) {
        flat.clearRect(0, 0, canvas.width, canvas.height);
        if (art) {
          flat.drawImage(art, 0, 0, canvas.width, canvas.height);
          flat.globalCompositeOperation = "source-in";
          flat.fillStyle = o.foil ?? "rgba(0,0,0,.08)";
          flat.fillRect(0, 0, canvas.width, canvas.height);
          flat.globalCompositeOperation = "source-over";
        }
        const c = 0.35 - s.y / 40 + s.x / 40;
        const g = flat.createLinearGradient(0, 0, canvas.width, canvas.height);
        [[c - 0.35, 0], [c, 0.16], [c + 0.35, 0]].forEach(([at, a]) => g.addColorStop(Math.min(1, Math.max(0, at)), `rgba(255,255,255,${a})`));
        flat.fillStyle = g;
        flat.fillRect(0, 0, canvas.width, canvas.height);
        return;
      }
      if (!gl || !prog || gl.isContextLost()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform2f(u("uPx"), w, h);
      gl.uniform1f(u("uScale"), px);
      gl.uniform2f(u("uTilt"), (s.x * Math.PI) / 180, (s.y * Math.PI) / 180);
      gl.uniform1f(u("uGloss"), o.material === "gloss" ? 1 : 0);
      gl.uniform1f(u("uHasRelief"), art && tex ? 1 : 0);
      gl.uniform1f(u("uHasFoil"), o.foil ? 1 : 0);
      const f = rgb(o.foil ?? "#c9a25a");
      gl.uniform3f(u("uFoil"), f[0], f[1], f[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    /* ---- pose ---- */
    const pose = () => {
      const a = (s.x * Math.PI) / 180;
      const b = (s.y * Math.PI) / 180;
      const k = 1 + (live.current.scale - 1) * s.up;
      card.style.transform = `translateZ(${(s.up * 14).toFixed(2)}px) rotateX(${s.x.toFixed(3)}deg) rotateY(${s.y.toFixed(3)}deg) scale(${k.toFixed(4)})`;
      // A lamp up and to the left drops every point (x, y, z) of the card at
      // (x + z * lx, y + z * ly). That is an affine map, so CSS can do it exactly.
      const lx = 0.34;
      const ly = 0.5;
      const [ux, uy, uz] = [Math.cos(b), Math.sin(a) * Math.sin(b), -Math.cos(a) * Math.sin(b)];
      const [vy, vz] = [Math.cos(a), Math.sin(a)];
      // High enough that its lowest corner still clears the table.
      const z = 1.5 + s.up * 12 + (Math.abs(uz) * w + Math.abs(vz) * h) / 2;
      const m = [ux + uz * lx, uy + uz * ly, vz * lx, vy + vz * ly].map((v) => (v * k).toFixed(4));
      const t = `matrix(${m.join()},${(z * lx).toFixed(2)},${(z * ly).toFixed(2)})`;
      if (near.current) {
        near.current.style.transform = t;
        near.current.style.opacity = String(0.42 - 0.3 * s.up);
      }
      if (far.current) {
        far.current.style.transform = t;
        far.current.style.opacity = String(0.16 + 0.16 * s.up);
      }
      shine();
    };

    const frame = (now: number) => {
      raf = 0;
      if (dead) return;
      const dt = Math.min(0.032, last ? (now - last) / 1000 : 1 / 60);
      last = now;
      let busy = false;
      const ease = (p: "x" | "y" | "up", v: "vx" | "vy" | "vu", t: number, om: number) => {
        const d = s[p] - t;
        const e = Math.exp(-om * dt);
        const c = (s[v] + om * d) * dt;
        s[p] = t + (d + c) * e;
        s[v] = (s[v] - om * c) * e;
        if (Math.abs(d) > 0.003 || Math.abs(s[v]) > 0.02) busy = true;
      };
      ease("x", "vx", s.tx, s.tu ? 17 : 11);
      ease("y", "vy", s.ty, s.tu ? 17 : 11);
      ease("up", "vu", s.tu, 14);
      pose();
      if (busy) raf = requestAnimationFrame(frame);
      else last = 0;
    };
    const wake = () => {
      if (!raf && !dead) raf = requestAnimationFrame(frame);
    };

    point.current = (cx, cy, on) => {
      if (reduced) return;
      s.tu = on ? 1 : 0;
      if (on && root.current) {
        // Measured on the box that does not move, or the card chases itself.
        const r = root.current.getBoundingClientRect();
        const nx = Math.min(1, Math.max(-1, ((cx - r.left) / r.width) * 2 - 1));
        const ny = Math.min(1, Math.max(-1, ((cy - r.top) / r.height) * 2 - 1));
        s.ty = nx * live.current.max;
        s.tx = -ny * live.current.max;
      } else s.tx = s.ty = 0;
      wake();
    };
    refresh.current = shine;

    const resize = () => {
      w = front.offsetWidth;
      h = front.offsetHeight;
      if (canvas && w && h) {
        px = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
        canvas.width = Math.round(w * px);
        canvas.height = Math.round(h * px);
      }
      pose();
    };
    const lost = (e: Event) => {
      e.preventDefault();
      prog = null;
    };
    const back = () => {
      build();
      shine();
    };
    build();
    if (typeof relief === "string") {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        if (dead) return;
        art = im;
        upload();
        shine();
      };
      im.src = relief;
    } else if (relief) {
      art = relief;
      upload();
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(front);
    canvas?.addEventListener("webglcontextlost", lost);
    canvas?.addEventListener("webglcontextrestored", back);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas?.removeEventListener("webglcontextlost", lost);
      canvas?.removeEventListener("webglcontextrestored", back);
      point.current = () => {};
      refresh.current = () => {};
      if (gl) {
        // The context itself is left alone: the canvas hands back the same one
        // on the next mount, so losing it here would break that mount.
        gl.deleteProgram(prog);
        gl.deleteTexture(tex);
        gl.deleteVertexArray(vao);
      }
    };
  }, [relief, glare, reduced]);

  useEffect(() => refresh.current(), [foil, material]);

  const slices = Math.max(0, Math.min(8, Math.round(thickness / 0.6)));
  const round = "rounded-[var(--ro-card-radius,6px)]";

  return (
    <div
      ref={root}
      {...props}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        if (e.pointerType !== "touch") point.current(e.clientX, e.clientY, true);
      }}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        point.current(e.clientX, e.clientY, true);
      }}
      onPointerMove={(e) => {
        onPointerMove?.(e);
        point.current(e.clientX, e.clientY, true);
      }}
      onPointerUp={(e) => {
        onPointerUp?.(e);
        if (e.pointerType === "touch") point.current(0, 0, false);
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        point.current(0, 0, false);
      }}
      onPointerCancel={(e) => {
        onPointerCancel?.(e);
        point.current(0, 0, false);
      }}
      className={cn("relative w-fit max-w-full touch-pan-y", wrapperClassName)}
      style={{ perspective: 1100, ...style }}
    >
      <div ref={near} aria-hidden className={cn("pointer-events-none absolute inset-0 bg-black opacity-40 blur-[3px]", round)} />
      <div ref={far} aria-hidden className={cn("pointer-events-none absolute inset-0 bg-black opacity-15 blur-[16px]", round)} />
      <div ref={body} className="relative" style={{ transformStyle: "preserve-3d" }}>
        {Array.from({ length: slices }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className={cn("pointer-events-none absolute inset-0", round)}
            style={{ background: edge, transform: `translateZ(${(-(i + 1) * thickness) / slices}px)`, filter: i % 2 ? "brightness(.93)" : undefined }}
          />
        ))}
        <div ref={face} className={cn("relative overflow-hidden bg-[var(--ro-surface,#ffffff)] text-[var(--ro-fg,#16181a)]", round, className)}>
          {children}
        </div>
        {glare && <canvas ref={layer} aria-hidden className={cn("pointer-events-none absolute inset-0 h-full w-full", round)} style={{ transform: "translateZ(0.2px)" }} />}
      </div>
    </div>
  );
}

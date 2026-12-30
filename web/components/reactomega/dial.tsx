"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface DialMark {
  /** Where on the scale it sits. */
  value: number;
  /** What is printed next to it. Leave out for a longer tick with no text. */
  label?: string;
}

export interface DialProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange" | "children"> {
  /** Current value, when you control it. */
  value?: number;
  /** Starting value, and where a double-click returns to. @default min */
  defaultValue?: number;
  /** Called while the knob turns. */
  onValueChange?: (value: number) => void;
  /** Called once when the hand lets go, or after a key press. */
  onValueCommit?: (value: number) => void;
  /** Lowest value. @default 0 */
  min?: number;
  /** Highest value. @default 100 */
  max?: number;
  /** Distance between two positions. @default 1 */
  step?: number;
  /** Step used while Shift is held. @default step / 10, or `step` when `detents` is true */
  fineStep?: number;
  /** `true`: the knob clicks into every step. A list: it catches at just those values. @default false */
  detents?: boolean | number[];
  /** Printed scale. @default min and max */
  marks?: DialMark[];
  /** Number of small ticks between min and max; 0 for none. @default one per step, at most 50 */
  ticks?: number;
  /** Degrees between the two end stops. @default 280 */
  sweep?: number;
  /** Diameter of the knob in px. @default 128 */
  size?: number;
  /** Metal of the knob. @default "aluminium" */
  finish?: "aluminium" | "black" | "brass";
  /** `"pointer"` lets the highlight follow the mouse; `"fixed"` keeps the light up and to the left. @default "fixed" */
  light?: "fixed" | "pointer";
  /** Turns the value into words for screen readers, for example `(v) => v + " degrees"`. */
  formatValue?: (value: number) => string;
  /** @default false */
  disabled?: boolean;
  /** Form field name. */
  name?: string;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const RAD = Math.PI / 180;
const LAMP = -128 * RAD; // screen angle the light comes from: up and to the left

const FINISH = {
  aluminium: { base: [205, 208, 211], lo: 0.5, hi: 1.24, line: "#1b1d1f", lip: 255 },
  brass: { base: [203, 172, 112], lo: 0.46, hi: 1.3, line: "#2b2010", lip: 255 },
  black: { base: [54, 56, 59], lo: 0.55, hi: 1.95, line: "#f4f4f2", lip: 120 },
} as const;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const tidy = (v: number) => Number(v.toFixed(8));

/**
 * The parts of a turned knob that do not change when it spins: a spun face and
 * a polished chamfer. Both are surfaces of revolution, so their highlights stay
 * with the lamp however far you turn. One bitmap, painted once per size.
 */
function turnedFace(px: number, finish: keyof typeof FINISH) {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const x = c.getContext("2d");
  if (!x) return c;
  const { base, lo, hi } = FINISH[finish];
  const im = x.createImageData(px, px);
  const R = px / 2;
  // Tool marks: one random depth per hairline of radius.
  const rings = new Float32Array(Math.ceil(R) + 2);
  let seed = 11;
  for (let i = 0; i < rings.length; i++) rings[i] = ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  const face = 0.845;
  const rim = 0.905;
  for (let j = 0; j < px; j++)
    for (let i = 0; i < px; i++) {
      const dx = (i + 0.5 - R) / R;
      const dy = (j + 0.5 - R) / R;
      const r = Math.hypot(dx, dy);
      if (r > rim + 2 / R) continue;
      const a = Math.atan2(dy, dx); // lamp sits at angle 0 in this bitmap
      const cos = Math.cos(a);
      // Face: grooves scatter light along the radius, so it glows in two
      // opposite wedges, plus a fainter pair from a window to the side.
      const k = rings[Math.floor(r * R)] * 0.6 + rings[Math.floor(r * R * 0.5)] * 0.4;
      const main = Math.pow(Math.abs(Math.cos(a + k * 0.05)), 9 + k * 3);
      const side = Math.pow(Math.abs(Math.cos(a - 1.25 + k * 0.07)), 16);
      const soft = 0.5 + 0.5 * Math.cos(2 * a);
      let v = lo + (hi - lo) * (0.30 + 0.16 * soft + 0.5 * main + 0.2 * side) + k * 0.035;
      v += 0.05 * -dx * r; // very slightly dished
      const hub = clamp((0.06 - r) / 0.05, 0, 1);
      v = v * (1 - hub) + (lo + (hi - lo) * 0.45) * hub;
      // Chamfer: polished and tilted outwards, bright towards the lamp.
      const lit = Math.max(0, cos);
      const ch = lo * 0.62 + (hi - lo * 0.62) * (0.18 + 0.52 * lit + 0.55 * Math.pow(lit, 14)) + 0.12 * Math.pow(Math.max(0, -cos), 6);
      const t = clamp((r - face) * R + 0.5, 0, 1);
      v = v * (1 - t) + ch * t;
      // The crisp edge where the two cuts meet.
      v += Math.exp(-(((r - face) * R) ** 2) / 1.1) * 0.22 * (0.4 + 0.6 * lit);
      const o = (j * px + i) * 4;
      im.data[o] = base[0] * v;
      im.data[o + 1] = base[1] * v;
      im.data[o + 2] = base[2] * v;
      im.data[o + 3] = 255 * clamp((rim - r) * R + 0.5, 0, 1);
    }
  x.putImageData(im, 0, 0);
  return c;
}

/**
 * Dial: a machined knob with a printed scale. Grab the rim and it turns with
 * your hand; grab the middle and it follows up and down. Shift slows it to a
 * tenth, detents catch it, a double-click puts it back.
 *
 * It is a `slider` to assistive technology: arrows, Page Up and Down, Home and
 * End all work, Shift with an arrow takes a fine step, Backspace resets. Drawn
 * on a 2D canvas, so a panel full of them costs no WebGL contexts.
 */
export const Dial = forwardRef<HTMLDivElement, DialProps>(function Dial(
  {
    value: controlled,
    defaultValue,
    onValueChange,
    onValueCommit,
    min = 0,
    max = 100,
    step = 1,
    fineStep,
    detents = false,
    marks,
    ticks,
    sweep = 280,
    size = 128,
    finish = "aluminium",
    light = "fixed",
    formatValue,
    disabled = false,
    name,
    className,
    style,
    ...rest
  },
  forwarded,
) {
  const reduced = usePrefersReducedMotion();
  const span = max - min || 1;
  const home = clamp(defaultValue ?? min, min, max);
  const [inner, setInner] = useState(home);
  const value = clamp(controlled ?? inner, min, max);
  const every = detents === true;
  const fine = fineStep ?? (every ? step : step / 10);

  const knob = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useImperativeHandle(forwarded, () => knob.current as HTMLDivElement, []);

  // Room for the printed scale around the knob.
  const printed = useMemo(() => marks ?? [{ value: min, label: String(min) }, { value: max, label: String(max) }], [marks, min, max]);
  const lettered = printed.some((m) => m.label);
  const gap = Math.max(7, size * 0.07);
  const long = Math.max(7, size * 0.07);
  const pad = Math.ceil(gap + long + (lettered ? 26 : 4));
  const box = size + pad * 2;
  const count = ticks ?? Math.min(50, Math.round(span / step));

  const angleOf = useCallback((v: number) => (((v - min) / span) * sweep - sweep / 2) * RAD, [min, span, sweep]);

  /* ---- drawing ---- */
  const view = useRef({ angle: angleOf(value), speed: 0, target: angleOf(value), lamp: LAMP, lampTo: LAMP, grip: 0, raf: 0, last: 0 });
  const face = useRef<{ key: string; bitmap: HTMLCanvasElement } | null>(null);
  const M = 26; // canvas margin for the shadow, in px

  const paint = useCallback(() => {
    const el = canvas.current;
    const x = el?.getContext("2d");
    if (!el || !x) return;
    const dpr = clamp(window.devicePixelRatio || 1, 2, 3);
    const side = Math.round((size + M * 2) * dpr);
    if (el.width !== side) el.width = el.height = side;
    const key = `${size}/${dpr}/${finish}`;
    if (face.current?.key !== key) face.current = { key, bitmap: turnedFace(Math.round(size * dpr), finish) };
    const { angle, lamp, grip } = view.current;
    const f = FINISH[finish];
    const R = size / 2;
    x.setTransform(dpr, 0, 0, dpr, side / 2, side / 2);
    x.clearRect(-side, -side, side * 2, side * 2);

    // Shadow on the panel: a tight dark one where they nearly touch, and a
    // long soft one leaning away from the lamp.
    const sx = -Math.cos(lamp);
    const sy = -Math.sin(lamp);
    const drop = (off: number, blur: number, a: number, r: number) => {
      const g = x.createRadialGradient(sx * off, sy * off, Math.max(0, r - blur), sx * off, sy * off, r + blur);
      g.addColorStop(0, `rgba(0,0,0,${a})`);
      g.addColorStop(0.5, `rgba(0,0,0,${a * 0.42})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.beginPath();
      x.arc(sx * off, sy * off, r + blur, 0, Math.PI * 2);
      x.fill();
    };
    const lift = Math.min(9, size * 0.07);
    drop(lift, 11, 0.34, R - 2);
    drop(1.2, 3, 0.5, R - 0.5);

    // Grip: flutes cut into a slightly tapered side. Each has two flanks that
    // face different ways, so the light travels round them as the knob turns.
    const flutes = Math.round(clamp(size * 0.42, 28, 72));
    const inR = R * 0.9;
    const tone = (a: number, k: number) => {
      const lit = Math.max(0, Math.cos(a - lamp));
      const v = f.lo * 0.5 + (f.hi - f.lo * 0.5) * (0.10 + 0.55 * lit + 0.30 * lit ** 10) * k;
      return `rgb(${f.base.map((b) => Math.min(255, Math.round(b * v))).join()})`;
    };
    x.fillStyle = tone(lamp + 1.9, 0.5);
    x.beginPath();
    x.arc(0, 0, R * 0.955, 0, Math.PI * 2);
    x.fill();
    const w = (Math.PI * 2) / flutes;
    for (let i = 0; i < flutes; i++) {
      const a = angle + i * w;
      const seg = (from: number, to: number, lean: number, k: number) => {
        x.fillStyle = tone(a + lean, k);
        x.beginPath();
        x.arc(0, 0, inR, a + from * w, a + to * w);
        x.lineTo(Math.cos(a + to * w * 0.96) * R, Math.sin(a + to * w * 0.96) * R);
        x.lineTo(Math.cos(a + from * w * 0.96) * R, Math.sin(a + from * w * 0.96) * R);
        x.closePath();
        x.fill();
      };
      seg(-0.36, -0.12, -0.95, 0.9);
      seg(-0.14, 0.14, 0, 1);
      seg(0.12, 0.36, 0.95, 0.9);
    }

    // Turned face and chamfer, carried round only by the lamp.
    x.save();
    x.rotate(lamp);
    x.drawImage(face.current.bitmap, -R, -R, size, size);
    x.restore();

    // Index line: a milled slot, filled with paint. Its far wall catches light.
    const up = angle - Math.PI / 2;
    const [ux, uy] = [Math.cos(up), Math.sin(up)];
    const slot = Math.max(2.4, size * 0.026);
    const cut = (ox: number, oy: number, color: string, lw: number) => {
      x.strokeStyle = color;
      x.lineWidth = lw;
      x.lineCap = "round";
      x.beginPath();
      x.moveTo(ux * R * 0.5 + ox, uy * R * 0.5 + oy);
      x.lineTo(ux * R * 0.775 + ox, uy * R * 0.775 + oy);
      x.stroke();
    };
    cut(sx * 0.8, sy * 0.8, `rgba(${f.lip},${f.lip},${f.lip},.75)`, slot);
    cut(-sx * 0.4, -sy * 0.4, "rgba(0,0,0,.55)", slot);
    cut(0, 0, f.line, slot * 0.86);
    if (grip > 0.01) {
      x.fillStyle = `rgba(0,0,0,${0.05 * grip})`;
      x.beginPath();
      x.arc(0, 0, R * 0.9, 0, Math.PI * 2);
      x.fill();
    }
  }, [size, finish]);

  const run = useCallback(() => {
    const v = view.current;
    if (v.raf) return;
    v.last = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.032, v.last ? (now - v.last) / 1000 : 1 / 60);
      v.last = now;
      // Critically damped spring, in closed form so any frame rate is stable.
      const om = 42;
      const d = v.angle - v.target;
      const e = Math.exp(-om * dt);
      const t = (v.speed + om * d) * dt;
      v.angle = v.target + (d + t) * e;
      v.speed = (v.speed - om * t) * e;
      let turn = v.lampTo - v.lamp;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      v.lamp += turn * (1 - Math.exp(-dt * 12));
      const busy = Math.abs(d) > 0.0004 || Math.abs(v.speed) > 0.004 || Math.abs(turn) > 0.004;
      if (!busy) {
        v.angle = v.target;
        v.speed = 0;
      }
      paint();
      v.raf = busy ? requestAnimationFrame(frame) : 0;
    };
    v.raf = requestAnimationFrame(frame);
  }, [paint]);

  const pull = useRef(0); // how far the hand has gone past the current detent
  const aim = useCallback(
    (v: number) => {
      const s = view.current;
      s.target = angleOf(v) + pull.current;
      if (reduced) {
        s.angle = s.target;
        s.lamp = s.lampTo;
        paint();
      } else run();
    },
    [angleOf, paint, reduced, run],
  );

  useIsoLayoutEffect(() => {
    const s = view.current;
    if (!face.current) s.angle = s.target = angleOf(value);
    paint();
    return () => {
      cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
    // Painting on mount and when the look changes; turning is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paint]);
  useEffect(() => aim(value), [aim, value]);

  // The lamp can follow the mouse anywhere on the page.
  useEffect(() => {
    if (light !== "pointer" || reduced) {
      view.current.lampTo = LAMP;
      run();
      return;
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = canvas.current?.getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > window.innerHeight) return;
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) < 6) return;
      view.current.lampTo = Math.atan2(dy, dx);
      run();
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [light, reduced, run]);

  /* ---- value ---- */
  const now = useRef(value);
  now.current = value;
  const set = useCallback(
    (v: number) => {
      const next = tidy(clamp(v, min, max));
      if (next === now.current) return false;
      now.current = next;
      if (controlled === undefined) setInner(next);
      onValueChange?.(next);
      return true;
    },
    [controlled, max, min, onValueChange],
  );
  const snap = useCallback(
    (raw: number, by: number) => {
      const v = clamp(min + Math.round((raw - min) / by) * by, min, max);
      if (Array.isArray(detents)) {
        const reach = span * 0.018;
        const catchAt = detents.find((d) => Math.abs(d - raw) < reach);
        if (catchAt !== undefined) return catchAt;
      }
      // The far end counts as a position even when the steps do not reach it.
      return max - raw < by / 2 && raw > v ? max : v;
    },
    [detents, max, min, span],
  );

  /* ---- hand ---- */
  const drag = useRef<{ id: number; raw: number; x: number; y: number; a: number; rim: boolean; from: number } | null>(null);
  const angleAt = (e: React.PointerEvent) => {
    const r = knob.current!.getBoundingClientRect();
    const dx = e.clientX - r.left - r.width / 2;
    const dy = e.clientY - r.top - r.height / 2;
    return { a: Math.atan2(dy, dx), d: Math.hypot(dx, dy) / (r.width / 2) };
  };
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    rest.onPointerDown?.(e);
    if (disabled || e.button || drag.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { a, d } = angleAt(e);
    drag.current = { id: e.pointerId, raw: value, x: e.clientX, y: e.clientY, a, rim: d > 0.45, from: value };
    view.current.grip = 1;
    paint();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    rest.onPointerMove?.(e);
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    let delta: number;
    const { a, d } = angleAt(e);
    if (g.rim) {
      let t = a - g.a;
      t -= Math.round(t / (Math.PI * 2)) * Math.PI * 2;
      // Crossing the middle would fling the value, so ease off there.
      delta = (t / RAD / sweep) * span * clamp(d / 0.35, 0, 1);
    } else delta = ((e.clientX - g.x - (e.clientY - g.y)) / 220) * span;
    g.a = a;
    g.x = e.clientX;
    g.y = e.clientY;
    g.raw = clamp(g.raw + delta * (e.shiftKey ? 0.1 : 1), min, max);
    const next = snap(g.raw, e.shiftKey ? fine : step);
    // Between detents the knob gives a little, then drops into the next one.
    const slack = ((g.raw - next) / span) * sweep * RAD;
    pull.current = every ? slack * 0.4 : 0;
    if (set(next) && every && e.pointerType === "touch") navigator.vibrate?.(4);
    aim(next);
  };
  const release = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    pull.current = 0;
    view.current.grip = 0;
    aim(now.current);
    paint();
    if (now.current !== g.from) onValueCommit?.(now.current);
  };
  const reset = () => {
    if (!disabled && set(home)) onValueCommit?.(home);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    rest.onKeyDown?.(e);
    if (disabled || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const by = e.shiftKey ? fine : step;
    const page = Math.max(step, tidy(Math.round(span / 10 / step) * step));
    const from = now.current;
    const to: Record<string, number> = {
      ArrowUp: from + by,
      ArrowRight: from + by,
      ArrowDown: from - by,
      ArrowLeft: from - by,
      PageUp: from + page,
      PageDown: from - page,
      Home: min,
      End: max,
      Backspace: home,
      Delete: home,
    };
    if (!(e.key in to)) return;
    e.preventDefault();
    if (set(to[e.key])) onValueCommit?.(now.current);
  };

  // The wheel turns it only while it has focus, so scrolling past is safe.
  useEffect(() => {
    const el = knob.current;
    if (!el || disabled) return;
    let sum = 0;
    const wheel = (e: WheelEvent) => {
      if (document.activeElement !== el || e.ctrlKey) return;
      e.preventDefault();
      sum += -(e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : 1);
      const n = Math.trunc(sum / 40);
      if (!n) return;
      sum -= n * 40;
      if (set(now.current + n * (e.shiftKey ? fine : step))) onValueCommit?.(now.current);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [disabled, fine, onValueCommit, set, step]);

  /* ---- scale ---- */
  const at = (v: number, r: number) => {
    const a = angleOf(v) - Math.PI / 2;
    return [Math.round((box / 2 + Math.cos(a) * r) * 100) / 100, Math.round((box / 2 + Math.sin(a) * r) * 100) / 100];
  };
  const inner0 = size / 2 + gap;
  const {
    onPointerDown: _a,
    onPointerMove: _b,
    onPointerUp,
    onPointerCancel,
    onDoubleClick,
    onKeyDown: _c,
    "aria-valuetext": valueText,
    ...aria
  } = rest;

  return (
    <div className={cn("relative select-none", disabled && "opacity-45", className)} style={{ width: box, height: box, ...style }}>
      <svg aria-hidden width={box} height={box} viewBox={`0 0 ${box} ${box}`} className="pointer-events-none absolute inset-0 overflow-visible">
        <g className="stroke-[var(--ro-muted,#62676d)]" strokeWidth={1}>
          {count > 0 &&
            Array.from({ length: count + 1 }, (_, i) => {
              const v = min + (i / count) * span;
              if (printed.some((m) => Math.abs(m.value - v) < span / 1e4)) return null;
              const [x1, y1] = at(v, inner0 + long * 0.35);
              const [x2, y2] = at(v, inner0 + long);
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} opacity={0.75} />;
            })}
        </g>
        {printed.map((m) => {
          const [x1, y1] = at(m.value, inner0);
          const [x2, y2] = at(m.value, inner0 + long);
          const a = angleOf(m.value);
          const [tx, ty] = at(m.value, inner0 + long + 6);
          const s = Math.sin(a);
          const c = Math.cos(a);
          return (
            <g key={m.value}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={1.75} className="stroke-[var(--ro-fg,#16181a)]" />
              {m.label && (
                <text
                  x={tx}
                  y={ty}
                  dy={c > 0.5 ? "-0.05em" : c < -0.5 ? "0.75em" : "0.35em"}
                  textAnchor={s > 0.25 ? "start" : s < -0.25 ? "end" : "middle"}
                  fontSize={13}
                  className="fill-[var(--ro-fg,#16181a)] tabular-nums"
                >
                  {m.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute" style={{ left: pad - M, top: pad - M, width: size + M * 2, height: size + M * 2 }} />
      <div
        {...aria}
        ref={knob}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText ?? formatValue?.(value) ?? printed.find((m) => m.value === value)?.label}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => {
          onPointerUp?.(e);
          release(e);
        }}
        onPointerCancel={(e) => {
          onPointerCancel?.(e);
          release(e);
        }}
        onDoubleClick={(e) => {
          onDoubleClick?.(e);
          reset();
        }}
        onKeyDown={onKeyDown}
        className={cn(
          "absolute touch-none rounded-full outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ro-fg,#16181a)]",
          disabled ? "cursor-not-allowed" : "cursor-grab active:cursor-grabbing",
        )}
        style={{ left: pad, top: pad, width: size, height: size }}
      />
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
    </div>
  );
});

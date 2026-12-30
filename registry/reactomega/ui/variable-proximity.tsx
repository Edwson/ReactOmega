"use client";

import { useEffect, useRef, type ElementType } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface VariableProximityProps {
  text: string;
  /** Font axes at rest. @default "'wght' 400, 'opsz' 9" */
  fromFontVariationSettings?: string;
  /** Font axes right under the pointer. @default "'wght' 900, 'opsz' 40" */
  toFontVariationSettings?: string;
  /** How far the pointer reaches, in px. @default 120 */
  radius?: number;
  /** How the effect fades with distance. @default "gaussian" */
  falloff?: "linear" | "gaussian" | "exponential";
  className?: string;
  /** Element to render as. @default "span" */
  as?: ElementType;
}

function parse(s: string) {
  const map: Record<string, number> = {};
  const axis = /["'](\w{4})["']\s+(-?[\d.]+)/g;
  let m: RegExpExecArray | null;
  while ((m = axis.exec(s))) map[m[1]] = parseFloat(m[2]);
  return map;
}

interface Letter {
  el: HTMLSpanElement;
  /** Left edge and centre at rest, inside the host. */
  x: number;
  cx: number;
  cy: number;
  line: number;
  /** Advance width at five points along the axis. */
  widths: number[];
  t: number;
}

const widthAt = (w: number[], t: number) => {
  const f = Math.min(1, Math.max(0, t)) * (w.length - 1);
  const i = Math.min(w.length - 2, Math.floor(f));
  return w[i] + (w[i + 1] - w[i]) * (f - i);
};

/**
 * VariableProximity: letters gain weight near the pointer while the line keeps
 * its length. The extra width of the heavy letters is taken back evenly from
 * the spacing of the whole line, so both ends stay put. At rest it is ordinary
 * text. Put it in a link or button and keyboard focus runs the weight across once.
 * Needs a variable font.
 */
export function VariableProximity({
  text,
  fromFontVariationSettings = "'wght' 400, 'opsz' 9",
  toFontVariationSettings = "'wght' 900, 'opsz' 40",
  radius = 120,
  falloff = "gaussian",
  className,
  as: Tag = "span",
}: VariableProximityProps) {
  const host = useRef<HTMLElement>(null);
  const base = useRef<HTMLSpanElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = host.current;
    const plain = base.current;
    const over = layer.current;
    if (!el || !plain || !over || reduced) return;

    const from = parse(fromFontVariationSettings);
    const to = parse(toFontVariationSettings);
    const axes = Array.from(new Set([...Object.keys(from), ...Object.keys(to)]));
    const settings = (t: number) =>
      axes
        .map((a) => {
          const f = from[a] ?? to[a];
          return `'${a}' ${(f + ((to[a] ?? f) - f) * t).toFixed(1)}`;
        })
        .join(", ");
    const curve = (d: number) => {
      const x = Math.min(1, d / radius);
      if (falloff === "linear") return 1 - x;
      if (falloff === "exponential") return (1 - x) * (1 - x);
      return (Math.exp(-4 * x * x) - Math.exp(-4)) / (1 - Math.exp(-4));
    };

    let letters: Letter[] = [];
    let lineCount = 0;
    let raf = 0;
    let last = 0;
    let pointer: { x: number; y: number } | null = null;
    let sweep: { start: number; ms: number } | null = null;

    const teardown = () => {
      letters = [];
      over.textContent = "";
      plain.style.opacity = "";
    };

    /** Lay a copy of each letter exactly over the browser's own setting. */
    const build = () => {
      const node = plain.firstChild;
      if (!(node instanceof Text)) return false;
      const box = el.getBoundingClientRect();
      const scale = el.offsetWidth ? box.width / el.offsetWidth : 1;
      const range = document.createRange();
      const cache = new Map<string, number[]>();
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
      over.appendChild(probe);
      const widths = (ch: string) => {
        let w = cache.get(ch);
        if (!w) {
          // Ten in a row evens out rounding.
          probe.textContent = ch.repeat(10);
          w = [0, 0.25, 0.5, 0.75, 1].map((t) => {
            probe.style.fontVariationSettings = settings(t);
            return parseFloat(getComputedStyle(probe).width) / 10;
          });
          cache.set(ch, w);
        }
        return w;
      };
      let top = NaN;
      let index = 0;
      lineCount = 0;
      const made: Letter[] = [];
      const frag = document.createDocumentFragment();
      for (const ch of Array.from(node.data)) {
        const start = index;
        index += ch.length;
        if (!ch.trim()) continue;
        range.setStart(node, start);
        range.setEnd(node, index);
        const r = range.getClientRects()[0];
        if (!r) continue;
        if (Number.isNaN(top) || Math.abs(r.top - top) > r.height / 2) {
          top = r.top;
          lineCount += 1;
        }
        const x = (r.left - box.left) / scale;
        const y = (r.top - box.top) / scale;
        const h = r.height / scale;
        const s = document.createElement("span");
        s.textContent = ch;
        s.style.cssText = `position:absolute;white-space:pre;left:${x}px;top:${y}px;line-height:${h}px;will-change:transform`;
        s.style.fontVariationSettings = settings(0);
        frag.appendChild(s);
        made.push({
          el: s,
          x,
          cx: x + r.width / scale / 2,
          cy: y + h / 2,
          line: lineCount - 1,
          widths: widths(ch),
          t: 0,
        });
      }
      probe.remove();
      over.appendChild(frag);
      letters = made;
      plain.style.opacity = "0";
      return made.length > 0;
    };

    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      if (!letters.length && !build()) return;
      const box = el.getBoundingClientRect();
      const scale = el.offsetWidth ? box.width / el.offsetWidth : 1;
      let px = pointer ? (pointer.x - box.left) / scale : NaN;
      const py = pointer ? (pointer.y - box.top) / scale : NaN;
      if (sweep) {
        const k = (now - sweep.start) / sweep.ms;
        if (k >= 1) sweep = null;
        else px = -radius + (el.offsetWidth + radius * 2) * k;
      }
      // Quick to rise, a little slower to let go.
      let moving = !!sweep;
      for (const l of letters) {
        const goal = sweep ? curve(Math.abs(px - l.cx)) : pointer ? curve(Math.hypot(px - l.cx, py - l.cy)) : 0;
        const k = 1 - Math.exp(-dt * (goal > l.t ? 22 : 12));
        l.t += (goal - l.t) * k;
        if (Math.abs(goal - l.t) < 0.004) l.t = goal;
        else moving = true;
      }
      for (let n = 0; n < lineCount; n++) {
        const row = letters.filter((l) => l.line === n);
        const grow = row.map((l) => widthAt(l.widths, l.t) - l.widths[0]);
        const extra = grow.reduce((a, b) => a + b, 0);
        const left = row[0]?.x ?? 0;
        const end = row.length ? row[row.length - 1].x + row[row.length - 1].widths[0] - left : 1;
        let sum = 0;
        row.forEach((l, i) => {
          // Everything gained so far, less this letter's share of the total.
          const given = (extra * (l.x - left + (l.widths[0] * i) / Math.max(1, row.length - 1))) / end;
          l.el.style.transform = `translateX(${(sum - given).toFixed(2)}px)`;
          l.el.style.fontVariationSettings = settings(l.t);
          sum += grow[i];
        });
      }
      if (moving) raf = requestAnimationFrame(frame);
      else {
        last = 0;
        if (letters.every((l) => l.t === 0)) teardown();
      }
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const near = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return (
        e.clientX > r.left - radius &&
        e.clientX < r.right + radius &&
        e.clientY > r.top - radius &&
        e.clientY < r.bottom + radius
      );
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" && touch !== e.pointerId) return;
      const inside = e.pointerType === "touch" || near(e);
      if (!inside && !pointer) return;
      pointer = inside ? { x: e.clientX, y: e.clientY } : null;
      if (inside) sweep = null;
      wake();
    };
    let touch = -1;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touch = e.pointerId;
      onMove(e);
    };
    const release = (e?: PointerEvent) => {
      if (e && e.pointerType !== "touch") return;
      touch = -1;
      pointer = null;
      wake();
    };
    const away = () => {
      pointer = null;
      if (letters.length) wake();
    };

    const control = el.closest<HTMLElement>("a[href],button,summary,[tabindex]");
    const onFocus = () => {
      if (!control?.matches(":focus-visible")) return;
      sweep = { start: performance.now(), ms: Math.min(1100, 500 + el.offsetWidth * 1.2) };
      wake();
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    document.documentElement.addEventListener("pointerleave", away);
    el.addEventListener("pointerdown", onDown);
    control?.addEventListener("focus", onFocus);
    const ro = new ResizeObserver(() => {
      if (letters.length) {
        teardown();
        wake();
      }
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      document.documentElement.removeEventListener("pointerleave", away);
      el.removeEventListener("pointerdown", onDown);
      control?.removeEventListener("focus", onFocus);
      teardown();
    };
  }, [text, fromFontVariationSettings, toFontVariationSettings, radius, falloff, reduced]);

  return (
    <Tag
      ref={host as React.Ref<HTMLElement>}
      className={cn("relative inline-block", className)}
      style={{ touchAction: "pan-y", fontVariationSettings: fromFontVariationSettings }}
    >
      <span ref={base}>{text}</span>
      <span ref={layer} aria-hidden dir="ltr" className="pointer-events-none absolute left-0 top-0 block h-0 w-0 select-none" />
    </Tag>
  );
}

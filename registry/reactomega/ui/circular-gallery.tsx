"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface CircularGalleryItem {
  /** Picture URL. */
  src: string;
  /** What the picture shows. Use "" when the label already says it. */
  alt: string;
  /** Name of the item, shown under the turntable. */
  label: string;
  /** A second line under the name. */
  detail?: string;
}

export interface CircularGalleryProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "onSelect" | "children"> {
  /** Extra classes for the outer box. */
  className?: string;
  /** What stands on the turntable, evenly spaced. @default [] */
  items?: CircularGalleryItem[];
  /** Distance from the middle to the items in px. Grows if they would touch. @default 260 */
  radius?: number;
  /** Width of one item in px. @default 160 */
  itemWidth?: number;
  /** Height of one item in px. @default itemWidth * 1.32 */
  itemHeight?: number;
  /** Always stop with an item at the front. @default true */
  snap?: boolean;
  /** How freely it spins, 0.5 to 0.99. @default 0.94 */
  friction?: number;
  /** Idle turn in degrees a second. Stops for a hand, focus, or reduced motion. @default 0 */
  autoRotate?: number;
  /** Item at the front, when you control it. */
  value?: number;
  /** Item at the front to begin with. @default 0 */
  defaultValue?: number;
  /** Called when a different item comes to the front. */
  onValueChange?: (index: number) => void;
  /** Called when the front item is opened with a click, Enter or Space. */
  onSelect?: (index: number, item: CircularGalleryItem) => void;
  /** Draw an item yourself, for example a product cut-out. */
  renderItem?: (item: CircularGalleryItem, index: number) => React.ReactNode;
}

const SLOP = 5; // px before a press becomes a drag
const LOOK = 8; // degrees the camera looks down
const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * CircularGallery: prints standing on a turntable. Drag it round and let it
 * run; it lands with one of them facing you. What is further back is dimmer and
 * softer, and past the halfway point you see the backs, because they are there.
 *
 * To assistive technology it is a listbox with one selected option, the one at
 * the front. Arrows, Home and End turn it, Enter opens the front item, and the
 * caption is announced. Vertical swipes still scroll the page.
 */
export function CircularGallery({
  className,
  items = [],
  radius = 260,
  itemWidth = 160,
  itemHeight,
  snap = true,
  friction = 0.94,
  autoRotate = 0,
  value,
  defaultValue = 0,
  onValueChange,
  onSelect,
  renderItem,
  "aria-label": ariaLabel = "Gallery",
  ...rest
}: CircularGalleryProps) {
  const reduced = usePrefersReducedMotion();
  const id = useId();
  const n = items.length;
  const gap = n ? 360 / n : 360;
  const H = itemHeight ?? Math.round(itemWidth * 1.32);
  // Neighbours must clear each other, however many there are.
  const R = Math.max(radius, n > 2 ? (itemWidth * 1.06) / 2 / Math.tan(Math.PI / n) : itemWidth * 0.6);
  const plate = R + Math.max(18, itemWidth * 0.14);

  const [inner, setInner] = useState(defaultValue);
  const active = n ? mod(Math.round(value ?? inner), n) : 0;

  const stage = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const spin = useRef({ rot: -active * gap, vel: 0, target: null as number | null, raf: 0, last: 0, om: 9, idle: true, seen: true, shown: active });
  const grab = useRef<{ id: number; x: number; t: number; start: number; moved: boolean } | null>(null);
  const live = useRef({ onValueChange, onSelect, value, active });
  live.current = { onValueChange, onSelect, value, active };

  const report = useCallback((i: number) => {
    if (i === live.current.active) return;
    live.current.active = i;
    if (live.current.value === undefined) setInner(i);
    live.current.onValueChange?.(i);
  }, []);

  const paint = useCallback(() => {
    const s = spin.current;
    if (!stage.current) return;
    stage.current.style.transform = `translateZ(${-R}px) rotateX(${-LOOK}deg) rotateY(${s.rot.toFixed(3)}deg)`;
    for (let i = 0; i < n; i++) {
      const el = cards.current[i];
      if (!el) continue;
      const c = Math.cos(((i * gap + s.rot) * Math.PI) / 180);
      const away = (1 - c) / 2; // 0 at the front, 1 at the back
      // Half-pixel steps of blur: smooth to the eye, few repaints.
      const soft = Math.round(Math.max(0, away - 0.06) * 6) / 2;
      const lens = soft ? `blur(${soft}px)` : "none";
      if (el.dataset.lens !== lens) {
        el.dataset.lens = lens;
        el.style.setProperty("--lens", lens);
      }
      el.style.setProperty("--away", (away ** 0.8 * 0.62).toFixed(3));
      el.style.pointerEvents = c < 0.15 ? "none" : "auto";
    }
  }, [R, gap, n]);

  const run = useCallback(() => {
    const s = spin.current;
    if (s.raf || !s.seen) return;
    s.last = 0;
    const frame = (now: number) => {
      s.raf = 0;
      const dt = Math.min(0.034, s.last ? (now - s.last) / 1000 : 1 / 60);
      s.last = now;
      let busy = true;
      if (grab.current?.moved) busy = false;
      else if (s.target !== null) {
        const d = s.rot - s.target;
        const e = Math.exp(-s.om * dt);
        const k = (s.vel + s.om * d) * dt;
        s.rot = s.target + (d + k) * e;
        s.vel = (s.vel - s.om * k) * e;
        if (Math.abs(s.rot - s.target) < 0.02 && Math.abs(s.vel) < 0.2) {
          s.rot = s.target;
          s.vel = 0;
          s.target = null;
        }
      } else if (Math.abs(s.vel) > 1) {
        s.rot += s.vel * dt;
        s.vel *= Math.min(0.995, Math.max(0.5, friction)) ** (dt * 60);
        report(mod(Math.round(-s.rot / gap), n));
      } else if (autoRotate && s.idle && !reduced) {
        s.rot += autoRotate * dt;
        report(mod(Math.round(-s.rot / gap), n));
      } else busy = false;
      paint();
      if (busy && s.seen) s.raf = requestAnimationFrame(frame);
    };
    s.raf = requestAnimationFrame(frame);
  }, [autoRotate, friction, gap, n, paint, reduced, report]);

  /** Turn to an item by the short way round. */
  const turnTo = useCallback(
    (i: number, om = 9) => {
      const s = spin.current;
      const raw = -i * gap;
      s.target = raw + Math.round((s.rot - raw) / 360) * 360;
      s.om = om;
      if (reduced) {
        s.rot = s.target;
        s.target = null;
        s.vel = 0;
        paint();
      } else run();
    },
    [gap, paint, reduced, run],
  );
  const go = useCallback(
    (i: number) => {
      if (!n) return;
      const k = mod(i, n);
      report(k);
      if (live.current.value === undefined || live.current.value === k) turnTo(k);
    },
    [n, report, turnTo],
  );

  // Follow the selected item, wherever the change came from.
  useEffect(() => {
    const s = spin.current;
    if (s.shown === active && s.target === null) return;
    s.shown = active;
    if (grab.current?.moved || (s.target !== null && mod(Math.round(-s.target / gap), n) === active)) return;
    if (mod(Math.round(-s.rot / gap), n) === active && (Math.abs(s.vel) > 1 || autoRotate)) return;
    turnTo(active);
  }, [active, autoRotate, gap, n, turnTo]);

  useEffect(() => {
    const s = spin.current;
    paint();
    if (autoRotate) run();
    const io = new IntersectionObserver(([e]) => {
      s.seen = e.isIntersecting;
      if (s.seen) run();
    });
    if (view.current) io.observe(view.current);
    return () => {
      io.disconnect();
      cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
  }, [autoRotate, paint, run]);

  // Sideways wheel turns it; vertical wheel belongs to the page.
  useEffect(() => {
    const el = view.current;
    if (!el || !n) return;
    let rest_ = 0;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const s = spin.current;
      s.target = null;
      s.vel = 0;
      s.rot -= e.deltaX * (180 / Math.PI / R);
      paint();
      window.clearTimeout(rest_);
      rest_ = window.setTimeout(() => {
        const i = mod(Math.round(-s.rot / gap), n);
        report(i);
        if (snap) turnTo(i);
      }, 90);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      window.clearTimeout(rest_);
      el.removeEventListener("wheel", wheel);
    };
  }, [R, gap, n, paint, report, snap, turnTo]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button || !n || grab.current) return;
    grab.current = { id: e.pointerId, x: e.clientX, t: e.timeStamp, start: e.clientX, moved: false };
    spin.current.idle = false;
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    const s = spin.current;
    if (!g.moved) {
      if (Math.abs(e.clientX - g.start) < SLOP) return;
      g.moved = true;
      g.x = e.clientX;
      g.t = e.timeStamp;
      s.target = null;
      s.vel = 0;
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    // One pixel of hand is one pixel of rim, so the front item stays under it.
    const d = (e.clientX - g.x) * (180 / Math.PI / R);
    const dt = Math.max(4, e.timeStamp - g.t) / 1000;
    s.rot += d;
    s.vel += (d / dt - s.vel) * Math.min(1, dt * 28);
    g.x = e.clientX;
    g.t = e.timeStamp;
    paint();
    report(mod(Math.round(-s.rot / gap), n));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    grab.current = null;
    const s = spin.current;
    s.idle = true;
    if (!g.moved) {
      if (e.type === "pointerup") {
        const hit = (e.target as Element).closest<HTMLElement>("[data-index]");
        if (hit) {
          const i = Number(hit.dataset.index);
          if (i === active) onSelect?.(i, items[i]);
          else go(i);
        }
      }
      return;
    }
    if (e.timeStamp - g.t > 90 || reduced) s.vel = 0;
    s.vel = Math.max(-900, Math.min(900, s.vel));
    if (snap) {
      // Work out where friction would stop it, and steer there from the start,
      // so it glides into place instead of stopping and then correcting.
      const keep = Math.min(0.99, Math.max(0.5, friction));
      const land = s.rot + s.vel / 60 / (1 - keep);
      const i = mod(Math.round(-land / gap), n);
      const target = Math.round(land / gap) * gap;
      const far = Math.abs(target - s.rot);
      report(i);
      s.target = target;
      s.om = Math.max(3.2, Math.min(9, far > 1 ? Math.abs(s.vel) / far + 1.5 : 9));
      if (reduced) turnTo(i);
      else run();
    } else run();
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!n || e.metaKey || e.ctrlKey || e.altKey) return;
    const to: Record<string, number> = { ArrowRight: active + 1, ArrowDown: active + 1, ArrowLeft: active - 1, ArrowUp: active - 1, Home: 0, End: n - 1 };
    if (e.key in to) {
      e.preventDefault();
      go(to[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect?.(active, items[active]);
    }
  };

  const face = "absolute inset-0 [backface-visibility:hidden]";
  const veil = <span aria-hidden className="absolute inset-0 bg-[var(--ro-bg,#ffffff)]" style={{ opacity: "var(--away, 0)" }} />;
  const button =
    "grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--ro-fg,#16181a)] outline-none transition-[background-color,transform] duration-150 hover:bg-[color-mix(in_srgb,var(--ro-fg,#16181a)_8%,transparent)] active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ro-fg,#16181a)]";
  const current = items[active];

  if (!n)
    return (
      <div {...rest} className={cn("grid place-items-center py-16 text-[15px] text-[var(--ro-muted,#62676d)]", className)}>
        Nothing to show yet.
      </div>
    );

  return (
    <div {...rest} className={cn("relative flex w-full flex-col", className)}>
      <div
        ref={view}
        role="listbox"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-orientation="horizontal"
        aria-activedescendant={`${id}-${active}`}
        onKeyDown={onKeyDown}
        onFocus={() => (spin.current.idle = false)}
        onBlur={() => {
          spin.current.idle = true;
          run();
        }}
        onPointerEnter={() => (spin.current.idle = false)}
        onPointerLeave={() => {
          if (!grab.current) spin.current.idle = true;
          run();
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="group relative w-full flex-1 cursor-grab touch-pan-y select-none overflow-hidden outline-none active:cursor-grabbing"
        style={{ minHeight: H + 88, perspective: Math.max(700, R * 3.4), perspectiveOrigin: "50% 42%" }}
      >
        <div ref={stage} className="absolute left-1/2 h-0 w-0" style={{ bottom: Math.round(itemWidth * 0.14) + 40, transformStyle: "preserve-3d", transform: `translateZ(${-R}px) rotateX(${-LOOK}deg) rotateY(${-active * gap}deg)` }}>
          {/* The turntable: a disc with a little thickness under it. */}
          {[14, 11, 8, 5].map((y) => (
            <span
              key={y}
              aria-hidden
              className="absolute rounded-full bg-[color-mix(in_srgb,var(--ro-sunken,#f1f2f3)_78%,#000)]"
              style={{ width: plate * 2, height: plate * 2, left: -plate, top: -plate, transform: `translateY(${y}px) rotateX(90deg)` }}
            />
          ))}
          <span
            aria-hidden
            className="absolute rounded-full bg-[var(--ro-sunken,#f1f2f3)]"
            style={{
              width: plate * 2,
              height: plate * 2,
              left: -plate,
              top: -plate,
              transform: "translateY(2px) rotateX(90deg)",
              boxShadow: "inset 0 0 0 1.5px var(--ro-surface, #ffffff), inset 0 0 0 2.5px var(--ro-line, #d9dcdf)",
              backgroundImage: "repeating-radial-gradient(circle, transparent 0 11px, color-mix(in srgb, var(--ro-fg, #16181a) 4%, transparent) 11px 12px)",
            }}
          />
          {items.map((item, i) => (
            <div key={i} style={{ position: "absolute", transformStyle: "preserve-3d", transform: `rotateY(${i * gap}deg) translateZ(${R}px)` }}>
              <span
                aria-hidden
                className="absolute"
                style={{
                  width: itemWidth * 1.1,
                  height: 46,
                  left: -itemWidth * 0.55,
                  top: -23,
                  transform: "translateY(1px) rotateX(90deg)",
                  background: "radial-gradient(50% 50% at 50% 50%, rgba(0,0,0,.42), rgba(0,0,0,.16) 45%, transparent)",
                }}
              />
              <div
                ref={(el) => {
                  cards.current[i] = el;
                }}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                aria-label={item.detail ? `${item.label}, ${item.detail}` : item.label}
                aria-posinset={i + 1}
                aria-setsize={n}
                data-index={i}
                className="absolute"
                style={{ width: itemWidth, height: H, left: -itemWidth / 2, top: -H, transformStyle: "preserve-3d" }}
              >
                <div
                  className={face}
                  style={{ filter: "var(--lens, none)" }}
                >
                  {renderItem ? (
                    renderItem(item, i)
                  ) : (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.src} alt={item.alt} draggable={false} className="block h-full w-full object-cover shadow-[inset_0_0_0_1px_rgba(0,0,0,.1),0_1px_2px_rgba(0,0,0,.25)]" />
                      {veil}
                    </>
                  )}
                </div>
                {i === active && (
                  <span aria-hidden className="absolute -inset-x-1.5 -top-1.5 bottom-0 hidden border-2 border-[var(--ro-fg,#16181a)] group-focus-visible:block" style={{ transform: "translateZ(3px)" }} />
                )}
                {!renderItem && (
                  <div aria-hidden className={cn(face, "bg-[#b79f7c]")} style={{ transform: "rotateY(180deg)", filter: "var(--lens, none)" }}>
                    <span className="absolute inset-x-[7%] top-[5%] h-[7%] bg-[#d8c9a8]" />
                    <span className="absolute inset-x-[38%] bottom-0 h-[62%] bg-[#a58d69] shadow-[0_0_0_1px_rgba(0,0,0,.12)]" />
                    {veil}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center gap-3 pt-3">
        <button type="button" className={button} onClick={() => go(active - 1)} aria-label="Previous">
          <svg aria-hidden width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="rtl:-scale-x-100">
            <path d="M12 4.5 6.5 10l5.5 5.5" />
          </svg>
        </button>
        <p aria-live={autoRotate ? "off" : "polite"} className="w-[min(230px,60%)] text-center leading-snug">
          <span className="block truncate text-[16px] font-medium text-[var(--ro-fg,#16181a)]">{current.label}</span>
          {current.detail && <span className="block truncate text-[14px] text-[var(--ro-muted,#62676d)]">{current.detail}</span>}
        </p>
        <button type="button" className={button} onClick={() => go(active + 1)} aria-label="Next">
          <svg aria-hidden width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="rtl:-scale-x-100">
            <path d="M8 4.5 13.5 10 8 15.5" />
          </svg>
        </button>
      </div>
    </div>
  );
}

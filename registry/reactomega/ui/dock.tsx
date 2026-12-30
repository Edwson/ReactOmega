"use client";

import { Children, forwardRef, isValidElement, useCallback, useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface DockProps {
  /** `DockItem` and `DockSeparator`, or any elements of your own. */
  children: React.ReactNode;
  className?: string;
  /** Resting item size in px. Items shrink by themselves when the parent is too narrow. @default 48 */
  size?: number;
  /** Largest size under the pointer, in px. @default 80 */
  magnify?: number;
  /** How far from the pointer items still grow, in px. @default 120 */
  distance?: number;
  /** Name of the toolbar for screen readers. @default "Dock" */
  label?: string;
}

const CSS = `
.ro-dock-plate{background:var(--ro-surface,#fff);
box-shadow:0 0 0 1px var(--ro-line,#d9dcdf),inset 0 1px 0 rgba(255,255,255,.09),0 1px 2px rgba(12,14,16,.07),0 10px 22px -10px rgba(12,14,16,.24)}
.ro-dock-art{filter:drop-shadow(0 .5px .5px rgba(12,14,16,.34)) drop-shadow(0 2px 2.5px rgba(12,14,16,.20));transition:filter 120ms ease}
.ro-dock-btn:active .ro-dock-art,.ro-dock-btn[data-press] .ro-dock-art{filter:brightness(.78) drop-shadow(0 .5px .5px rgba(12,14,16,.34))}
.ro-dock-tip{opacity:0;transition:opacity 110ms ease;transform:translateX(var(--ro-dock-nudge,0px)) scale(calc(1/var(--ro-dock-s,1)));transform-origin:50% 100%}
[data-ro-slot][data-active] .ro-dock-tip{opacity:1}
.ro-dock-lamp{transform:translateX(-50%) scale(calc(1/var(--ro-dock-s,1)));transform-origin:50% 0}
.ro-dock-lamp>i{opacity:0;transform:scaleX(.3);transition:opacity 180ms ease,transform 240ms cubic-bezier(.22,.9,.28,1)}
.ro-dock-lamp[data-on]>i{opacity:1;transform:none}
`;

interface Slot {
  el: HTMLElement;
  grow: HTMLElement | null;
  left: number;
  width: number;
}

/**
 * Dock: a row of icons that swells under the pointer. The resting layout never changes; every size and
 * position is worked out from it and applied as a transform, so items glide apart and never jitter.
 * One Tab stop, arrow keys inside, labels on hover and focus. On touch, slide along and lift to open.
 */
export function Dock({ children, className, size = 48, magnify = 80, distance = 120, label = "Dock" }: DockProps) {
  const reduced = usePrefersReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const slots = useRef<Slot[]>([]);
  const s = useRef({ x: 0, xv: 0, xTo: 0, a: 0, av: 0, aTo: 0, active: -1 });
  const raf = useRef(0);
  const clipper = useRef<HTMLElement | null>(null);
  const touch = useRef<{ id: number; x: number; y: number; slid: boolean } | null>(null);
  const skipClick = useRef(false);
  const items = Children.toArray(children);

  const paint = useCallback(() => {
    const st = s.current;
    const list = slots.current;
    const box = root.current;
    if (!list.length || !box || !plate.current) return;
    const ratio = Math.max(1, magnify / size) - 1;
    const first = list[0].left;
    const end = list[list.length - 1].left + list[list.length - 1].width;
    const m = Math.min(end, Math.max(first, st.x));

    const lay = (amount: number) => {
      const scales = list.map((it) => {
        if (!it.grow || reduced) return 1;
        const t = Math.max(0, 1 - Math.abs(m - (it.left + it.width / 2)) / distance);
        return 1 + ratio * amount * (0.5 - 0.5 * Math.cos(Math.PI * t));
      });
      let x = first;
      let shift = 0;
      const lefts = list.map((it, i) => {
        if (i) x += it.left - (list[i - 1].left + list[i - 1].width);
        const l = x;
        const w = it.width * scales[i];
        // Whatever is under the pointer at rest stays under it when everything has moved.
        if (m >= it.left && m <= it.left + it.width) shift = m - (l + (m - it.left) * scales[i]);
        else if (i && m < it.left && m > list[i - 1].left + list[i - 1].width) shift = m - (l - (it.left - m));
        x += w;
        return l;
      });
      return { scales, lefts: lefts.map((l) => l + shift), from: first + shift, to: x + shift };
    };

    let g = lay(st.a);
    // Near the edge of the screen, or of a box that clips, grow less instead of running off it.
    const r = box.getBoundingClientRect();
    const view = document.documentElement.clientWidth;
    const hem = clipper.current?.getBoundingClientRect();
    const roomL = r.left + first - Math.max(0, hem?.left ?? 0) - 12;
    const roomR = Math.min(view, hem?.right ?? view) - (r.left + end) - 12;
    const wants = Math.max((first - g.from) / Math.max(1, roomL), (g.to - end) / Math.max(1, roomR));
    if (wants > 1) g = lay(st.a / wants);

    list.forEach((it, i) => {
      const k = g.scales[i];
      it.el.style.transform = `translate3d(${(g.lefts[i] - it.left).toFixed(2)}px,0,0)`;
      it.el.style.setProperty("--ro-dock-s", k.toFixed(4));
      if (it.grow) it.grow.style.transform = `scale(${k.toFixed(4)})`;
      it.el.toggleAttribute("data-active", i === st.active);
      if (i === st.active) {
        const tip = it.el.querySelector<HTMLElement>(".ro-dock-tip");
        if (tip) {
          const mid = r.left + g.lefts[i] + (it.width * k) / 2;
          const half = tip.offsetWidth / 2 + 8;
          const nudge = Math.max(0, half - mid) - Math.max(0, mid + half - document.documentElement.clientWidth);
          tip.style.setProperty("--ro-dock-nudge", `${(nudge / k).toFixed(1)}px`);
        }
      }
    });
    plate.current.style.left = `${(g.from - first).toFixed(2)}px`;
    plate.current.style.right = `${(end - g.to).toFixed(2)}px`;
  }, [distance, magnify, reduced, size]);

  const run = useCallback(() => {
    if (raf.current) return;
    let last = performance.now();
    const ease = (x: number, v: number, to: number, w: number, dt: number) => {
      const c = v + w * (x - to);
      const e = Math.exp(-w * dt);
      return [to + (x - to + c * dt) * e, (v - w * c * dt) * e] as const;
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const st = s.current;
      [st.x, st.xv] = ease(st.x, st.xv, st.xTo, 46, dt);
      [st.a, st.av] = ease(st.a, st.av, st.aTo, 22, dt);
      const rest = Math.abs(st.x - st.xTo) < 0.1 && Math.abs(st.a - st.aTo) < 0.002 && Math.abs(st.av) < 0.02;
      if (rest) (st.x = st.xTo), (st.a = st.aTo), (st.xv = st.av = 0);
      paint();
      raf.current = rest ? 0 : requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [paint]);

  /** Swell around a point given in resting coordinates. */
  const aim = useCallback(
    (x: number, active: number) => {
      const st = s.current;
      if (st.a < 0.02 && st.aTo === 0) (st.x = x), (st.xv = 0);
      st.xTo = x;
      st.aTo = 1;
      st.active = active;
      run();
    },
    [run],
  );
  const rest = useCallback(() => {
    s.current.aTo = 0;
    s.current.active = -1;
    run();
  }, [run]);

  useEffect(() => {
    const box = root.current;
    if (!box) return;
    let up = box.parentElement;
    while (up && up !== document.body && getComputedStyle(up).overflowX === "visible") up = up.parentElement;
    clipper.current = up === document.body ? null : up;
    const measure = () => {
      slots.current = Array.from(box.querySelectorAll<HTMLElement>(":scope > [data-ro-slot]")).map((el) => ({
        el,
        grow: el.querySelector<HTMLElement>(":scope > [data-ro-grow]"),
        left: el.offsetLeft,
        width: el.offsetWidth,
      }));
      // One Tab stop for the whole row.
      const stops = slots.current.map((it) => focusable(it.el));
      const keep = stops.find((el) => el && el === document.activeElement) ?? stops.find((el) => el?.dataset.roStop === "") ?? stops.find(Boolean);
      stops.forEach((el) => el && setStop(el, el === keep));
      paint();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [paint, items.length]);

  /** Which slot is drawn under this x right now, and what x that is in the resting layout. */
  const locate = (clientX: number) => {
    const list = slots.current;
    let at = -1;
    list.forEach((it, i) => {
      const r = (it.grow ?? it.el).getBoundingClientRect();
      if (it.grow && clientX >= r.left - 5 && clientX <= r.right + 5 && at < 0) at = i;
    });
    return { x: clientX - (root.current?.getBoundingClientRect().left ?? 0), at };
  };

  return (
    <div
      ref={root}
      role="toolbar"
      aria-label={label}
      aria-orientation="horizontal"
      className={cn("relative mx-auto flex w-fit max-w-full select-none items-end gap-2.5 px-2.5 pb-3 pt-2.5", className)}
      style={{ touchAction: "pan-y", WebkitTouchCallout: "none" }}
      onPointerMove={(e) => {
        if (e.pointerType === "touch") {
          const t = touch.current;
          if (!t || t.id !== e.pointerId) return;
          if (!t.slid && Math.abs(e.clientX - t.x) > 10) t.slid = true;
        }
        const p = locate(e.clientX);
        aim(p.x, p.at);
      }}
      onPointerLeave={(e) => e.pointerType !== "touch" && rest()}
      onPointerDown={(e) => {
        skipClick.current = false;
        if (e.pointerType !== "touch") return;
        touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, slid: false };
        const p = locate(e.clientX);
        aim(p.x, p.at);
      }}
      onPointerUp={(e) => {
        const t = touch.current;
        touch.current = null;
        if (!t) return;
        const at = s.current.active;
        const r = e.currentTarget.getBoundingClientRect();
        const inside = e.clientY > r.top - magnify && e.clientY < r.bottom + 24;
        if (t.slid) {
          if (inside && at >= 0) focusable(slots.current[at].el)?.click();
          skipClick.current = true;
          setTimeout(() => (skipClick.current = false), 80);
        }
        rest();
      }}
      onPointerCancel={() => {
        touch.current = null;
        rest();
      }}
      onClickCapture={(e) => {
        if (!skipClick.current) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onFocus={(e) => {
        const at = slots.current.findIndex((it) => it.el.contains(e.target));
        if (at < 0) return;
        slots.current.forEach((it, i) => {
          const el = focusable(it.el);
          if (el) setStop(el, i === at);
        });
        const it = slots.current[at];
        if ((e.target as HTMLElement).matches(":focus-visible")) aim(it.left + it.width / 2, at);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !e.currentTarget.matches(":hover")) rest();
      }}
      onKeyDown={(e) => {
        const stops = slots.current.map((it) => focusable(it.el)).filter((x): x is HTMLElement => !!x);
        const at = stops.indexOf(document.activeElement as HTMLElement);
        if (at < 0) return;
        const step = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
        const to =
          e.key === "ArrowRight" ? at + step : e.key === "ArrowLeft" ? at - step : e.key === "Home" ? 0 : e.key === "End" ? stops.length - 1 : null;
        if (to === null) return;
        e.preventDefault();
        stops[(to + stops.length) % stops.length].focus();
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div ref={plate} aria-hidden className="ro-dock-plate absolute inset-0 rounded-[calc(var(--ro-radius,10px)+8px)]" />
      {items.map((child, i) =>
        isValidElement(child) && child.type === DockSeparator ? (
          <div key={child.key ?? i} data-ro-slot="" className="relative self-stretch">
            {child}
          </div>
        ) : (
          <div key={isValidElement(child) ? (child.key ?? i) : i} data-ro-slot="" className="relative min-w-0" style={{ flex: `0 1 ${size}px`, width: size, aspectRatio: "1" }}>
            <div data-ro-grow="" className="grid h-full w-full place-items-center" style={{ transformOrigin: "0 100%" }}>
              {child}
            </div>
          </div>
        ),
      )}
    </div>
  );
}

function focusable(slot: HTMLElement): HTMLElement | null {
  return slot.querySelector<HTMLElement>("button:not([disabled]),a[href],[data-ro-stop]");
}
function setStop(el: HTMLElement, on: boolean) {
  el.tabIndex = on ? 0 : -1;
  if (on) el.dataset.roStop = "";
  else delete el.dataset.roStop;
}

export interface DockItemProps {
  /** Name, shown above the icon and read aloud. */
  label: string;
  /** Artwork. Fills the tile; an SVG with a square viewBox is best. */
  icon: React.ReactNode;
  /** Lights the lamp under the icon. @default false */
  running?: boolean;
  /** Said after the label when `running` is on. @default "open" */
  runningLabel?: string;
  onClick?: React.MouseEventHandler<HTMLElement>;
  /** Renders a link instead of a button. */
  href?: string;
  className?: string;
}

/** One icon in a `Dock`. It hops once when it is opened, so you can see the press was taken. */
export const DockItem = forwardRef<HTMLElement, DockItemProps>(function DockItem(
  { label, icon, running = false, runningLabel = "open", onClick, href, className },
  ref,
) {
  const reduced = usePrefersReducedMotion();
  const art = useRef<HTMLSpanElement>(null);
  const Tag = (href ? "a" : "button") as "button";
  return (
    <Tag
      ref={ref as React.Ref<HTMLButtonElement>}
      {...(href ? ({ href } as object) : { type: "button" as const })}
      aria-label={running ? `${label}, ${runningLabel}` : label}
      draggable={false}
      className={cn(
        "ro-dock-btn relative block h-full w-full cursor-pointer rounded-[24%] border-0 bg-transparent p-0 outline-none",
        // Reach across the gap and down to the plate's edge.
        "before:absolute before:-inset-x-[5px] before:-bottom-3 before:-top-2.5 before:content-['']",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]",
        className,
      )}
      onClick={(e) => {
        if (!running && !reduced)
          art.current?.animate(
            [
              { transform: "none", easing: "cubic-bezier(.2,.7,.4,1)" },
              { transform: "translateY(-14%)", offset: 0.42, easing: "cubic-bezier(.6,0,.8,.3)" },
              { transform: "none" },
            ],
            { duration: 320 },
          );
        onClick?.(e);
      }}
    >
      <span ref={art} aria-hidden className="ro-dock-art block h-full w-full [&>svg]:block [&>svg]:h-full [&>svg]:w-full">
        {icon}
      </span>
      <span aria-hidden className="pointer-events-none absolute bottom-full left-1/2 z-10 flex w-0 justify-center">
        <span className="ro-dock-tip block shrink-0 pb-2.5">
          <span className="block whitespace-nowrap rounded-md bg-[var(--ro-accent,#16181a)] px-2 py-1 text-[13px] font-medium leading-[18px] text-[color:var(--ro-accent-fg,#ffffff)] shadow-[0_2px_6px_rgba(12,14,16,0.18)]">
            {label}
          </span>
        </span>
      </span>
      <span aria-hidden data-on={running ? "" : undefined} className="ro-dock-lamp pointer-events-none absolute left-1/2 top-full pt-[5px]">
        <i className="block h-[3px] w-2.5 rounded-full bg-[var(--ro-fg,#16181a)]" />
      </span>
    </Tag>
  );
});

/** A thin rule between groups of items. */
export function DockSeparator() {
  return <span role="separator" aria-orientation="vertical" className="mx-0.5 block h-full w-px bg-[var(--ro-line,#d9dcdf)]" />;
}

/** Rounded-square blank for icon artwork, lit from above. Draw on top of it in a 64 by 64 box. */
export function DockTile({ from, to, children }: { from: string; to: string; children?: React.ReactNode }) {
  const id = useId().replace(/:/g, "");
  const shape = "M32 1C9.5 1 1 9.5 1 32s8.5 31 31 31 31-8.5 31-31S54.5 1 32 1Z";
  return (
    <svg viewBox="0 0 64 64" fill="none">
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
        <linearGradient id={`${id}e`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fff" stopOpacity=".6" />
          <stop offset=".25" stopColor="#fff" stopOpacity=".08" />
          <stop offset=".8" stopColor="#000" stopOpacity=".04" />
          <stop offset="1" stopColor="#000" stopOpacity=".28" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <path d={shape} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        <rect width="64" height="64" fill={`url(#${id}f)`} />
        {children}
        <path d={shape} stroke={`url(#${id}e)`} strokeWidth="2" />
      </g>
    </svg>
  );
}

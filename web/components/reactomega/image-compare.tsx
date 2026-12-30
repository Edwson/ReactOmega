"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface ImageCompareProps {
  /** Shown on the left, or on top when vertical. An image, video, SVG or any element that can fill the frame. */
  before: React.ReactNode;
  /** Shown on the right, or underneath when vertical. It also sets the height, so give it its natural size. */
  after: React.ReactNode;
  /** @default "Before" */
  beforeLabel?: string;
  /** @default "After" */
  afterLabel?: string;
  /** How much of `before` shows, 0 to 100, if you control it. */
  value?: number;
  /** Starting point. A double click on the divider returns to it. @default 50 */
  defaultValue?: number;
  onValueChange?: (value: number) => void;
  /** Direction the divider moves in. @default "horizontal" */
  orientation?: "horizontal" | "vertical";
  /** Name of the slider for screen readers. @default "Compare" */
  label?: string;
  disabled?: boolean;
  /** Posts the position with a form. */
  name?: string;
  className?: string;
}

const CSS = `
.ro-cmp-grip{background:linear-gradient(#fdfdfd,#e9ebec);color:#16181a;box-shadow:0 0 0 1px rgba(12,14,16,.38),inset 0 1px 0 #fff,0 1px 1px rgba(12,14,16,.22),0 4px 8px -2px rgba(12,14,16,.34);
transition:transform 160ms cubic-bezier(.3,.7,.3,1),box-shadow 160ms ease}
.ro-cmp[data-drag] .ro-cmp-grip{transform:scale(.96);background:linear-gradient(#e6e8ea,#f1f2f3);box-shadow:0 0 0 1px rgba(12,14,16,.5),inset 0 1px 2px rgba(12,14,16,.16),0 1px 2px rgba(12,14,16,.3)}
.ro-cmp-tag{transition:opacity 160ms ease}
`;

/**
 * ImageCompare: two versions of the same picture and a divider to pull across them.
 * Drag anywhere, or focus the divider and use the arrow keys. A label fades out as the
 * divider reaches it, so it never names the wrong picture.
 */
export const ImageCompare = forwardRef<HTMLDivElement, ImageCompareProps>(function ImageCompare(
  {
    before,
    after,
    beforeLabel = "Before",
    afterLabel = "After",
    value,
    defaultValue = 50,
    onValueChange,
    orientation = "horizontal",
    label = "Compare",
    disabled = false,
    name,
    className,
  },
  ref,
) {
  const still = usePrefersReducedMotion();
  const [inner, setInner] = useState(defaultValue);
  const target = Math.min(100, Math.max(0, value ?? inner));
  const vertical = orientation === "vertical";

  const root = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => root.current!, []);
  const top = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLDivElement>(null);
  const tagA = useRef<HTMLSpanElement>(null);
  const tagB = useRef<HTMLSpanElement>(null);
  const pos = useRef({ x: target, v: 0, to: target });
  const raf = useRef(0);
  const drag = useRef<{ id: number; grab: number; x: number; y: number; on: boolean } | null>(null);

  const clip = (x: number) => (vertical ? `inset(0 0 ${100 - x}% 0)` : `inset(0 ${100 - x}% 0 0)`);
  const move = (x: number) => (vertical ? `translate3d(0,${x}%,0)` : `translate3d(${x}%,0,0)`);

  const paint = useCallback(() => {
    const box = root.current;
    const { x } = pos.current;
    if (!box || !top.current || !line.current) return;
    top.current.style.clipPath = vertical ? `inset(0 0 ${100 - x}% 0)` : `inset(0 ${100 - x}% 0 0)`;
    line.current.style.transform = vertical ? `translate3d(0,${x}%,0)` : `translate3d(${x}%,0,0)`;
    const size = vertical ? box.clientHeight : box.clientWidth;
    const at = (x / 100) * size;
    const a = tagA.current;
    const b = tagB.current;
    if (a) a.style.opacity = at > (vertical ? a.offsetTop + a.offsetHeight : a.offsetLeft + a.offsetWidth) + 6 ? "1" : "0";
    if (b) b.style.opacity = at < (vertical ? b.offsetTop : b.offsetLeft) - 6 ? "1" : "0";
  }, [vertical]);

  const glide = useCallback(
    (to: number, now: boolean) => {
      const p = pos.current;
      p.to = to;
      if (now || still) {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
        p.x = to;
        p.v = 0;
        return paint();
      }
      if (raf.current) return;
      let last = performance.now();
      const tick = (t: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
        last = t;
        const w = 24;
        const c = p.v + w * (p.x - p.to);
        const e = Math.exp(-w * dt);
        p.x = p.to + (p.x - p.to + c * dt) * e;
        p.v = (p.v - w * c * dt) * e;
        const rest = Math.abs(p.x - p.to) < 0.04 && Math.abs(p.v) < 1;
        if (rest) (p.x = p.to), (p.v = 0);
        paint();
        raf.current = rest ? 0 : requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    },
    [paint, still],
  );

  const set = (next: number, now: boolean) => {
    const v = Math.min(100, Math.max(0, next));
    if (value === undefined) {
      setInner(v);
      glide(v, now);
    }
    if (v !== target) onValueChange?.(v);
  };

  /* Follow outside changes, and stay put while a finger is on it. */
  useEffect(() => {
    if (pos.current.to !== target) glide(target, !!drag.current);
  }, [target, glide]);
  useEffect(() => {
    paint();
    const ro = new ResizeObserver(paint);
    if (root.current) ro.observe(root.current);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [paint]);

  const read = (e: React.PointerEvent) => {
    const r = root.current!.getBoundingClientRect();
    return vertical ? ((e.clientY - r.top) / r.height) * 100 : ((e.clientX - r.left) / r.width) * 100;
  };
  const stop = () => {
    drag.current = null;
    root.current?.removeAttribute("data-drag");
  };

  const shown = Math.round(target);
  const tag =
    "ro-cmp-tag pointer-events-none absolute z-[1] max-w-[45%] truncate rounded-md bg-[var(--ro-surface,#ffffff)] px-2 py-1 text-[13px] font-medium leading-[18px] text-[color:var(--ro-fg,#16181a)] shadow-[0_0_0_1px_rgba(12,14,16,0.14),0_1px_2px_rgba(12,14,16,0.14)]";

  return (
    <div
      ref={root}
      className={cn(
        "ro-cmp relative isolate w-full select-none overflow-hidden rounded-[var(--ro-radius,10px)] bg-[var(--ro-sunken,#f1f2f3)]",
        disabled ? "cursor-default" : vertical ? "cursor-ns-resize" : "cursor-ew-resize",
        className,
      )}
      dir="ltr"
      style={{ touchAction: disabled ? undefined : vertical ? "pan-x" : "pan-y" }}
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0 || !e.isPrimary) return;
        const at = read(e);
        const held = handle.current?.contains(e.target as Node);
        const mouse = e.pointerType === "mouse";
        // Holding the divider keeps the exact spot you took it by. A mouse press on the picture brings the divider to it;
        // a finger moves the divider from where it is, so scrolling past never knocks it.
        drag.current = { id: e.pointerId, grab: held || !mouse ? at - pos.current.x : 0, x: e.clientX, y: e.clientY, on: mouse };
        e.currentTarget.setPointerCapture(e.pointerId);
        if (mouse) e.currentTarget.setAttribute("data-drag", "");
        handle.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
        if (!held && mouse) set(at, false);
      }}
      onMouseDown={(e) => e.preventDefault() /* or focus would jump from the divider to the page */}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        const along = vertical ? e.clientY - d.y : e.clientX - d.x;
        const across = vertical ? e.clientX - d.x : e.clientY - d.y;
        if (!d.on) {
          if (Math.abs(along) < 5 || Math.abs(along) < Math.abs(across)) return;
          d.on = true;
          d.grab = read(e) - pos.current.x;
          e.currentTarget.setAttribute("data-drag", "");
        }
        if (along || across) set(read(e) - d.grab, true);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        if (!d.on && !handle.current?.contains(e.target as Node) && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) set(read(e), false); // a tap
        stop();
      }}
      onPointerCancel={stop}
      onDoubleClick={(e) => {
        // Measured, because a captured pointer reports the frame as its target.
        const r = handle.current!.getBoundingClientRect();
        if (!disabled && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) set(defaultValue, false);
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className={vertical ? "h-full w-full" : "h-full w-full"}>{after}</div>
      <div ref={top} className="absolute inset-0 [&>*]:h-full [&>*]:w-full" style={{ clipPath: clip(target) }}>
        {before}
      </div>
      <span ref={tagA} className={cn(tag, "left-3 top-3")}>
        {beforeLabel}
      </span>
      <span ref={tagB} className={cn(tag, vertical ? "bottom-3 left-3" : "right-3 top-3")}>
        {afterLabel}
      </span>
      {/* As wide as the frame, so a percentage translate is a percentage of the picture. */}
      <div ref={line} className="pointer-events-none absolute inset-0 z-[2]" style={{ transform: move(target) }}>
        <div
          ref={handle}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-orientation={orientation}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shown}
          aria-valuetext={`${shown}% ${beforeLabel}, ${100 - shown}% ${afterLabel}`}
          aria-disabled={disabled || undefined}
          className={cn("group pointer-events-auto absolute outline-none", vertical ? "inset-x-0 top-0 h-11 -translate-y-1/2" : "inset-y-0 left-0 w-11 -translate-x-1/2")}
          onKeyDown={(e) => {
            if (disabled) return;
            const step = e.shiftKey ? 10 : 1;
            const less = vertical ? "ArrowUp" : "ArrowLeft";
            const more = vertical ? "ArrowDown" : "ArrowRight";
            const other = vertical ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: 1, ArrowDown: -1 };
            const to =
              e.key === more
                ? target + step
                : e.key === less
                  ? target - step
                  : e.key in other
                    ? target + step * other[e.key as keyof typeof other]!
                    : e.key === "PageUp"
                      ? target + 10
                      : e.key === "PageDown"
                        ? target - 10
                        : e.key === "Home"
                          ? 0
                          : e.key === "End"
                            ? 100
                            : null;
            if (to === null) return;
            e.preventDefault();
            set(Math.round(to), false);
          }}
        >
          <span
            aria-hidden
            className={cn("absolute bg-white shadow-[0_0_0_1px_rgba(12,14,16,0.32)]", vertical ? "inset-x-0 top-1/2 h-0.5 -translate-y-1/2" : "inset-y-0 left-1/2 w-0.5 -translate-x-1/2")}
          />
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <span
              aria-hidden
              className={cn(
                "ro-cmp-grip grid place-items-center rounded-[7px] group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-offset-[3px] group-focus-visible:outline-white group-focus-visible:ring-[5px] group-focus-visible:ring-[#16181a]",
                vertical ? "h-6 w-11" : "h-11 w-6",
              )}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity=".62" className={vertical ? "" : "rotate-90"}>
                <path d="M1 2.5h10M1 6h10M1 9.5h10" />
              </svg>
            </span>
          </span>
        </div>
      </div>
      {name ? <input type="hidden" name={name} value={shown} /> : null}
    </div>
  );
});

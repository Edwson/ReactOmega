"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface SegmentedOption<T extends string = string> {
  /** Value reported to `onValueChange` and posted with the form. */
  value: T;
  /** Visible text. Also the accessible name when `hideLabel` is set. */
  label: string;
  /** Optional 16px inline SVG shown before the label. */
  icon?: ReactNode;
  /** Optional number shown after the label. */
  count?: number;
  /** Skip this option for pointer, drag and keyboard. */
  disabled?: boolean;
  /** Show only the icon. The label is still read out. */
  hideLabel?: boolean;
}

export interface SegmentedProps<T extends string = string> {
  /** The choices, in reading order. */
  options: readonly SegmentedOption<T>[];
  /** Selected value (controlled). */
  value?: T;
  /** Initially selected value (uncontrolled). */
  defaultValue?: T;
  /** Called when the person settles on another option. A drag reports once, on release. */
  onValueChange?: (value: T) => void;
  /** Accessible name of the group. */
  "aria-label"?: string;
  /** Id of an element that names the group. */
  "aria-labelledby"?: string;
  /** Adds a hidden input so the value is posted with a form. */
  name?: string;
  /**
   * Stretch to the container and share the spare room between options.
   * @default false
   */
  stretch?: boolean;
  /**
   * Disable the whole control.
   * @default false
   */
  disabled?: boolean;
  /** Extra class names for the track. */
  className?: string;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** One exact step of a critically damped spring, stable at any frame rate. */
function step(x: number, v: number, target: number, omega: number, dt: number): [number, number] {
  const d = x - target;
  const c = v + omega * d;
  const e = Math.exp(-omega * dt);
  return [target + (d + c * dt) * e, (v - omega * c * dt) * e];
}

interface Box {
  l: number;
  r: number;
}

function SegmentedInner<T extends string = string>(
  {
    options,
    value,
    defaultValue,
    onValueChange,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledby,
    name,
    stretch = false,
    disabled = false,
    className,
  }: SegmentedProps<T>,
  ref: Ref<HTMLDivElement>,
) {
  const reduced = usePrefersReducedMotion();
  const [inner, setInner] = useState<T | undefined>(defaultValue);
  const selected = value !== undefined ? value : inner;
  const [ready, setReady] = useState(false);
  const [held, setHeld] = useState(false);
  const [settle, setSettle] = useState(0);
  const [edges, setEdges] = useState({ start: false, end: false });

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const inkRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  useImperativeHandle(ref, () => rootRef.current as HTMLDivElement);

  // The thumb is two springs, one per edge. The leading edge is a little stiffer, so
  // the thumb reaches for the new label and then takes its width.
  const motion = useRef({ l: 0, r: 0, vl: 0, vr: 0, tl: 0, tr: 0, wl: 24, wr: 24, raf: 0, last: 0 });
  const press = useRef<{
    id: number;
    x: number;
    grab: number;
    onThumb: boolean;
    touch: boolean;
    dragging: boolean;
    clientX: number;
  } | null>(null);
  const swallowClick = useRef(false);

  const selectedIndex = options.findIndex((o) => o.value === selected);

  const boxOf = useCallback((i: number): Box | null => {
    const el = itemRefs.current[i];
    return el ? { l: el.offsetLeft, r: el.offsetLeft + el.offsetWidth } : null;
  }, []);

  const paint = useCallback(() => {
    const m = motion.current;
    const rail = railRef.current;
    if (!rail || !thumbRef.current || !inkRef.current) return;
    thumbRef.current.style.transform = `translate3d(${m.l}px,0,0)`;
    thumbRef.current.style.width = `${Math.max(0, m.r - m.l)}px`;
    // The dark lettering is a second layer cut to the thumb, so ink changes exactly at its edge.
    inkRef.current.style.clipPath = `inset(0 ${rail.offsetWidth - m.r}px 0 ${m.l}px round 7px)`;
  }, []);

  const run = useCallback(() => {
    const m = motion.current;
    if (m.raf) return;
    m.last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - m.last) / 1000));
      m.last = now;
      [m.l, m.vl] = step(m.l, m.vl, m.tl, m.wl, dt);
      [m.r, m.vr] = step(m.r, m.vr, m.tr, m.wr, dt);
      const still =
        Math.abs(m.l - m.tl) + Math.abs(m.r - m.tr) < 0.1 && Math.abs(m.vl) + Math.abs(m.vr) < 4;
      if (still) {
        m.l = m.tl;
        m.r = m.tr;
        m.vl = m.vr = 0;
        m.raf = 0;
        paint();
        return;
      }
      paint();
      m.raf = requestAnimationFrame(tick);
    };
    m.raf = requestAnimationFrame(tick);
  }, [paint]);

  const aim = useCallback(
    (box: Box, how: "jump" | "glide" | "follow") => {
      const m = motion.current;
      m.tl = box.l;
      m.tr = box.r;
      if (how === "jump") {
        cancelAnimationFrame(m.raf);
        m.raf = 0;
        m.l = box.l;
        m.r = box.r;
        m.vl = m.vr = 0;
        paint();
        return;
      }
      if (how === "follow") {
        m.wl = m.wr = 70;
      } else {
        const goingRight = box.l + box.r > m.l + m.r;
        m.wl = goingRight ? 21 : 30;
        m.wr = goingRight ? 30 : 21;
      }
      run();
    },
    [paint, run],
  );

  const readEdges = useCallback(() => {
    const s = scrollerRef.current;
    if (!s) return;
    const from = Math.abs(s.scrollLeft);
    const room = s.scrollWidth - s.clientWidth;
    const next = { start: from > 1, end: room - from > 1 };
    setEdges((p) => (p.start === next.start && p.end === next.end ? p : next));
  }, []);

  const reveal = useCallback(
    (i: number, smooth: boolean) => {
      const s = scrollerRef.current;
      const b = boxOf(i);
      if (!s || !b || s.scrollWidth <= s.clientWidth + 1) return;
      const rtl = getComputedStyle(s).direction === "rtl";
      const origin = rtl ? s.scrollWidth - s.clientWidth : 0;
      const viewL = s.scrollLeft + origin;
      const pad = 44;
      let to = viewL;
      if (b.l - pad < viewL) to = b.l - pad;
      else if (b.r + pad > viewL + s.clientWidth) to = b.r + pad - s.clientWidth;
      if (to !== viewL) s.scrollTo({ left: to - origin, behavior: smooth ? "smooth" : "auto" });
    },
    [boxOf],
  );

  // Follow the selection. `settle` re-aims the thumb when a drag ends where it began,
  // or when a controlled parent keeps the old value.
  const wasReady = useRef(false);
  useIsoLayoutEffect(() => {
    const b = boxOf(selectedIndex);
    if (!b) {
      wasReady.current = false;
      setReady(false);
      return;
    }
    aim(b, wasReady.current && !reduced ? "glide" : "jump");
    reveal(selectedIndex, wasReady.current && !reduced);
    wasReady.current = true;
    setReady(true);
  }, [selectedIndex, settle, reduced, aim, boxOf, reveal]);

  // Labels can change width later (fonts, counts, container), so re-measure without travel.
  useEffect(() => {
    const rail = railRef.current;
    if (!rail || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      readEdges();
      if (press.current?.dragging) return;
      const b = boxOf(selectedIndex);
      const m = motion.current;
      if (b && (Math.abs(b.l - m.tl) > 0.5 || Math.abs(b.r - m.tr) > 0.5)) aim(b, "jump");
    });
    ro.observe(rail);
    if (scrollerRef.current) ro.observe(scrollerRef.current);
    itemRefs.current.forEach((el) => el && ro.observe(el));
    return () => ro.disconnect();
  }, [aim, boxOf, options, readEdges, selectedIndex]);

  useEffect(() => {
    const m = motion.current;
    return () => {
      cancelAnimationFrame(m.raf);
      m.raf = 0;
    };
  }, []);

  const commit = (i: number) => {
    const o = options[i];
    if (!o || o.disabled || disabled || o.value === selected) return;
    if (value === undefined) setInner(o.value);
    onValueChange?.(o.value);
  };

  /* ---------------------------------------------------------------- dragging */

  const railX = (clientX: number) => clientX - (railRef.current?.getBoundingClientRect().left ?? 0);

  const follow = useCallback(() => {
    const p = press.current;
    if (!p?.dragging) return;
    const boxes = options.map((_, i) => boxOf(i)).filter((b): b is Box => !!b);
    const ordered = [...boxes].sort((a, b) => a.l - b.l);
    if (!ordered.length) return;
    const mid = ordered.map((b) => (b.l + b.r) / 2);
    const min = mid[0];
    const max = mid[mid.length - 1];
    const raw = railX(p.clientX) - p.grab;
    const c = Math.min(max, Math.max(min, raw));
    // Width is read from the labels on either side, so it changes as the thumb passes over them.
    let k = 0;
    while (k < mid.length - 2 && c > mid[k + 1]) k++;
    const a = ordered[k];
    const b = ordered[Math.min(k + 1, ordered.length - 1)];
    const span = mid[Math.min(k + 1, mid.length - 1)] - mid[k];
    const t = span > 0 ? (c - mid[k]) / span : 0;
    const w = (a.r - a.l) * (1 - t) + (b.r - b.l) * t;
    aim({ l: c - w / 2, r: c + w / 2 }, reduced ? "jump" : "follow");
  }, [aim, boxOf, options, reduced]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0 || !e.isPrimary) return;
    const m = motion.current;
    const x = railX(e.clientX);
    const onThumb = ready && x >= m.l && x <= m.r;
    swallowClick.current = false;
    press.current = {
      id: e.pointerId,
      x: e.clientX,
      clientX: e.clientX,
      grab: onThumb ? x - (m.l + m.r) / 2 : 0,
      onThumb,
      touch: e.pointerType === "touch",
      dragging: false,
    };
    if (onThumb) setHeld(true);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    p.clientX = e.clientX;
    if (!p.dragging) {
      if (Math.abs(e.clientX - p.x) < 4 || !ready) return;
      const s = scrollerRef.current;
      // When the row scrolls, a finger outside the thumb scrolls it instead.
      if (p.touch && !p.onThumb && s && s.scrollWidth > s.clientWidth + 1) return;
      p.dragging = true;
      setHeld(true);
      s?.setPointerCapture(e.pointerId);
    }
    const s = scrollerRef.current;
    if (s && s.scrollWidth > s.clientWidth + 1) {
      const r = s.getBoundingClientRect();
      if (e.clientX < r.left + 28) s.scrollLeft -= 8;
      else if (e.clientX > r.right - 28) s.scrollLeft += 8;
    }
    follow();
  };

  const endPress = (e: ReactPointerEvent<HTMLDivElement>, cancelled = false) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    press.current = null;
    setHeld(false);
    if (!p.dragging) return;
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 0);
    if (!cancelled) {
      const m = motion.current;
      const c = (m.tl + m.tr) / 2;
      let best = -1;
      let gap = Infinity;
      options.forEach((o, i) => {
        const b = boxOf(i);
        if (!b || o.disabled) return;
        const d = Math.abs((b.l + b.r) / 2 - c);
        if (d < gap) {
          gap = d;
          best = i;
        }
      });
      if (best >= 0) commit(best);
    }
    setSettle((n) => n + 1);
  };

  /* ---------------------------------------------------------------- keyboard */

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, from: number) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const n = options.length;
    let i = from;
    let dir = 0;
    if (e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight")) dir = 1;
    else if (e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft")) dir = -1;
    else if (e.key === "Home") {
      i = -1;
      dir = 1;
    } else if (e.key === "End") {
      i = n;
      dir = -1;
    } else return;
    e.preventDefault();
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      if (!options[i].disabled) break;
    }
    itemRefs.current[i]?.focus({ preventScroll: true });
    commit(i);
  };

  const firstEnabled = options.findIndex((o) => !o.disabled);
  const tabStop =
    selectedIndex >= 0 && !options[selectedIndex].disabled ? selectedIndex : firstEnabled;

  const face = (o: SegmentedOption<T>) => (
    <>
      {o.icon ? (
        <span aria-hidden className="grid h-4 w-4 shrink-0 place-items-center">
          {o.icon}
        </span>
      ) : null}
      {o.hideLabel ? (
        <span className="sr-only">{o.label}</span>
      ) : (
        <span className="whitespace-nowrap">{o.label}</span>
      )}
      {o.count !== undefined ? (
        <span className="text-[13px] font-normal tabular-nums text-[var(--ro-muted,#62676d)]">
          {o.count.toLocaleString("en")}
        </span>
      ) : null}
    </>
  );

  const cell = cn(
    "relative flex h-full items-center justify-center gap-1.5 px-3.5 text-[14px] font-medium leading-none",
    stretch ? "flex-1" : "shrink-0",
  );
  const mask =
    edges.start || edges.end
      ? `linear-gradient(to right, ${edges.start ? "transparent, #000 28px" : "#000, #000"}, ${
          edges.end ? "#000 calc(100% - 28px), transparent" : "#000, #000"
        })`
      : undefined;

  return (
    <div
      ref={rootRef}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      aria-disabled={disabled || undefined}
      className={cn(
        "relative max-w-full rounded-[var(--ro-radius,10px)] bg-[var(--ro-sunken,#f1f2f3)] p-[3px] text-[var(--ro-fg,#16181a)]",
        "h-10 [@media(pointer:coarse)]:h-[46px]",
        // A shallow well: shade under the top lip, a hairline all round.
        "shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_9%,transparent),inset_0_1px_2px_rgba(0,0,0,0.09)]",
        "[&:has(:focus-visible)]:[outline:2px_solid_var(--ro-fg,#16181a)] [&:has(:focus-visible)]:[outline-offset:2px]",
        stretch ? "flex w-full" : "inline-flex",
        disabled && "opacity-50",
        className,
      )}
    >
      <div
        ref={scrollerRef}
        onScroll={readEdges}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPress(e)}
        onPointerCancel={(e) => endPress(e, true)}
        onClickCapture={(e) => {
          if (!swallowClick.current) return;
          swallowClick.current = false;
          e.stopPropagation();
        }}
        className={cn(
          // The extra 3px keeps the thumb's shadow from being cut by the scroller.
          "-m-[3px] min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain p-[3px]",
          "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        )}
        style={{ maskImage: mask, WebkitMaskImage: mask }}
      >
        <div
          ref={railRef}
          className={cn("relative isolate flex h-full", stretch ? "min-w-full" : "w-max")}
          style={stretch ? { width: "max-content", minWidth: "100%" } : undefined}
        >
          {/* White mixed in lifts the thumb on dark surfaces and changes nothing on white. */}
          <div
            ref={thumbRef}
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 z-0 [contain:layout]",
              ready ? "opacity-100" : "opacity-0",
            )}
          >
            <div
              className={cn(
                "h-full w-full rounded-[7px] bg-[color:color-mix(in_srgb,#ffffff_10%,var(--ro-surface,#ffffff))] transition-[transform,box-shadow] duration-150 ease-out",
                held
                  ? "scale-[0.985] shadow-[0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_22%,transparent),0_0.5px_1px_rgba(0,0,0,0.1)]"
                  : "shadow-[0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_17%,transparent),0_1px_1px_rgba(0,0,0,0.08),0_3px_6px_-2px_rgba(0,0,0,0.18),inset_0_1px_0_color-mix(in_srgb,var(--ro-surface,#ffffff)_88%,#ffffff)]",
              )}
            />
          </div>

          {options.map((o, i) => {
            const on = i === selectedIndex;
            const lined = i > 0 && !on && i - 1 !== selectedIndex;
            return (
              <button
                key={o.value}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled || o.disabled}
                tabIndex={i === tabStop ? 0 : -1}
                onClick={() => commit(i)}
                onKeyDown={(e) => onKeyDown(e, i)}
                style={{ touchAction: on ? "pan-y" : "pan-x pan-y" }}
                className={cn(
                  cell,
                  "z-[1] cursor-pointer select-none rounded-[7px] text-[var(--ro-muted,#62676d)] [outline:none]",
                  "transition-colors duration-150",
                  !held && "hover:text-[var(--ro-fg,#16181a)] active:text-[var(--ro-fg,#16181a)]",
                  "disabled:cursor-not-allowed disabled:hover:text-[var(--ro-muted,#62676d)]",
                  o.disabled && !disabled && "opacity-45",
                  on && !ready && "bg-[color:color-mix(in_srgb,#ffffff_10%,var(--ro-surface,#ffffff))] text-[var(--ro-fg,#16181a)]",
                  // Taller hit area than the visible cell.
                  "before:absolute before:-inset-y-[3px] before:inset-x-0 before:content-['']",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-y-[9px] w-px bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_16%,transparent)] transition-opacity duration-200 [inset-inline-start:0]",
                    lined ? "opacity-100" : "opacity-0",
                  )}
                />
                {face(o)}
              </button>
            );
          })}

          <div
            ref={inkRef}
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-0 z-[2] flex",
              ready ? "opacity-100" : "opacity-0",
            )}
          >
            {options.map((o) => (
              <span
                key={o.value}
                className={cn(cell, "bg-[color:color-mix(in_srgb,#ffffff_10%,var(--ro-surface,#ffffff))] text-[var(--ro-fg,#16181a)]")}
              >
                {face(o)}
              </span>
            ))}
          </div>
        </div>
      </div>
      {name ? <input type="hidden" name={name} value={selected ?? ""} disabled={disabled} /> : null}
    </div>
  );
}

/**
 * Segmented: pick one of a few. One thumb slides between labels of unequal width, can be
 * dragged, and scrolls the row when the labels do not fit.
 */
export const Segmented = forwardRef(SegmentedInner) as <T extends string = string>(
  props: SegmentedProps<T> & { ref?: Ref<HTMLDivElement> },
) => ReactElement;

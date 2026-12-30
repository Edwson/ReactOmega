"use client";

import { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface RangeMark {
  value: number;
  /** Text under the tick. Leave out for a plain tick. */
  label?: string;
}

export interface RangeSliderProps {
  /** Visible label, also used to name the thumbs. */
  label: string;
  /** Current value: one number for one thumb, two for a range. */
  value?: number[];
  /** Starting value when uncontrolled. Its length decides one or two thumbs. @default [min, max] */
  defaultValue?: number[];
  /** Called on every change, including during a drag. */
  onValueChange?: (value: number[]) => void;
  /** Called once when a drag ends, or after a key press or typed value. Good for fetching. */
  onValueCommit?: (value: number[]) => void;
  /** @default 0 */
  min?: number;
  /** @default 100 */
  max?: number;
  /** @default 1 */
  step?: number;
  /** Smallest allowed gap between the two thumbs. @default 0 */
  minGap?: number;
  /** Counts in equal-width buckets from min to max, drawn above the track. */
  histogram?: number[];
  /** Ticks under the track. */
  marks?: RangeMark[];
  /** Only allow values that have a mark. @default false */
  snapToMarks?: boolean;
  /** When value bubbles show. "active" means hover, focus and drag. @default "active" */
  bubbles?: "active" | "always" | "never";
  /** Show number fields linked to the thumbs. @default false */
  fields?: boolean;
  /** Formats values in bubbles and for screen readers. */
  formatValue?: (value: number) => string;
  /** Unit shown inside the number fields, for example "days". */
  unit?: string;
  /** Names for the two ends. @default ["From", "To"] */
  endLabels?: [string, string];
  /** Posts one hidden input per thumb under this name. */
  name?: string;
  disabled?: boolean;
  className?: string;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const decimals = (n: number) => (String(n).split(".")[1] ?? "").length;
const RING =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]";

function Field({
  value,
  label,
  unit,
  disabled,
  onCommit,
  onStep,
}: {
  value: number;
  label: string;
  unit?: string;
  disabled?: boolean;
  onCommit: (n: number) => void;
  onStep: (dir: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    // Accept what people paste: "1,200 g" or "about 40".
    const m = draft.replace(/[,\s\u00a0]/g, "").replace(/\u2212/g, "-").match(/-?\d*\.?\d+/);
    setDraft(null);
    if (m) onCommit(parseFloat(m[0]));
  };
  return (
    <label className="flex min-w-0 items-center gap-2 text-[13px] text-[var(--ro-muted,#62676d)]">
      <span className="shrink-0">{label}</span>
      <span
        className={cn(
          "flex h-10 min-w-0 items-center gap-1 rounded-[calc(var(--ro-radius,10px)*0.6)] border border-[var(--ro-muted,#62676d)] bg-[var(--ro-surface,#ffffff)] px-2.5 sm:h-9",
          "focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[color:var(--ro-fg,#16181a)]",
        )}
      >
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          value={draft ?? String(value)}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (draft !== null) e.preventDefault();
              commit();
            } else if (e.key === "Escape" && draft !== null) {
              e.stopPropagation();
              setDraft(null);
            } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              setDraft(null);
              onStep(e.key === "ArrowUp" ? 1 : -1);
            }
          }}
          style={{ width: `${Math.max(3, (draft ?? String(value)).length + 0.5)}ch` }}
          className="min-w-0 bg-transparent p-0 text-end text-[16px] tabular-nums text-[var(--ro-fg,#16181a)] outline-none sm:text-[14px]"
        />
        {unit ? <span className="shrink-0">{unit}</span> : null}
      </span>
    </label>
  );
}

/**
 * RangeSlider: pick one value or a span, with the shape of the data behind it.
 * Drag a thumb, drag the span between them, click the track, type a number, or
 * use the keyboard. Follows the WAI-ARIA slider and multi-thumb slider patterns.
 */
export const RangeSlider = forwardRef<HTMLDivElement, RangeSliderProps>(function RangeSlider(
  {
    label,
    value,
    defaultValue,
    onValueChange,
    onValueCommit,
    min = 0,
    max = 100,
    step = 1,
    minGap = 0,
    histogram,
    marks,
    snapToMarks = false,
    bubbles = "active",
    fields = false,
    formatValue,
    unit,
    endLabels = ["From", "To"],
    name,
    disabled = false,
    className,
  },
  ref,
) {
  const id = useId();
  const reduced = usePrefersReducedMotion();
  const [inner, setInner] = useState<number[]>(() => defaultValue ?? [min, max]);
  const current = value ?? inner;
  const latest = useRef(current);
  latest.current = current;
  const isRange = current.length > 1;
  const show = formatValue ?? ((n: number) => (unit ? `${n.toLocaleString("en-US")} ${unit}` : n.toLocaleString("en-US")));
  const span = max - min || 1;
  const pct = (n: number) => (clamp(n, min, max) - min) / span;

  const track = useRef<HTMLDivElement>(null);
  const thumbs = useRef<(HTMLDivElement | null)[]>([]);
  const bubbleRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [dragging, setDragging] = useState<null | "thumb" | "span">(null);
  const [active, setActive] = useState(-1);
  // A ring after a mouse press would only add noise; the keyboard brings it back.
  const [byPointer, setByPointer] = useState(false);
  const [rtl, setRtl] = useState(false);

  const stops = useMemo(
    () => (snapToMarks && marks?.length ? marks.map((m) => m.value).sort((a, b) => a - b) : null),
    [snapToMarks, marks],
  );

  const quantize = useCallback(
    (n: number) => {
      if (stops) return stops.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
      // The last step may be short, as with a native range input.
      const q = min + Math.round((n - min) / step) * step;
      const fixed = parseFloat(q.toFixed(Math.max(decimals(step), decimals(min))));
      return clamp(n >= max ? max : fixed, min, max);
    },
    [stops, min, max, step],
  );

  const set = useCallback(
    (next: number[], commit = false) => {
      const prev = latest.current;
      if (next.some((n, i) => n !== prev[i])) {
        latest.current = next;
        if (value === undefined) setInner(next);
        onValueChange?.(next);
      }
      if (commit) onValueCommit?.(next);
    },
    [value, onValueChange, onValueCommit],
  );

  const limits = (i: number): [number, number] => {
    const v = latest.current;
    if (v.length < 2) return [min, max];
    return i === 0 ? [min, Math.max(min, v[1] - minGap)] : [Math.min(max, v[0] + minGap), max];
  };

  const moveThumb = (i: number, to: number, commit = false) => {
    const [lo, hi] = limits(i);
    let q = quantize(clamp(to, lo, hi));
    // Snapping must not carry a thumb past the other one.
    if (q < lo || q > hi) q = latest.current[i];
    const next = latest.current.slice();
    next[i] = q;
    set(next, commit);
  };

  const nudge = (i: number, dir: number, big = false) => {
    const v = latest.current[i];
    if (stops) {
      const at = stops.indexOf(quantize(v));
      moveThumb(i, stops[clamp(at + dir, 0, stops.length - 1)], true);
    } else moveThumb(i, v + dir * step * (big ? 10 : 1), true);
  };

  const drag = useRef<{
    id: number;
    index: number; // -1 until two stacked thumbs know which way you went
    mode: "thumb" | "span";
    offset: number;
    startX: number;
    start: number[];
    moved: boolean;
  } | null>(null);

  const valueAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const f = (clientX - r.left) / (r.width || 1);
    return min + (rtl ? 1 - f : f) * span;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || drag.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    const r = track.current!.getBoundingClientRect();
    const v = latest.current;
    const px = v.map((n) => (rtl ? r.right - pct(n) * r.width : r.left + pct(n) * r.width));
    const dist = px.map((x) => Math.abs(e.clientX - x));
    const reach = e.pointerType === "touch" ? 24 : 12;
    let index = dist.length > 1 && dist[1] < dist[0] ? 1 : 0;
    const onThumb = dist[index] <= reach;
    const stacked = dist.length > 1 && Math.abs(px[0] - px[1]) < 2;
    if (stacked && !onThumb) index = (e.clientX > px[0]) !== rtl ? 1 : 0;
    const between = isRange && !onThumb && e.clientX > Math.min(...px) && e.clientX < Math.max(...px);
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    drag.current = {
      id: e.pointerId,
      index: stacked && onThumb ? -1 : index,
      mode: between ? "span" : "thumb",
      offset: onThumb ? valueAt(e.clientX) - v[index] : 0,
      startX: e.clientX,
      start: v.slice(),
      moved: false,
    };
    setActive(between ? 2 : index);
    setByPointer(true);
    if (!between) {
      thumbs.current[index]?.focus({ preventScroll: true });
      if (!onThumb) moveThumb(index, valueAt(e.clientX));
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    if (!d.moved && Math.abs(dx) < 3) return;
    if (!d.moved) {
      d.moved = true;
      setDragging(d.mode);
    }
    if (d.mode === "span") {
      const [a, b] = d.start;
      const raw = valueAt(e.clientX) - valueAt(d.startX);
      const shift = clamp(raw, min - a, max - b);
      const lo = quantize(a + shift);
      set(stops ? [lo, quantize(b + shift)] : [lo, clamp(parseFloat((lo + b - a).toFixed(10)), min, max)]);
      return;
    }
    if (d.index < 0) {
      d.index = dx > 0 !== rtl ? 1 : 0;
      setActive(d.index);
      thumbs.current[d.index]?.focus({ preventScroll: true });
    }
    moveThumb(d.index, valueAt(e.clientX) - d.offset);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setDragging(null);
    setActive(-1);
    if (e.type === "pointercancel") {
      set(d.start);
      return;
    }
    if (d.mode === "span" && !d.moved) {
      // A plain click inside the span brings the nearer thumb over.
      const v = valueAt(e.clientX);
      const i = Math.abs(v - d.start[0]) <= Math.abs(v - d.start[1]) ? 0 : 1;
      thumbs.current[i]?.focus({ preventScroll: true });
      moveThumb(i, v);
    }
    if (latest.current.some((n, i) => n !== d.start[i])) onValueCommit?.(latest.current);
  };

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    setByPointer(false);
    if (disabled) return;
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    const [lo, hi] = limits(i);
    if (e.key === fwd || e.key === "ArrowUp") nudge(i, 1, e.shiftKey);
    else if (e.key === back || e.key === "ArrowDown") nudge(i, -1, e.shiftKey);
    else if (e.key === "PageUp") nudge(i, 1, true);
    else if (e.key === "PageDown") nudge(i, -1, true);
    else if (e.key === "Home") moveThumb(i, lo, true);
    else if (e.key === "End") moveThumb(i, hi, true);
    else return;
    e.preventDefault();
  };

  // Keep bubbles inside the track and off each other. Measured, never guessed.
  const place = useCallback(() => {
    const w = track.current?.clientWidth ?? 0;
    const els = bubbleRefs.current.slice(0, latest.current.length);
    if (!w || els.some((b) => !b)) return;
    const half = els.map((b) => b!.offsetWidth / 2);
    const at = latest.current.map((n) => {
      const p = (clamp(n, min, max) - min) / span;
      return (rtl ? 1 - p : p) * w;
    });
    const pad = 10;
    let c = at.map((x, i) => clamp(x, half[i] - pad, w + pad - half[i]));
    if (c.length > 1) {
      const [l, r] = rtl ? [1, 0] : [0, 1];
      const need = half[0] + half[1] + 6;
      const lack = need - (c[r] - c[l]);
      if (lack > 0) {
        c = c.slice();
        c[l] -= lack / 2;
        c[r] += lack / 2;
        const under = half[l] - pad - c[l];
        if (under > 0) (c[l] += under), (c[r] += under);
        const over = c[r] - (w + pad - half[r]);
        if (over > 0) (c[l] -= over), (c[r] -= over);
      }
    }
    els.forEach((b, i) => {
      b!.style.transform = `translateX(calc(${rtl ? 50 : -50}% + ${(c[i] - at[i]).toFixed(1)}px))`;
    });
  }, [min, max, span, rtl]);

  useIsoLayoutEffect(() => {
    if (track.current) setRtl(getComputedStyle(track.current).direction === "rtl");
  }, []);
  useIsoLayoutEffect(place);
  useEffect(() => {
    if (!track.current || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(place);
    ro.observe(track.current);
    return () => ro.disconnect();
  }, [place]);

  const lo = isRange ? pct(current[0]) : 0;
  const hi = pct(isRange ? current[1] : current[0]);
  const left = rtl ? 1 - hi : lo;
  const right = rtl ? lo : 1 - hi;
  const ease = dragging || reduced ? "none" : "180ms cubic-bezier(.2,.8,.2,1)";
  const glide = ease === "none" ? "none" : `transform ${ease}`;
  const clip = ease === "none" ? "none" : `clip-path ${ease}`;
  // The groove runs 10px past the scale at each end.
  const along = (f: number) => `calc(10px + ${f} * (100% - 20px))`;
  const peak = histogram?.length ? Math.max(...histogram, 1) : 1;
  const inRange = (n: number) => n <= (isRange ? current[1] : current[0]) && (!isRange || n >= current[0]);

  const bars = (tone: string) =>
    histogram!.map((n, i) => (
      <span key={i} className="flex h-full min-w-0 flex-1 items-end">
        <span
          className={cn("block w-full rounded-t-[2px]", tone)}
          style={{ height: n > 0 ? `max(2px, ${(n / peak) * 100}%)` : 0 }}
        />
      </span>
    ));

  return (
    <div
      ref={ref}
      role="group"
      aria-labelledby={`${id}-label`}
      className={cn("w-full text-[var(--ro-fg,#16181a)]", disabled && "opacity-50", className)}
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span id={`${id}-label`} className="text-[15px] font-medium leading-snug">
          {label}
        </span>
        {fields ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {current.map((v, i) => (
              <Field
                key={i}
                value={v}
                unit={unit}
                label={isRange ? endLabels[i] : ""}
                disabled={disabled}
                onCommit={(n) => moveThumb(i, n, true)}
                onStep={(d) => nudge(i, d)}
              />
            ))}
          </div>
        ) : null}
      </div>

      <div
        className={cn(
          "group/track relative select-none px-[10px]",
          bubbles === "never" ? "pt-2" : histogram?.length ? "pt-9" : "pt-4",
          disabled ? "cursor-not-allowed" : dragging ? "cursor-grabbing" : "cursor-pointer",
        )}
        style={{ touchAction: "pan-y", WebkitTapHighlightColor: "transparent" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div ref={track} className="relative">
          {histogram?.length ? (
            <div aria-hidden className="relative h-16">
              <div className="absolute inset-0 flex items-end gap-px">{bars("bg-[var(--ro-line,#d9dcdf)]")}</div>
              <div
                className="absolute inset-0 flex items-end gap-px bg-[var(--ro-bg,#ffffff)]"
                style={{ clipPath: `inset(0 ${right * 100}% 0 ${left * 100}%)`, transition: clip }}
              >
                {bars("bg-[var(--ro-muted,#62676d)]")}
              </div>
            </div>
          ) : null}

          {/* The groove, and the part of it in use. */}
          <div className={cn("relative flex items-center", histogram?.length ? "-mt-[17px] h-10" : "h-10")}>
            <div
              aria-hidden
              className="absolute inset-x-[-10px] h-[6px] rounded-[3px] bg-[var(--ro-sunken,#f1f2f3)]"
              style={{ boxShadow: "inset 0 0 0 1px var(--ro-line,#d9dcdf), inset 0 1px 2px rgba(0,0,0,.14)" }}
            />
            <div
              aria-hidden
              className="absolute inset-x-[-10px] h-[6px] bg-[var(--ro-accent,#16181a)]"
              style={{
                clipPath: `inset(0 ${isRange || !rtl ? along(right) : "0px"} 0 ${isRange || rtl ? along(left) : "0px"} round 3px)`,
                transition: clip,
              }}
            />
          </div>

          {current.map((v, i) => {
            const p = pct(v) * 100;
            const [tMin, tMax] = isRange ? (i === 0 ? [min, current[1] - minGap] : [current[0] + minGap, max]) : [min, max];
            const on = active === i || active === 2;
            return (
              <div
                key={i}
                className={cn(
                  "group/thumb pointer-events-none absolute inset-x-0 bottom-0 focus-within:z-10",
                  histogram?.length ? "top-0" : "h-10",
                  on && "z-10",
                )}
                // Parked one width to the side, so sliding it never makes the page scroll sideways.
                style={{ [rtl ? "right" : "left"]: "-100%", [rtl ? "left" : "right"]: "100%", transform: `translateX(${rtl ? -p : p}%)`, transition: glide }}
              >
                {bubbles !== "never" ? (
                  <span
                    ref={(el) => {
                      bubbleRefs.current[i] = el;
                    }}
                    aria-hidden
                    className={cn(
                      "absolute bottom-full whitespace-nowrap rounded-[6px] bg-[var(--ro-accent,#16181a)] px-2 py-[3px] text-[13px] font-medium leading-[18px] tabular-nums text-[var(--ro-accent-fg,#ffffff)]",
                      histogram?.length ? "mb-[6px]" : "mb-[-5px]",
                      bubbles === "active" &&
                        "opacity-0 transition-opacity duration-150 group-focus-within/thumb:opacity-100",
                      bubbles === "active" && on && "opacity-100",
                      bubbles === "active" && !disabled && "group-hover/track:opacity-100",
                    )}
                    style={{ [rtl ? "right" : "left"]: "100%" }}
                  >
                    {show(v)}
                  </span>
                ) : null}
                {histogram?.length ? (
                  <span
                    aria-hidden
                    className="absolute bottom-[20px] top-[-6px] w-px -translate-x-1/2 bg-[var(--ro-accent,#16181a)]"
                    style={{ [rtl ? "right" : "left"]: "100%" }}
                  />
                ) : null}
                <div
                  ref={(el) => {
                    thumbs.current[i] = el;
                  }}
                  role="slider"
                  tabIndex={disabled ? -1 : 0}
                  aria-label={isRange ? `${label}, ${endLabels[i].toLowerCase()}` : label}
                  aria-valuemin={tMin}
                  aria-valuemax={tMax}
                  aria-valuenow={v}
                  aria-valuetext={show(v)}
                  aria-disabled={disabled || undefined}
                  aria-orientation="horizontal"
                  onKeyDown={(e) => onKeyDown(e, i)}
                  className={cn(
                    "pointer-events-auto absolute bottom-[7px] h-[26px] w-[16px] rounded-[5px] bg-[var(--ro-surface,#ffffff)]",
                    disabled ? "cursor-not-allowed" : dragging ? "cursor-grabbing" : "cursor-grab",
                    byPointer ? "outline-none" : RING,
                  )}
                  onBlur={() => setByPointer(false)}
                  style={{
                    [rtl ? "right" : "left"]: "calc(100% - 8px)",
                    transform: on && !reduced ? "scale(.94)" : "none",
                    transition: reduced ? "none" : "transform 140ms ease-out, box-shadow 140ms ease-out",
                    boxShadow: on
                      ? "0 0 0 1px var(--ro-fg,#16181a), 0 1px 1px rgba(0,0,0,.2)"
                      : "0 0 0 1px var(--ro-muted,#62676d), inset 0 1px 0 rgba(255,255,255,.35), 0 1px 1px rgba(0,0,0,.12), 0 3px 6px -1px rgba(0,0,0,.22)",
                  }}
                >
                  {/* Index line, as on a mixing desk fader: this is the exact value. */}
                  <span className="absolute inset-y-[6px] left-1/2 w-[2px] -translate-x-1/2 rounded-full bg-[var(--ro-fg,#16181a)]" />
                  {/* Bigger target for fingers. */}
                  <span className="absolute -inset-x-[13px] -inset-y-[8px]" />
                </div>
              </div>
            );
          })}
        </div>

        {marks?.length ? (
          <div aria-hidden className="relative -mt-[6px] h-8">
            {marks.map((m) => {
              const p = (rtl ? 1 - pct(m.value) : pct(m.value)) * 100;
              const on = inRange(m.value);
              // Long labels at the ends line up with the groove instead of hanging over.
              const long = (m.label?.length ?? 0) > 3;
              const edge = long && p < 3 ? 1 : long && p > 97 ? -1 : 0;
              return (
                <span key={m.value} className="absolute top-0" style={{ left: `${p}%` }}>
                  <span
                    className={cn(
                      "absolute left-0 top-0 h-[6px] w-px -translate-x-1/2",
                      on ? "bg-[var(--ro-fg,#16181a)]" : "bg-[var(--ro-muted,#62676d)]",
                    )}
                  />
                  {m.label ? (
                    <span
                      className={cn(
                        "absolute left-0 top-[10px] whitespace-nowrap text-[13px] leading-[18px] tabular-nums transition-colors duration-150",
                        on ? "text-[var(--ro-fg,#16181a)]" : "text-[var(--ro-muted,#62676d)]",
                      )}
                      style={{ transform: `translateX(${edge === 1 ? "-10px" : edge === -1 ? "calc(-100% + 10px)" : "-50%"})` }}
                    >
                      {m.label}
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
      {name ? current.map((v, i) => <input key={i} type="hidden" name={name} value={v} disabled={disabled} />) : null}
    </div>
  );
});

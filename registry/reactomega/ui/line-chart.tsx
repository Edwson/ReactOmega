"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface LineSeries {
  id: string;
  label: string;
  /** One value per x. Use null where nothing was recorded: the line breaks there. */
  values: (number | null)[];
  /** Any CSS colour. Defaults to ink for the first line and grey for the rest. */
  color?: string;
  /** Draw dashed, for forecasts and references. The second line is dashed by default. */
  dashed?: boolean;
}

export interface LineChartProps {
  /** What the chart shows. Read out by screen readers and used as the table caption. */
  label: string;
  /** Shared x values in ascending order: Dates or plain numbers. */
  x: (Date | number)[];
  series: LineSeries[];
  /** Fill under one line, by its id. The y axis then starts at zero unless you set `yDomain`, because a filled shape is read by its height. */
  areaUnder?: string;
  /** Plot height in px, axis included. @default 240 */
  height?: number;
  /** Straight segments, or a curve that never overshoots the data. @default "linear" */
  curve?: "linear" | "smooth";
  /** Force the y axis to include these limits. Otherwise it is fitted to the data. */
  yDomain?: [number, number];
  /** Number format for axis and readout. */
  format?: Intl.NumberFormatOptions;
  /** Format for the x value in the readout. Defaults suit the spacing of the data. */
  formatX?: (x: Date | number) => string;
  /** @default "en-US" */
  locale?: string;
  /** Time zone for dates. Fixed by default so server and client agree. @default "UTC" */
  timeZone?: string;
  /** Called with the index under the crosshair, or null when it leaves. */
  onScrub?: (index: number | null) => void;
  /** Header for the x column in the screen reader table. @default "Time" */
  xLabel?: string;
  className?: string;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const FG = "var(--ro-fg,#16181a)";
const MUTED = "var(--ro-muted,#62676d)";
const LINE = "var(--ro-line,#d9dcdf)";
const BG = "var(--ro-bg,#ffffff)";
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Steps of 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(span: number, count: number) {
  const raw = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
}
function ticksOf(lo: number, hi: number, step: number) {
  const out: number[] = [];
  const d = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) out.push(parseFloat((k * step).toFixed(d)));
  return out;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const FIXED = [MIN, 5 * MIN, 15 * MIN, 30 * MIN, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY];
const MONTHS = [1, 3, 6, 12, 24, 60, 120];

/** How far local wall time is ahead of UTC at `t`. */
function offsetAt(t: number, timeZone: string) {
  if (timeZone === "UTC") return 0;
  const p: Record<string, number> = {};
  for (const { type, value } of new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(t))
    p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}

/** Ticks that land on round clock and calendar times, no closer than `gap` px. */
function timeTicks(lo: number, hi: number, width: number, gap: number, tz: string) {
  const per = ((hi - lo) / Math.max(1, width)) * gap;
  const step = FIXED.find((s) => s >= per);
  const out: number[] = [];
  if (step) {
    // Weeks start on Monday; everything else counts from midnight.
    const origin = step >= 7 * DAY ? 4 * DAY : 0;
    const off = offsetAt(lo, tz);
    for (let t = Math.ceil((lo + off - origin) / step) * step + origin; ; t += step) {
      const real = t - offsetAt(t - off, tz);
      if (real > hi) break;
      if (real >= lo) out.push(real);
    }
    return { ticks: out, unit: step < DAY ? ("hour" as const) : ("day" as const) };
  }
  const months = MONTHS.find((m) => m * 30.4 * DAY >= per) ?? 240;
  const d = new Date(lo);
  for (let m = Math.ceil((d.getUTCFullYear() * 12 + d.getUTCMonth()) / months) * months; ; m += months) {
    const t = Date.UTC(Math.floor(m / 12), m % 12, 1);
    if (t > hi) break;
    if (t >= lo) out.push(t - offsetAt(t, tz));
  }
  return { ticks: out, unit: months >= 12 ? ("year" as const) : ("month" as const) };
}

type Pt = [number, number];

/** Fritsch-Carlson: smooth, but never higher or lower than the readings. */
function smooth(pts: Pt[]) {
  const n = pts.length;
  if (n < 3) return "M" + pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("L");
  const h: number[] = [];
  const s: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h[i] = pts[i + 1][0] - pts[i][0] || 1e-6;
    s[i] = (pts[i + 1][1] - pts[i][1]) / h[i];
  }
  const m = pts.map((_, i) => {
    if (i === 0) return s[0];
    if (i === n - 1) return s[n - 2];
    if (s[i - 1] * s[i] <= 0) return 0;
    const a = 2 * h[i] + h[i - 1];
    const b = h[i] + 2 * h[i - 1];
    return (a + b) / (a / s[i - 1] + b / s[i]);
  });
  let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const k = h[i] / 3;
    d += `C${(pts[i][0] + k).toFixed(2)},${(pts[i][1] + m[i] * k).toFixed(2)} ${(pts[i + 1][0] - k).toFixed(2)},${(pts[i + 1][1] - m[i + 1] * k).toFixed(2)} ${pts[i + 1][0].toFixed(2)},${pts[i + 1][1].toFixed(2)}`;
  }
  return d;
}

/**
 * LineChart: a time series you can read by moving over it.
 * Hover or drag a finger to scrub. Drag with the mouse, use two fingers, or hold
 * Shift with the arrow keys to compare two moments. Text is real size at any
 * width, gaps in the data stay gaps, and screen readers get the full table.
 */
export function LineChart({
  label,
  x,
  series,
  areaUnder,
  height = 240,
  curve = "linear",
  yDomain,
  format,
  formatX,
  locale = "en-US",
  timeZone = "UTC",
  onScrub,
  xLabel = "Time",
  className,
}: LineChartProps) {
  const uid = useId();
  const plot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [at, setAt] = useState<number | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);

  useIsoLayoutEffect(() => {
    const el = plot.current;
    if (!el) return;
    setWidth(el.clientWidth || 600);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || 600));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = x.length;
  const isTime = x[0] instanceof Date;
  const xs = useMemo(() => x.map(Number), [x]);
  const formatKey = JSON.stringify(format ?? null);

  const styled = useMemo(
    () =>
      series.map((s, i) => ({
        ...s,
        color: s.color ?? (i === 0 ? FG : MUTED),
        dash: (s.dashed ?? i === 1) ? "5 4" : i > 1 && !s.color ? "1.5 4" : undefined,
      })),
    [series],
  );

  const view = useMemo(() => {
    const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null && Number.isFinite(v));
    let lo = Math.min(...(all.length ? all : [0]), ...(yDomain ?? (areaUnder ? [0] : [])));
    let hi = Math.max(...(all.length ? all : [1]), ...(yDomain ?? (areaUnder ? [0] : [])));
    if (hi === lo) {
      const pad = Math.abs(hi) * 0.1 || 1;
      lo -= pad;
      hi += pad;
    }
    const top = 10;
    const bottom = height - 28;
    const yStep = niceStep(hi - lo, Math.max(2, Math.round((bottom - top) / 46)));
    lo = Math.floor(lo / yStep + 1e-9) * yStep;
    hi = Math.ceil(hi / yStep - 1e-9) * yStep;
    const yTicks = ticksOf(lo, hi, yStep);
    const user = (JSON.parse(formatKey) ?? {}) as Intl.NumberFormatOptions;
    const digits = yTicks.reduce((d, t) => Math.max(d, (String(t).split(".")[1] ?? "").length), 0);
    const axis = new Intl.NumberFormat(locale, {
      ...user,
      minimumFractionDigits: Math.min(digits, 6),
      maximumFractionDigits: Math.min(digits, 6),
    });
    const yText = yTicks.map((t) => axis.format(t));
    const left = Math.ceil(Math.max(...yText.map((t) => t.length)) * 6.9) + 10;
    const right = width - 8;
    const x0 = xs[0] ?? 0;
    const x1 = xs[n - 1] ?? 1;
    const px = (v: number) => (x1 === x0 ? (left + right) / 2 : left + ((v - x0) / (x1 - x0)) * (right - left));
    const py = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);

    let xTicks: { x: number; text: string; strong?: boolean }[] = [];
    if (n > 1 && isTime) {
      const { ticks, unit } = timeTicks(x0, x1, right - left, 74, timeZone);
      const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone, ...o });
      const time = f({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      const weekday = f({ weekday: "short" });
      const date = f({ day: "numeric" });
      const dated = f({ day: "numeric", month: "short" });
      const day = (t: number) => (x1 - x0 <= 8 * DAY ? `${weekday.format(t)} ${date.format(t)}` : dated.format(t));
      const month = f({ month: "short" });
      const year = f({ year: "numeric" });
      xTicks = ticks.map((t) => {
        const local = t + offsetAt(t, timeZone);
        // The turn of a day or a year is named as such, in place of 00:00 or Jan.
        if (unit === "hour") {
          const turn = local % DAY === 0;
          return { x: px(t), text: turn ? day(t) : time.format(t), strong: turn };
        }
        if (unit === "day") return { x: px(t), text: day(t) };
        const jan = new Date(local).getUTCMonth() === 0;
        return { x: px(t), text: unit === "year" || jan ? year.format(t) : month.format(t), strong: unit !== "year" && jan };
      });
    } else if (n > 1) {
      const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
      xTicks = ticksOf(x0, x1, niceStep(x1 - x0, (right - left) / 74)).map((t) => ({ x: px(t), text: nf.format(t) }));
    }
    return { lo, hi, top, bottom, left, right, px, py, yTicks, yText, xTicks };
  }, [series, xs, n, isTime, width, height, yDomain, areaUnder, formatKey, locale, timeZone]);

  const { top, bottom, left, right, px, py } = view;

  const paths = useMemo(
    () =>
      styled.map((s) => {
        const runs: Pt[][] = [];
        let run: Pt[] = [];
        s.values.forEach((v, i) => {
          if (v === null || !Number.isFinite(v) || i >= n) {
            if (run.length) runs.push(run);
            run = [];
          } else run.push([px(xs[i]), py(v)]);
        });
        if (run.length) runs.push(run);
        const draw = (r: Pt[]) =>
          curve === "smooth" ? smooth(r) : "M" + r.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("L");
        const long = runs.filter((r) => r.length > 1);
        const base = py(clamp(0, view.lo, view.hi));
        return {
          line: long.map(draw).join(""),
          // A reading with gaps on both sides has no line, so it gets a dot.
          dots: runs.filter((r) => r.length === 1).map((r) => r[0]),
          area:
            s.id === areaUnder
              ? long.map((r) => `${draw(r)}L${r[r.length - 1][0].toFixed(2)},${base}L${r[0][0].toFixed(2)},${base}Z`).join("")
              : "",
        };
      }),
    [styled, xs, n, px, py, curve, areaUnder, view.lo, view.hi],
  );

  const nf = useMemo(() => {
    const user = (JSON.parse(formatKey) ?? {}) as Intl.NumberFormatOptions;
    return {
      value: new Intl.NumberFormat(locale, user),
      change: new Intl.NumberFormat(locale, { ...user, signDisplay: "exceptZero" }),
    };
  }, [locale, formatKey]);

  const xText = useMemo(() => {
    if (formatX) return (i: number) => formatX(x[i]);
    if (!isTime) {
      const f = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
      return (i: number) => f.format(xs[i]);
    }
    let gap = Infinity;
    for (let i = 1; i < n; i++) gap = Math.min(gap, xs[i] - xs[i - 1]);
    const f = new Intl.DateTimeFormat(locale, {
      timeZone,
      ...(gap < DAY
        ? { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
        : gap < 27 * DAY
          ? { day: "numeric", month: "short", year: "numeric" }
          : { month: "long", year: "numeric" }),
    } as Intl.DateTimeFormatOptions);
    return (i: number) => f.format(xs[i]);
  }, [formatX, x, xs, isTime, n, locale, timeZone]);

  const scrub = useRef(onScrub);
  scrub.current = onScrub;
  const go = useCallback((i: number | null) => {
    setAt((prev) => {
      if (prev !== i) queueMicrotask(() => scrub.current?.(i));
      return i;
    });
  }, []);

  const indexAt = (clientX: number) => {
    const r = plot.current!.getBoundingClientRect();
    const target = xs[0] + ((clientX - r.left - left) / Math.max(1, right - left)) * (xs[n - 1] - xs[0]);
    let a = 0;
    let b = n - 1;
    while (b - a > 1) {
      const mid = (a + b) >> 1;
      if (xs[mid] < target) a = mid;
      else b = mid;
    }
    return target - xs[a] <= xs[b] - target ? a : b;
  };

  const press = useRef<{ id: number; x: number; index: number; moved: boolean } | null>(null);
  const fingers = useRef(new Map<number, number>());

  const onDown = (e: React.PointerEvent) => {
    if (!n || (e.pointerType === "mouse" && e.button !== 0)) return;
    const i = indexAt(e.clientX);
    if (e.pointerType === "touch") {
      fingers.current.set(e.pointerId, e.clientX);
      e.currentTarget.setPointerCapture(e.pointerId);
      const f = Array.from(fingers.current.values());
      if (f.length >= 2) {
        setFrom(indexAt(Math.min(f[0], f[1])));
        go(indexAt(Math.max(f[0], f[1])));
      } else {
        setFrom(null);
        go(i);
      }
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { id: e.pointerId, x: e.clientX, index: i, moved: false };
    setFrom(null);
    go(i);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!n) return;
    if (e.pointerType === "touch") {
      if (!fingers.current.has(e.pointerId)) return;
      fingers.current.set(e.pointerId, e.clientX);
      const f = Array.from(fingers.current.values());
      if (f.length >= 2) {
        setFrom(indexAt(Math.min(f[0], f[1])));
        go(indexAt(Math.max(f[0], f[1])));
      } else if (from === null) go(indexAt(e.clientX));
      return;
    }
    const p = press.current;
    if (p && !p.moved && Math.abs(e.clientX - p.x) > 4) {
      p.moved = true;
      setFrom(p.index);
    }
    // A finished comparison stays put until the next click.
    if (p || from === null) go(indexAt(e.clientX));
  };
  const onUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") {
      fingers.current.delete(e.pointerId);
      if (!fingers.current.size && from === null) go(null);
    } else press.current = null;
  };
  const onLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch" && !press.current && from === null && !focused) go(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!n) return;
    const now = at ?? n - 1;
    const big = Math.max(1, Math.round(n / 10));
    const to =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? now + 1
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? now - 1
          : e.key === "PageUp"
            ? now + big
            : e.key === "PageDown"
              ? now - big
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? n - 1
                  : null;
    if (e.key === "Escape" && from !== null) {
      setFrom(null);
      e.stopPropagation();
      return;
    }
    if (to === null) return;
    e.preventDefault();
    if (e.shiftKey) setFrom((f) => f ?? now);
    else setFrom(null);
    go(clamp(to, 0, n - 1));
  };

  // Data can shrink while a point is held.
  const cur = at === null || at >= n ? null : at;
  const comparing = from !== null && cur !== null && from < n && from !== cur;
  const a = comparing ? Math.min(from!, cur!) : null;
  const b = comparing ? Math.max(from!, cur!) : null;
  const lastFor = (s: LineSeries) => {
    for (let i = Math.min(n, s.values.length) - 1; i >= 0; i--) if (s.values[i] !== null) return i;
    return -1;
  };
  const say = (v: number | null | undefined) => (v === null || v === undefined ? "no reading" : nf.value.format(v));

  const readout = styled.map((s) => {
    if (a !== null && b !== null) {
      const p = s.values[a];
      const q = s.values[b];
      return {
        main: p == null || q == null ? "No reading" : nf.change.format(q - p),
        sub: p == null || q == null ? "" : `${nf.value.format(p)} to ${nf.value.format(q)}`,
      };
    }
    const i = cur ?? lastFor(s);
    const v = i < 0 ? null : s.values[i];
    return { main: v == null ? "No reading" : nf.value.format(v), sub: "" };
  });
  const title =
    a !== null && b !== null
      ? `${xText(a)} to ${xText(b)}`
      : cur !== null
        ? xText(cur)
        : n
          ? `Latest, ${xText(Math.max(0, ...series.map(lastFor)))}`
          : "No data";
  const valueText =
    a !== null && b !== null
      ? `${title}. ${styled.map((s, i) => `${s.label}: ${readout[i].main}, ${readout[i].sub}`).join(". ")}`
      : n
        ? `${xText(cur ?? n - 1)}. ${styled.map((s) => `${s.label}: ${say(s.values[cur ?? n - 1])}`).join(". ")}`
        : "No data";

  const cx = cur === null ? 0 : px(xs[cur]);
  const marks = [cur, comparing ? from : null].filter((i): i is number => i !== null);

  return (
    <figure className={cn("m-0 w-full text-[var(--ro-fg,#16181a)]", className)}>
      <div className="mb-2">
        <p className="m-0 min-h-[20px] text-[13px] leading-5 tabular-nums text-[var(--ro-muted,#62676d)]">{title}</p>
        <div className="mt-1 flex flex-wrap gap-x-7 gap-y-2">
          {styled.map((s, i) => (
            <div key={s.id} className="min-w-[132px]">
              <span className="flex items-center gap-2 text-[13px] leading-5">
                <svg width="18" height="6" aria-hidden className="shrink-0">
                  <line x1="1" x2="17" y1="3" y2="3" stroke={s.color} strokeWidth={i === 0 ? 2.25 : 1.75} strokeDasharray={s.dash} strokeLinecap="round" />
                </svg>
                {s.label}
              </span>
              {/* The second line is always reserved, so comparing never moves the plot. */}
              <span className="mt-[2px] block min-h-[44px]">
                <span
                  className={cn(
                    "block text-[20px] font-medium leading-[26px] tabular-nums tracking-[-0.01em]",
                    readout[i].main === "No reading" && "text-[15px] font-normal tracking-normal text-[var(--ro-muted,#62676d)]",
                  )}
                >
                  {readout[i].main}
                </span>
                {readout[i].sub ? (
                  <span className="block whitespace-nowrap text-[13px] leading-[18px] tabular-nums text-[var(--ro-muted,#62676d)]">{readout[i].sub}</span>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div
        ref={plot}
        dir="ltr"
        role="slider"
        tabIndex={n ? 0 : -1}
        aria-label={label}
        aria-describedby={`${uid}-help`}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, n - 1)}
        aria-valuenow={cur ?? Math.max(0, n - 1)}
        aria-valuetext={valueText}
        className="relative w-full cursor-crosshair select-none rounded-[4px] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]"
        style={{ height, touchAction: "pan-y", WebkitTapHighlightColor: "transparent" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={onLeave}
        onKeyDown={onKeyDown}
        onFocus={(e) => {
          if (!e.currentTarget.matches(":focus-visible")) return;
          setFocused(true);
          if (at === null && n) go(n - 1);
        }}
        onBlur={() => {
          setFocused(false);
          setFrom(null);
          go(null);
        }}
      >
        <svg aria-hidden width={width} height={height} className="absolute left-0 top-0 block overflow-visible" style={{ fontFamily: "inherit" }}>
          {(n ? view.yTicks : []).map((t, i) => (
            <g key={t}>
              <line x1={left} x2={right} y1={py(t)} y2={py(t)} stroke={LINE} shapeRendering="crispEdges" />
              <text x={left - 10} y={py(t)} dy="0.35em" textAnchor="end" fontSize="12" fill={MUTED} className="tabular-nums">
                {view.yText[i]}
              </text>
            </g>
          ))}
          {view.xTicks.map((t) => {
            const half = t.text.length * 3.3;
            const anchor = t.x + half > width ? "end" : "middle";
            return (
              <g key={t.x}>
                <line x1={t.x} x2={t.x} y1={bottom} y2={bottom + 5} stroke={MUTED} shapeRendering="crispEdges" />
                <text
                  x={anchor === "end" ? width : t.x}
                  y={bottom + 20}
                  textAnchor={anchor}
                  fontSize="12"
                  fill={t.strong ? FG : MUTED}
                  className="tabular-nums"
                >
                  {t.text}
                </text>
              </g>
            );
          })}
          {a !== null && b !== null ? (
            <rect x={px(xs[a])} width={px(xs[b]) - px(xs[a])} y={top} height={bottom - top} fill={FG} fillOpacity="0.07" />
          ) : null}
          {paths.map((p, i) => (p.area ? <path key={styled[i].id} d={p.area} fill={styled[i].color} fillOpacity="0.09" /> : null))}
          {marks.map((i) => (
            <line key={i} x1={px(xs[i])} x2={px(xs[i])} y1={top} y2={bottom} stroke={FG} strokeWidth="1" />
          ))}
          {/* First series last, so it sits on top. */}
          {styled
            .map((s, i) => (
              <g key={s.id}>
                <path
                  d={paths[i].line}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={i === 0 ? 2.25 : 1.75}
                  strokeDasharray={s.dash}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {paths[i].dots.map((d) => (
                  <circle key={d[0]} cx={d[0]} cy={d[1]} r="2.5" fill={s.color} />
                ))}
                {marks.map((m) => {
                  const v = s.values[m];
                  return v == null ? null : (
                    <circle key={m} cx={px(xs[m])} cy={py(v)} r={i === 0 ? 5 : 4} fill={i === 0 ? s.color : BG} stroke={i === 0 ? BG : s.color} strokeWidth="2" />
                  );
                })}
              </g>
            ))
            .reverse()}
          {cur !== null && comparing ? (
            <path d={`M${cx - 4},${top - 6}h8l-4,6z`} fill={FG} />
          ) : null}
          {n === 0 ? (
            <text x={(left + right) / 2} y={(top + bottom) / 2} textAnchor="middle" fontSize="14" fill={MUTED}>
              Nothing recorded yet
            </text>
          ) : null}
        </svg>
      </div>

      <p id={`${uid}-help`} className="sr-only">
        Use the arrow keys to move through the readings. Hold Shift to compare two moments, Escape to stop comparing. The
        full table follows.
      </p>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{xLabel}</th>
              {series.map((s) => (
                <th key={s.id} scope="col">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {xs.map((_, i) => (
              <tr key={i}>
                <th scope="row">{xText(i)}</th>
                {series.map((s) => (
                  <td key={s.id}>{say(s.values[i])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

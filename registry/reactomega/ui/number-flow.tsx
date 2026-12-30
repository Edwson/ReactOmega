"use client";

import { forwardRef, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface NumberFlowProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, "children" | "prefix"> {
  /** The number to show. Change it at any time, even while digits are still moving. */
  value: number;
  /** Any Intl.NumberFormat options: currency, percent, unit, compact. */
  format?: Intl.NumberFormatOptions;
  /** Locale for formatting. Fixed by default so server and client agree. @default "en-US" */
  locales?: string | string[];
  /** Which way digits roll. "auto" rolls up when the value grows and down when it falls. @default "auto" */
  trend?: "auto" | "up" | "down";
  /** Tell screen readers about changes once the value has been still for a moment. @default false */
  announce?: boolean;
  /** Text before the number. */
  prefix?: string;
  /** Text after the number. */
  suffix?: string;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

interface Part {
  key: string;
  /** 0 to 9 for digits, -1 for everything else. */
  digit: number;
  char: string;
  /** Which edge the part grows from: the outer edge of the number. */
  side: "start" | "end";
  fresh?: boolean;
  exiting?: boolean;
}

function toParts(nf: Intl.NumberFormat, glyphs: string[], value: number, prefix?: string, suffix?: string): Part[] {
  const raw = nf.formatToParts(value);
  let place = raw.reduce((n, p) => (p.type === "integer" ? n + Array.from(p.value).length : n), 0);
  let fraction = 0;
  let side: Part["side"] = "start";
  const out: Part[] = [];
  const seen: Record<string, number> = {};
  const symbol = (type: string, char: string) => {
    const id = `${type}:${char}`;
    seen[id] = (seen[id] ?? 0) + 1;
    out.push({ key: `${id}:${side}:${seen[id]}`, digit: -1, char, side });
  };
  if (prefix) symbol("prefix", prefix);
  for (const p of raw) {
    if (p.type === "integer") {
      for (const ch of Array.from(p.value)) {
        place -= 1;
        out.push({ key: `i${place}`, digit: glyphs.indexOf(ch), char: ch, side: "start" });
      }
      if (place === 0) side = "end";
    } else if (p.type === "fraction") {
      for (const ch of Array.from(p.value)) {
        out.push({ key: `f${fraction++}`, digit: glyphs.indexOf(ch), char: ch, side: "end" });
      }
    } else if (p.type === "group") {
      out.push({ key: `g${place}`, digit: -1, char: p.value, side: "start" });
    } else symbol(p.type, p.value);
  }
  if (suffix) {
    side = "end";
    symbol("suffix", suffix);
  }
  return out;
}

/** Keep parts that are on their way out next to the neighbour they used to follow. */
function merge(old: Part[], next: Part[]): Part[] {
  const known = new Set(old.map((p) => p.key));
  const wanted = new Set(next.map((p) => p.key));
  const out: Part[] = next.map((p) => (known.has(p.key) ? p : { ...p, fresh: true }));
  let after: string | null = null;
  for (const p of old) {
    if (!wanted.has(p.key)) {
      const at = after === null ? 0 : out.findIndex((o) => o.key === after) + 1;
      out.splice(at, 0, { ...p, exiting: true });
    }
    after = p.key;
  }
  return out;
}

const mod10 = (n: number) => ((n % 10) + 10) % 10;
const OMEGA = 15; // critically damped, reads as roughly 300 ms

interface Spring {
  x: number;
  v: number;
  to: number;
}
function step(s: Spring, dt: number) {
  const d = s.x - s.to;
  const c = s.v + OMEGA * d;
  const e = Math.exp(-OMEGA * dt);
  s.x = s.to + (d + c * dt) * e;
  s.v = (s.v - OMEGA * c * dt) * e;
  if (Math.abs(s.x - s.to) < 0.002 && Math.abs(s.v) < 0.02) {
    s.x = s.to;
    s.v = 0;
    return true;
  }
  return false;
}

function Slot({
  part,
  dir,
  glyphs,
  reduced,
  onGone,
}: {
  part: Part;
  dir: 1 | -1;
  glyphs: string[];
  reduced: boolean;
  onGone: (key: string) => void;
}) {
  const outer = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const reel = useRef<HTMLSpanElement>(null);
  const top = useRef<HTMLSpanElement>(null);
  const below = useRef<HTMLSpanElement>(null);
  // React writes the first glyph only. After that the spring owns the text.
  const [first] = useState(part.fresh && part.digit >= 0 ? 0 : part.digit);
  const pos = useRef<Spring>({ x: first, v: 0, to: first });
  const presence = useRef<Spring>({ x: part.fresh ? 0 : 1, v: 0, to: part.fresh ? 0 : 1 });
  const raf = useRef(0);
  const { key, digit, exiting = false, side } = part;

  const paint = useCallback(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const p = Math.max(0, Math.min(1, presence.current.x));
    if (p >= 1) {
      o.style.width = "";
      o.style.opacity = "";
      i.style.marginInlineStart = "";
    } else {
      const natural = parseFloat(getComputedStyle(i).width) || 0;
      o.style.width = `${natural * p}px`;
      o.style.opacity = String(p * p);
      i.style.marginInlineStart = side === "start" ? `${natural * (p - 1)}px` : "";
    }
    if (reel.current && top.current && below.current) {
      const x = pos.current.x;
      const whole = Math.floor(x);
      const a = glyphs[mod10(whole)];
      const b = x === whole ? "" : glyphs[mod10(whole + 1)];
      if (top.current.textContent !== a) top.current.textContent = a;
      if (below.current.textContent !== b) below.current.textContent = b;
      reel.current.style.transform = x === whole ? "" : `translateY(${-(x - whole) * 100}%)`;
    }
  }, [glyphs, side]);

  useIsoLayoutEffect(() => {
    presence.current.to = exiting ? 0 : 1;
    if (digit >= 0 && !exiting) {
      const s = pos.current;
      const delta = mod10(digit - mod10(s.to));
      s.to += dir > 0 || delta === 0 ? delta : delta - 10;
    }
    if (reduced) {
      pos.current.x = pos.current.to;
      presence.current.x = presence.current.to;
      paint();
      if (exiting) onGone(key);
      return;
    }
    paint();
    let last = 0;
    const tick = (now: number) => {
      const dt = last ? Math.min(0.032, (now - last) / 1000) : 1 / 60;
      last = now;
      const a = step(pos.current, dt);
      const b = step(presence.current, dt);
      paint();
      if (a && b) {
        if (exiting) onGone(key);
      } else raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
    // `dir` always changes together with `digit`; on its own it must not re-target.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digit, exiting, reduced, key, paint, onGone]);

  if (digit < 0) {
    return (
      <span ref={outer} className="inline-block whitespace-pre">
        <span ref={inner} className="inline-block">
          {part.char}
        </span>
      </span>
    );
  }
  return (
    <span ref={outer} className="relative inline-block whitespace-pre">
      {/* Holds width and baseline; the moving digits are laid over it. */}
      <span ref={inner} className="invisible inline-block">
        {glyphs[0]}
      </span>
      <span
        className="absolute inset-0 overflow-hidden"
        style={{
          WebkitMaskImage: "linear-gradient(transparent, #000 12%, #000 88%, transparent)",
          maskImage: "linear-gradient(transparent, #000 12%, #000 88%, transparent)",
        }}
      >
        <span ref={reel} className="absolute inset-0">
          <span ref={top} className="absolute inset-x-0 top-0 text-center">
            {glyphs[first]}
          </span>
          <span ref={below} className="absolute inset-x-0 top-full text-center" />
        </span>
      </span>
    </span>
  );
}

/**
 * NumberFlow: a number whose digits roll, each on its own, to a new value.
 * Digits are matched by place, so 999 to 1,000 turns three wheels and slides
 * one in. Screen readers get one plain number.
 */
export const NumberFlow = forwardRef<HTMLSpanElement, NumberFlowProps>(function NumberFlow(
  { value, format, locales = "en-US", trend = "auto", announce = false, prefix, suffix, className, ...rest },
  ref,
) {
  const reduced = usePrefersReducedMotion();
  const visual = useRef<HTMLSpanElement>(null);
  const formatKey = JSON.stringify([locales, format ?? null]);
  const { nf, glyphs } = useMemo(() => {
    const [l, f] = JSON.parse(formatKey) as [string | string[], Intl.NumberFormatOptions | null];
    const nf = new Intl.NumberFormat(l, f ?? undefined);
    const plain = new Intl.NumberFormat(l, {
      numberingSystem: nf.resolvedOptions().numberingSystem,
      useGrouping: false,
    } as Intl.NumberFormatOptions);
    return { nf, glyphs: Array.from({ length: 10 }, (_, n) => plain.format(n)) };
  }, [formatKey]);

  const text = `${prefix ?? ""}${nf.format(value)}${suffix ?? ""}`;
  const [shown, setShown] = useState(() => ({
    text,
    value,
    dir: 1 as 1 | -1,
    list: toParts(nf, glyphs, value, prefix, suffix),
  }));
  if (shown.text !== text) {
    const up = trend === "auto" ? value >= shown.value : trend === "up";
    setShown({ text, value, dir: up ? 1 : -1, list: merge(shown.list, toParts(nf, glyphs, value, prefix, suffix)) });
  }

  const onGone = useCallback((key: string) => {
    setShown((s) => ({ ...s, list: s.list.filter((p) => p.key !== key || !p.exiting) }));
  }, []);

  // With motion reduced the change is still marked, by a short fade in place.
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current && reduced) visual.current?.animate?.([{ opacity: 0.35 }, { opacity: 1 }], 200);
    mounted.current = true;
  }, [text, reduced]);

  const [settled, setSettled] = useState(text);
  useEffect(() => {
    if (!announce) return;
    const id = setTimeout(() => setSettled(text), 600);
    return () => clearTimeout(id);
  }, [text, announce]);

  return (
    <span ref={ref} className={cn("relative inline-block whitespace-nowrap tabular-nums", className)} {...rest}>
      <span className="sr-only" aria-live={announce ? "polite" : undefined} aria-atomic={announce || undefined}>
        {announce ? settled : text}
      </span>
      <span ref={visual} aria-hidden dir="ltr" className="inline-block select-none">
        {shown.list.map((p) => (
          <Slot key={p.key} part={p} dir={shown.dir} glyphs={glyphs} reduced={reduced} onGone={onGone} />
        ))}
      </span>
    </span>
  );
});

"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

/** Dates are plain `YYYY-MM-DD` strings, so there is no time zone to get wrong. */
export interface DateRangeValue {
  /** First day. */
  start: string | null;
  /** Last day, or the day of leaving when counting nights. */
  end: string | null;
}

export interface DateRangePreset {
  /** Button text. */
  label: string;
  /** Receives today as `YYYY-MM-DD`. */
  range: (today: string) => { start: string; end: string };
}

export interface DateRangeLabels {
  /** Name of the first field. */
  start: string;
  /** Name of the second field. */
  end: string;
  /** Placeholder of both fields. */
  empty: string;
  /** Length of the range, for example "5 nights". */
  length: (n: number) => string;
  /** Prompt before anything is picked. */
  pickStart: string;
  /** Prompt after the first day is picked. */
  pickEnd: string;
  /** Range shorter than `min`. */
  tooShort: (min: string) => string;
  /** Range longer than `max`. */
  tooLong: (max: string) => string;
  /** A day that cannot be used and has no reason of its own. */
  unavailable: string;
  /** Before `minDate` or after `maxDate`. */
  outside: string;
  /** Something is taken between the two days. */
  blocked: (reason: string, day: string) => string;
  /** Text that is not a date. */
  notADate: (text: string) => string;
  /** End typed before the start. */
  order: string;
  /** Previous month button. */
  previous: string;
  /** Next month button. */
  next: string;
  /** Empties both fields. */
  clear: string;
}

export interface DateRangeProps {
  /** The range (controlled). */
  value?: DateRangeValue;
  /** Initial range (uncontrolled). */
  defaultValue?: DateRangeValue;
  /** Called when either day changes. `end` is `null` while the person is still choosing. */
  onValueChange?: (value: DateRangeValue) => void;
  /**
   * Count nights (the last day is the day of leaving) or whole days (both ends included).
   * @default "nights"
   */
  unit?: "nights" | "days";
  /**
   * Shortest range.
   * @default 1
   */
  min?: number;
  /** Longest range. */
  max?: number;
  /** First day that can be used. */
  minDate?: string;
  /** Last day that can be used. */
  maxDate?: string;
  /** Return a reason when a day (or its night) is taken, or `true` without one. */
  unavailable?: (date: string) => string | boolean | null | undefined;
  /** Shortcuts under the calendar. */
  presets?: DateRangePreset[];
  /**
   * Show the calendar in place instead of in a popover.
   * @default false
   */
  inline?: boolean;
  /**
   * BCP 47 tag for month names, field order and the first day of the week.
   * @default "en-GB"
   */
  locale?: string;
  /** Month to show first, as `YYYY-MM`. Defaults to the value, then today. */
  defaultMonth?: string;
  /** Replace any of the texts. */
  labels?: Partial<DateRangeLabels>;
  /** Posts as `<name>-start` and `<name>-end`. */
  name?: string;
  /**
   * Disable the control.
   * @default false
   */
  disabled?: boolean;
  /** Extra class names for the wrapper. */
  className?: string;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/* --------------------------------------------------------------------- dates */
// Inside, a day is a whole number of days since 1970, which makes the arithmetic plain.

const DAY = 864e5;
const make = (y: number, m: number, d: number): number | null => {
  const t = new Date(Date.UTC(y, m, d));
  return t.getUTCMonth() === m && t.getUTCDate() === d ? Math.round(t.getTime() / DAY) : null;
};
const read = (s: string | null | undefined): number | null => {
  const m = s ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(s) : null;
  return m ? make(+m[1], +m[2] - 1, +m[3]) : null;
};
const at = (n: number) => new Date(n * DAY);
const write = (n: number) => at(n).toISOString().slice(0, 10);
const monthOf = (n: number) => at(n).getUTCFullYear() * 12 + at(n).getUTCMonth();
const firstOf = (month: number) => Math.round(Date.UTC(Math.floor(month / 12), month % 12, 1) / DAY);
const weekday = (n: number) => at(n).getUTCDay();

/** First day of the week by region (CLDR). A table, because not every browser exposes it. */
function weekStart(locale: string) {
  let region = "001";
  try {
    region = new Intl.Locale(locale).maximize().region ?? region;
  } catch {
    /* Unknown tag: Monday. */
  }
  if (/^(AE|AF|BH|DJ|DZ|EG|IQ|IR|JO|KW|LY|OM|QA|SD|SY)$/.test(region)) return 6;
  if (
    /^(AG|AS|BD|BR|BS|BT|BW|BZ|CA|CO|DM|DO|ET|GT|GU|HK|HN|ID|IL|IN|JM|JP|KE|KH|KR|LA|MH|MM|MO|MT|MX|MZ|NI|NP|PA|PE|PH|PK|PR|PT|PY|SA|SG|SV|TH|TT|TW|UM|US|VE|VI|WS|YE|ZA|ZW)$/.test(
      region,
    )
  )
    return 0;
  return 1;
}

const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f.,]/g, "")
    .toLowerCase()
    .trim();

/** Read a date the way people write them: "9 jan", "Jan 9 2027", "9/1", "fri", "tomorrow", "5 nights". */
function parse(text: string, locale: string, today: number, from: number, isEnd: boolean): number | null {
  const raw = text.normalize("NFKC").trim().toLowerCase();
  if (!raw) return null;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(raw);
  if (iso) return make(+iso[1], +iso[2] - 1, +iso[3]);

  const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const p = plain(raw);
  if (p === "today" || p === plain(rel.format(0, "day"))) return today;
  if (p === "tomorrow" || p === plain(rel.format(1, "day"))) return today + 1;
  const more = /^\+?\s*(\d{1,3})\s*(n|d|w|nights?|days?|weeks?)?$/.exec(raw);
  if (more && isEnd && (raw.startsWith("+") || more[2]))
    return from + +more[1] * (more[2]?.startsWith("w") ? 7 : 1);

  const names = (o: Intl.DateTimeFormatOptions, count: number, day: (i: number) => number) => {
    const f = new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" });
    return Array.from({ length: count }, (_, i) =>
      plain(f.formatToParts(at(day(i))).find((x) => x.type === (o.weekday ? "weekday" : "month"))?.value ?? ""),
    );
  };
  const sunday = 3; // 4 January 1970
  const week = [names({ weekday: "long" }, 7, (i) => sunday + i), names({ weekday: "short" }, 7, (i) => sunday + i)];
  const inYear = (i: number) => firstOf(2024 * 12 + i);
  const months = [
    names({ month: "long", day: "numeric" }, 12, inYear),
    names({ month: "short", day: "numeric" }, 12, inYear),
  ];

  const words = plain(raw.replace(/(\d)\./g, "$1 ")).split(/[\s\-/,]+/);
  const find = (table: string[][], w: string, least: number) => {
    if (w.length < least || /^\d/.test(w)) return -1;
    for (const t of table) {
      const exact = t.indexOf(w);
      if (exact >= 0) return exact;
      const near = t.map((x, i) => (x.startsWith(w) ? i : -1)).filter((i) => i >= 0);
      if (near.length === 1) return near[0];
    }
    return -1;
  };

  let month = -1;
  let day = -1;
  let year = -1;
  let dow = -1;
  const nums: number[] = [];
  for (const w of words) {
    const number = /^(\d{1,4})(st|nd|rd|th|er|º|ª)?$/.exec(w);
    if (number) {
      nums.push(+number[1]);
      continue;
    }
    const m = find(months, w, 3);
    if (m >= 0) {
      month = m;
      continue;
    }
    const d = find(week, w, 2);
    if (d >= 0) dow = d;
  }
  if (!nums.length) {
    if (dow < 0 || month >= 0) return null;
    // "fri" is the next Friday, never the same day for the end.
    let n = from + (isEnd ? 1 : 0);
    while (weekday(n) !== dow) n++;
    return n;
  }

  if (month >= 0) {
    [day, year = -1] = nums[0] > 31 ? [nums[1], nums[0]] : nums;
  } else {
    let found = nums;
    // 9月12日, 9.12. and 09122027 all come down to a list of numbers.
    const solid = /^(\d{2})(\d{2})(\d{4})$/.exec(raw);
    if (solid) found = solid.slice(1).map(Number);
    else {
      const loose = raw.match(/\d+/g);
      if (loose && loose.length > nums.length) found = loose.map(Number);
    }
    if (found[0] > 999) [year, month, day] = [found[0], (found[1] ?? 0) - 1, found[2] ?? -1];
    else if (found.length === 1) {
      const d = found[0];
      for (let k = 0; k < 3; k++) {
        const m = monthOf(from) + k;
        const n = make(Math.floor(m / 12), m % 12, d);
        if (n !== null && n >= from + (isEnd ? 1 : 0)) return n;
      }
      return null;
    } else {
      const order = new Intl.DateTimeFormat(locale, { timeZone: "UTC" })
        .formatToParts(at(0))
        .map((x) => x.type)
        .filter((t) => t === "day" || t === "month");
      [day, month] = order[0] === "month" ? [found[1], found[0] - 1] : [found[0], found[1] - 1];
      if (month > 11 && day <= 12) [day, month] = [month + 1, day - 1];
      year = found[2] ?? -1;
    }
  }
  if (day === undefined || day < 1 || month < 0) return null;
  if (year >= 0 && year < 100) year += 2000;
  if (year > 0) return make(year, month, day);
  // No year typed: the next time that date comes round.
  const y = at(from).getUTCFullYear();
  for (let k = 0; k < 5; k++) {
    const n = make(y + k, month, day);
    if (n !== null && n >= from) return n;
  }
  return null;
}

const ENGLISH: DateRangeLabels = {
  start: "Arrive",
  end: "Leave",
  empty: "Add a date",
  length: (n) => `${n} ${n === 1 ? "night" : "nights"}`,
  pickStart: "Choose the day you arrive",
  pickEnd: "Now choose the day you leave",
  tooShort: (min) => `The shortest stay is ${min}`,
  tooLong: (max) => `The longest stay is ${max}`,
  unavailable: "Not available",
  outside: "Not open for booking",
  blocked: (reason, day) => `${reason} from ${day}`,
  notADate: (text) => `“${text}” is not a date we can read. Try “9 Jan”.`,
  order: "The last day has to come after the first",
  previous: "Previous month",
  next: "Next month",
  clear: "Clear",
};

type End = "start" | "end";
interface Pair {
  start: number | null;
  end: number | null;
}

/**
 * DateRange: two dates by pointer, keyboard or typing. Says how long the range is, and says
 * why whenever a day cannot be used.
 */
export const DateRange = forwardRef<HTMLDivElement, DateRangeProps>(function DateRange(
  {
    value,
    defaultValue,
    onValueChange,
    unit = "nights",
    min = 1,
    max,
    minDate,
    maxDate,
    unavailable,
    presets,
    inline = false,
    locale = "en-GB",
    defaultMonth,
    labels,
    name,
    disabled = false,
    className,
  },
  ref,
) {
  const reduced = usePrefersReducedMotion();
  const uid = useId();
  const L = useMemo<DateRangeLabels>(
    () => ({
      ...ENGLISH,
      ...(unit === "days"
        ? {
            start: "From",
            end: "To",
            length: (n: number) => `${n} ${n === 1 ? "day" : "days"}`,
            pickStart: "Choose the first day",
            pickEnd: "Now choose the last day",
            tooShort: (m: string) => `The shortest range is ${m}`,
            tooLong: (m: string) => `The longest range is ${m}`,
            blocked: (reason: string, day: string) => `${reason} from ${day}`,
          }
        : null),
      ...labels,
    }),
    [labels, unit],
  );

  const [inner, setInner] = useState<DateRangeValue>(defaultValue ?? { start: null, end: null });
  const given = value ?? inner;
  const start = read(given.start);
  const end = read(given.end);
  const lo = read(minDate);
  const hi = read(maxDate);

  // Today is only known in the browser; the server draws the same thing without it.
  const [today, setToday] = useState<number | null>(null);
  useEffect(() => {
    const d = new Date();
    setToday(make(d.getFullYear(), d.getMonth(), d.getDate()));
  }, []);

  const [picking, setPicking] = useState<End>(start !== null && end === null ? "end" : "start");
  const [hover, setHover] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ which: End; text: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [two, setTwo] = useState<boolean | null>(null);
  const [coarse, setCoarse] = useState(false);
  const [say, setSay] = useState("");

  const anchorMonth = (() => {
    const m = defaultMonth ? /^(\d{4})-(\d\d)$/.exec(defaultMonth) : null;
    if (m) return +m[1] * 12 + +m[2] - 1;
    const n = start ?? (lo !== null && today !== null ? Math.max(lo, today) : (today ?? lo));
    return n === null ? null : monthOf(n);
  })();
  const [viewState, setView] = useState<number | null>(null);
  const view = viewState ?? anchorMonth;
  const [focusDay, setFocusDay] = useState<number | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const calRef = useRef<HTMLDivElement>(null);
  const monthsRef = useRef<HTMLDivElement>(null);
  const inputs = useRef<Record<End, HTMLInputElement | null>>({ start: null, end: null });
  useImperativeHandle(ref, () => rootRef.current as HTMLDivElement);

  /* ------------------------------------------------------------------- words */

  const f = useMemo(() => {
    const make = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" });
    return {
      field: make({ weekday: "short", day: "numeric", month: "short" }),
      fieldYear: make({ weekday: "short", day: "numeric", month: "short", year: "numeric" }),
      full: make({ weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      short: make({ day: "numeric", month: "long" }),
      month: make({ month: "long", year: "numeric" }),
      day: make({ day: "numeric" }),
      narrow: make({ weekday: "narrow" }),
      two: make({ weekday: "short" }),
      long: make({ weekday: "long" }),
      digits: new Intl.NumberFormat(locale, { useGrouping: false }),
    };
  }, [locale]);
  // The year is only worth its width when the date is not the obvious one.
  const inField = (n: number | null) =>
    n === null
      ? ""
      : (today === null || (n - today > -60 && n - today < 300) ? f.field : f.fieldYear).format(at(n));
  const span = (a: number, b: number) => (unit === "nights" ? b - a : b - a + 1);
  const describe = (a: number, b: number) => {
    const text = f.field.formatRange ? f.field.formatRange(at(a), at(b)) : `${f.field.format(at(a))} – ${f.field.format(at(b))}`;
    return text.replace(/\u2009/g, " ");
  };

  /* ------------------------------------------------------------------- rules */

  const taken = useCallback(
    (n: number): string | null => {
      const r = unavailable?.(write(n));
      return r ? (typeof r === "string" ? r : L.unavailable) : null;
    },
    [unavailable, L],
  );
  const outside = (n: number) => (lo !== null && n < lo) || (hi !== null && n > hi);

  /** Why this pair cannot be used, or null. */
  const whyNot = (a: number, b: number): string | null => {
    if (unit === "nights" ? b <= a : b < a) return L.order;
    if (outside(a) || outside(b)) return L.outside;
    const last = unit === "nights" ? b - 1 : b;
    for (let n = a; n <= last; n++) {
      const r = taken(n);
      if (r) return n === a ? r : L.blocked(r, f.short.format(at(n)));
    }
    if (span(a, b) < min) return L.tooShort(L.length(min));
    if (max !== undefined && span(a, b) > max) return L.tooLong(L.length(max));
    return null;
  };
  /** Why a range cannot begin here, looking ahead far enough for the shortest one. */
  const whyNotStart = (n: number): string | null => {
    if (outside(n)) return L.outside;
    const r = taken(n);
    if (r) return r;
    return whyNot(n, unit === "nights" ? n + min : n + min - 1) ? L.tooShort(L.length(min)) : null;
  };
  /** What a click on this day would do now. */
  const intent = (n: number): { as: End; no: string | null } => {
    if (picking === "end" && start !== null && (unit === "nights" ? n > start : n >= start)) return { as: "end", no: whyNot(start, n) };
    return { as: "start", no: whyNotStart(n) };
  };

  /* ----------------------------------------------------------------- setting */

  const emit = (p: Pair) => {
    const v = { start: p.start === null ? null : write(p.start), end: p.end === null ? null : write(p.end) };
    if (value === undefined) setInner(v);
    onValueChange?.(v);
  };

  const showDay = (n: number) => {
    if (view === null) return;
    const m = monthOf(n);
    const last = view + (two === false ? 0 : 1);
    if (m < view) setView(m);
    else if (m > last) setView(two === false ? m : m - 1);
  };

  const finish = (a: number, b: number) => {
    emit({ start: a, end: b });
    setPicking("start");
    setProblem(null);
    setSay(`${L.length(span(a, b))}, ${describe(a, b)}`);
  };
  const begin = (n: number, keepEnd: boolean) => {
    const e = keepEnd && end !== null && whyNot(n, end) === null ? end : null;
    if (e !== null) return finish(n, e);
    emit({ start: n, end: null });
    setPicking("end");
    setProblem(null);
    setSay(`${L.start} ${f.full.format(at(n))}. ${L.pickEnd}`);
  };

  const pick = (n: number) => {
    const { as, no } = intent(n);
    setFocusDay(n);
    if (no) {
      setProblem(no);
      setSay(no);
      return;
    }
    if (as === "start") return begin(n, false);
    finish(start!, n);
    if (!inline) {
      setOpen(false);
      inputs.current.end?.focus({ preventScroll: true });
    }
  };

  const commitText = (which: End) => {
    if (!draft || draft.which !== which) return true;
    const text = draft.text.trim();
    setDraft(null);
    if (!text) {
      emit(which === "start" ? { start: null, end } : { start, end: null });
      setProblem(null);
      return true;
    }
    const base = Math.max(today ?? 0, lo ?? 0);
    const n = parse(text, locale, today ?? 0, which === "end" && start !== null ? start : base, which === "end");
    const fail = (why: string) => {
      setProblem(why);
      setSay(why);
      setDraft({ which, text });
      return false;
    };
    if (n === null) return fail(L.notADate(text));
    showDay(n);
    if (which === "start") {
      const no = whyNotStart(n);
      if (no) return fail(no);
      begin(n, true);
      return true;
    }
    if (start === null) {
      if (outside(n)) return fail(L.outside);
      emit({ start: null, end: n });
      setPicking("start");
      setProblem(null);
      return true;
    }
    const no = whyNot(start, n);
    if (no) return fail(no);
    finish(start, n);
    return true;
  };

  /* ------------------------------------------------------------ environment */

  useEffect(() => {
    const mq = window.matchMedia?.("(pointer: coarse)");
    setCoarse(!!mq?.matches);
  }, []);

  useIsoLayoutEffect(() => {
    if (!inline) {
      const g = () => setTwo(document.documentElement.clientWidth >= 640);
      g();
      window.addEventListener("resize", g);
      return () => window.removeEventListener("resize", g);
    }
    const el = rootRef.current;
    if (!el) return;
    const g = () => setTwo(el.clientWidth >= 520);
    g();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(g);
    ro.observe(el);
    return () => ro.disconnect();
  }, [inline]);

  /* ---------------------------------------------------------------- popover */

  const place = useCallback((first = false) => {
    const a = fieldsRef.current;
    const p = popRef.current;
    if (!a || !p) return;
    const r = a.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const h = p.offsetHeight;
    const w = p.offsetWidth;
    const below = vh - r.bottom - 14;
    const above = r.top - 14;
    if (first || !p.dataset.side) p.dataset.side = below >= h || below >= above ? "below" : "above";
    const up = p.dataset.side === "above";
    // Never off screen: when neither side has room, slide over the field instead.
    const y = up ? r.top - 6 - h : r.bottom + 6;
    p.style.top = `${Math.max(8, Math.min(y, vh - h - 8))}px`;
    const rtl = getComputedStyle(a).direction === "rtl";
    p.style.left = `${Math.max(8, Math.min(rtl ? r.right - w : r.left, vw - w - 8))}px`;
  }, []);

  useEffect(() => {
    if (open) return setShown(true);
    if (!shown) return;
    const a = popRef.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 1 : 110, fill: "forwards" });
    if (!a) return setShown(false);
    a.onfinish = () => setShown(false);
    return () => a.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useIsoLayoutEffect(() => {
    const p = popRef.current as (HTMLDivElement & { showPopover?: () => void }) | null;
    if (!shown || !p) return;
    try {
      if (p.showPopover && !p.matches(":popover-open")) p.showPopover();
    } catch {
      /* Falls back to a fixed layer. */
    }
    place(true);
    const from = p.dataset.side === "above" ? 6 : -6;
    p.animate?.(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: `translateY(${from}px)` }, { opacity: 1, transform: "none" }],
      { duration: 170, easing: "cubic-bezier(0.2,0.8,0.3,1)" },
    );
    let raf = 0;
    const g = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => place());
    };
    window.addEventListener("scroll", g, true);
    window.addEventListener("resize", g);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", g, true);
      window.removeEventListener("resize", g);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  useIsoLayoutEffect(() => {
    if (shown) place();
  }, [shown, two, place]);

  useEffect(() => {
    if (!open) return;
    const g = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", g, true);
    return () => document.removeEventListener("pointerdown", g, true);
  }, [open]);

  /* ---------------------------------------------------------------- calendar */

  const pages = view === null ? [] : two === false ? [view] : [view, view + 1];
  const lowMonth = lo === null ? -Infinity : monthOf(lo);
  const highMonth = hi === null ? Infinity : monthOf(hi);

  const prevView = useRef<number | null>(null);
  useIsoLayoutEffect(() => {
    const before = prevView.current;
    prevView.current = view;
    if (before === null || view === null || before === view || reduced) return;
    const rtl = rootRef.current && getComputedStyle(rootRef.current).direction === "rtl" ? -1 : 1;
    const x = (view > before ? 22 : -22) * rtl;
    monthsRef.current?.animate?.(
      [{ opacity: 0.15, transform: `translateX(${x}px)` }, { opacity: 1, transform: "none" }],
      { duration: 210, easing: "cubic-bezier(0.2,0.8,0.3,1)" },
    );
  }, [view, reduced]);

  const shownStart = view === null ? 0 : firstOf(view);
  const shownEnd = view === null ? 0 : firstOf(view + pages.length) - 1;
  const inView = (n: number | null): n is number => n !== null && n >= shownStart && n <= shownEnd;
  const tabDay = inView(focusDay) ? focusDay : inView(start) ? start : inView(today) ? today : shownStart;

  const wantFocus = useRef(false);
  useIsoLayoutEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    calRef.current?.querySelector<HTMLElement>(`[data-day="${focusDay}"]`)?.focus({ preventScroll: true });
  });
  const goTo = (n: number) => {
    const d = Math.min(hi ?? Infinity, Math.max(lo ?? -Infinity, n));
    wantFocus.current = true;
    setFocusDay(d);
    setHover(d);
    setProblem(null);
    showDay(d);
  };
  const turn = (by: number) => {
    if (view === null) return;
    setView(view + by);
    setHover(null);
  };

  const first = weekStart(locale);
  const onGridKey = (e: KeyboardEvent<HTMLElement>, n: number) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const month = (by: number) => {
      const m = monthOf(n) + by;
      const last = firstOf(m + 1) - firstOf(m);
      return firstOf(m) + Math.min(at(n).getUTCDate(), last) - 1;
    };
    const col = (weekday(n) - first + 7) % 7;
    const to: Record<string, () => number> = {
      ArrowRight: () => n + (rtl ? -1 : 1),
      ArrowLeft: () => n + (rtl ? 1 : -1),
      ArrowDown: () => n + 7,
      ArrowUp: () => n - 7,
      Home: () => n - col,
      End: () => n + 6 - col,
      PageDown: () => month(e.shiftKey ? 12 : 1),
      PageUp: () => month(e.shiftKey ? -12 : -1),
    };
    if (to[e.key]) {
      e.preventDefault();
      goTo(to[e.key]());
    } else if (e.key === "Escape" && picking === "end" && start !== null && end === null) {
      e.preventDefault();
      e.stopPropagation();
      emit({ start: null, end: null });
      setPicking("start");
      setProblem(null);
      setSay(L.pickStart);
    }
  };

  // The band runs to the day under the pointer while the second day is still open.
  const guess =
    picking === "end" && start !== null && end === null && hover !== null && intent(hover).as === "end" && !intent(hover).no
      ? hover
      : null;
  const bandEnd = end ?? guess;

  const reason = hover !== null ? intent(hover).no : null;
  const line = problem
    ? { text: problem, bad: true }
    : reason
      ? { text: reason, bad: false }
      : start !== null && bandEnd !== null && bandEnd >= start
        ? { strong: L.length(span(start, bandEnd)), text: describe(start, bandEnd), bad: false }
        : { text: start === null ? L.pickStart : L.pickEnd, bad: false };

  const cellH = coarse ? 40 : 34;
  const ring = "focus-visible:[outline:2px_solid_var(--ro-fg,#16181a)] focus-visible:[outline-offset:2px]";
  const quiet = cn(
    "cursor-pointer rounded-[8px] text-[13.5px] font-medium text-[var(--ro-fg,#16181a)] transition-[background-color] duration-100 hover:bg-[var(--ro-sunken,#f1f2f3)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40",
    ring,
  );

  const monthGrid = (m: number, i: number) => {
    const from = firstOf(m);
    const days = firstOf(m + 1) - from;
    const pad = (weekday(from) - first + 7) % 7;
    const titleId = `${uid}m${i}`;
    return (
      <div key={i} className={cn("min-w-0 flex-1", i === 1 && two === null && "hidden sm:block")}>
        <div id={titleId} className="flex h-9 items-center justify-center text-[14.5px] font-semibold first-letter:uppercase">
          {f.month.format(at(from))}
        </div>
        <div role="grid" aria-labelledby={titleId}>
          <div role="row" className="grid grid-cols-7">
            {Array.from({ length: 7 }, (_, d) => {
              const n = 3 + ((first + d) % 7);
              return (
                <span key={d} role="columnheader" className="relative grid h-6 place-items-center text-[12px] text-[var(--ro-muted,#62676d)]">
                  <span aria-hidden>{f.narrow.format(at(n))}</span>
                  <span className="sr-only">{f.long.format(at(n))}</span>
                </span>
              );
            })}
          </div>
          {Array.from({ length: 6 }, (_, w) => {
            const rowFrom = Math.max(from, from - pad + w * 7);
            const rowTo = Math.min(from + days - 1, from - pad + w * 7 + 6);
            const used = rowTo >= rowFrom;
            // One band per week, cut to size, so it grows and shrinks instead of blinking.
            const a = start !== null && bandEnd !== null ? Math.max(start, rowFrom) : 1;
            const b = start !== null && bandEnd !== null ? Math.min(bandEnd, rowTo) : 0;
            const has = used && b >= a;
            const colOf = (n: number) => n - (from - pad + w * 7);
            const late = start !== null && bandEnd !== null && rowFrom > bandEnd;
            const cut = has ? [colOf(a) / 7, 1 - (colOf(b) + 1) / 7] : late ? [0, 1] : start !== null && rowTo < start ? [1, 0] : [0, 1];
            const startsHere = has && a === start;
            const endsHere = has && b === bandEnd;
            const [rs, re] = [startsHere ? 8 : 3, endsHere ? 8 : 3];
            const pc = (x: number) => `${(x * 100).toFixed(3)}%`;
            return (
              <div key={w} role={used ? "row" : "presentation"} className="relative grid grid-cols-7" style={{ height: cellH }}>
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute inset-x-0 inset-y-px bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_10%,transparent)] rtl:hidden",
                    has ? "opacity-100" : "opacity-0",
                    guess !== null && "bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_7%,transparent)]",
                  )}
                  style={{
                    clipPath: `inset(0 ${pc(cut[1])} 0 ${pc(cut[0])} round ${rs}px ${re}px ${re}px ${rs}px)`,
                    transition: reduced ? "none" : "clip-path 150ms cubic-bezier(0.2,0.8,0.3,1), opacity 80ms linear",
                  }}
                />
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute inset-x-0 inset-y-px hidden bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_10%,transparent)] rtl:block",
                    has ? "opacity-100" : "opacity-0",
                  )}
                  style={{ clipPath: `inset(0 ${pc(cut[0])} 0 ${pc(cut[1])} round ${re}px ${rs}px ${rs}px ${re}px)` }}
                />
                {Array.from({ length: 7 }, (_, c) => {
                  const n = from - pad + w * 7 + c;
                  if (n < from || n >= from + days) return <span key={c} role={used ? "gridcell" : undefined} />;
                  const isStart = n === start;
                  const isEnd = n === end;
                  const inside = start !== null && end !== null && n >= start && n <= end;
                  const closed = outside(n);
                  const why = isStart || isEnd ? null : intent(n).no;
                  const covered = guess !== null && start !== null && n > start && n < guess;
                  const gone = !closed && taken(n);
                  return (
                    <span key={c} role="gridcell" aria-selected={isStart || isEnd || inside} className="relative">
                      <button
                        type="button"
                        data-day={n}
                        tabIndex={n === tabDay ? 0 : -1}
                        disabled={disabled}
                        aria-disabled={!!why || undefined}
                        aria-current={n === today ? "date" : undefined}
                        aria-label={[f.full.format(at(n)), isStart ? L.start : isEnd ? L.end : null, why].filter(Boolean).join(", ")}
                        onClick={() => pick(n)}
                        onPointerEnter={(e) => {
                          if (e.pointerType === "touch") return;
                          setHover(n);
                          setProblem(null);
                        }}
                        onFocus={(e) => {
                          setFocusDay(n);
                          if (e.currentTarget.matches(":focus-visible")) setHover(n);
                        }}
                        onKeyDown={(e) => onGridKey(e, n)}
                        className={cn(
                          "absolute inset-px z-[1] grid cursor-pointer place-items-center rounded-[8px] text-[14px] tabular-nums",
                          "focus-visible:z-[2] focus-visible:[outline:2px_solid_var(--ro-fg,#16181a)] focus-visible:[outline-offset:1px]",
                          isStart || isEnd
                            ? "bg-[var(--ro-accent,#16181a)] font-semibold text-[var(--ro-accent-fg,#ffffff)] shadow-[0_1px_2px_rgba(0,0,0,0.25)]"
                            : why && !covered
                              ? "cursor-not-allowed text-[color:color-mix(in_srgb,var(--ro-muted,#62676d)_62%,transparent)]"
                              : "hover:shadow-[inset_0_0_0_1.5px_var(--ro-fg,#16181a)] active:bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_16%,transparent)]",
                          n === guess && "shadow-[inset_0_0_0_1.5px_var(--ro-fg,#16181a)]",
                        )}
                      >
                        <span className={gone && why ? "line-through decoration-1" : undefined}>
                          {f.digits.format(at(n).getUTCDate())}
                        </span>
                        {n === today ? (
                          <span aria-hidden className="absolute bottom-[4px] left-1/2 h-[2px] w-[10px] -translate-x-1/2 rounded-[1px] bg-current" />
                        ) : null}
                      </button>
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const arrow = (by: 1 | -1) => (
    <button
      type="button"
      aria-label={by < 0 ? L.previous : L.next}
      disabled={disabled || view === null || (by < 0 ? view <= lowMonth : view + pages.length - 1 >= highMonth)}
      onClick={() => turn(by)}
      className={cn(quiet, "absolute top-0 z-[2] grid h-9 w-9 place-items-center [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10", by < 0 ? "[inset-inline-start:0]" : "[inset-inline-end:0]")}
    >
      <svg aria-hidden viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="rtl:-scale-x-100">
        <path d={by < 0 ? "M10 3.5L5.5 8l4.5 4.5" : "M6 3.5L10.5 8 6 12.5"} />
      </svg>
    </button>
  );

  const calendar = (
    <div
      ref={calRef}
      onPointerLeave={() => setHover(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setHover(null);
      }}
    >
      <div className="relative overflow-x-clip">
        {arrow(-1)}
        {arrow(1)}
        <div ref={monthsRef} className={cn("flex gap-7", view === null && "invisible")}>
          {(pages.length ? pages : [24000, 24001]).map(monthGrid)}
        </div>
      </div>
      <div className="mt-2 flex min-h-[40px] flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className={cn("min-w-0 flex-1 basis-[190px] text-[14px] leading-5 text-[var(--ro-muted,#62676d)]", line.bad && "text-[var(--ro-bad,#c2281d)]")}>
          {"strong" in line && line.strong ? (
            <span className="me-2 font-semibold tabular-nums text-[var(--ro-fg,#16181a)]">{line.strong}</span>
          ) : null}
          <span className="tabular-nums">{line.text}</span>
        </p>
        <div className="-mx-2 flex flex-wrap items-center">
          {presets?.map((p) => (
            <button
              key={p.label}
              type="button"
              disabled={disabled || today === null}
              onClick={() => {
                const r = p.range(write(today!));
                const [a, b] = [read(r.start), read(r.end)];
                if (a === null || b === null) return;
                setDraft(null);
                setHover(null);
                showDay(b);
                showDay(a);
                const no = whyNotStart(a) ?? whyNot(a, b);
                if (no) {
                  setProblem(no);
                  setSay(no);
                } else finish(a, b);
              }}
              className={cn(quiet, "h-9 px-2.5 [@media(pointer:coarse)]:h-10")}
            >
              {p.label}
            </button>
          ))}
          {start !== null || end !== null ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                emit({ start: null, end: null });
                setDraft(null);
                setPicking("start");
                setProblem(null);
                setHover(null);
                setSay(L.pickStart);
                inputs.current.start?.focus({ preventScroll: true });
              }}
              className={cn(quiet, "h-9 px-2.5 text-[var(--ro-muted,#62676d)] hover:text-[var(--ro-fg,#16181a)] [@media(pointer:coarse)]:h-10")}
            >
              {L.clear}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  const field = (which: End) => {
    const n = which === "start" ? start : end;
    const wrong = !!problem && draft?.which === which;
    return (
      <label
        className="relative flex min-w-0 flex-1 cursor-text flex-col justify-center px-3.5"
        onClick={() => {
          setPicking(which === "end" && start === null ? "start" : which);
          if (!inline && !disabled) setOpen(true);
        }}
      >
        <span className="text-[12.5px] leading-4 text-[var(--ro-muted,#62676d)]">{which === "start" ? L.start : L.end}</span>
        <input
          ref={(el) => {
            inputs.current[which] = el;
          }}
          type="text"
          autoComplete="off"
          spellCheck={false}
          // A tap opens the calendar; the on-screen keyboard would only cover it.
          inputMode={coarse ? "none" : undefined}
          disabled={disabled}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? `${uid}why` : undefined}
          value={draft?.which === which ? draft.text : inField(n)}
          placeholder={L.empty}
          onChange={(e) => {
            setProblem(null);
            setDraft({ which, text: e.target.value });
          }}
          onFocus={(e) => {
            setPicking(which === "end" && start === null ? "start" : which);
            e.currentTarget.select();
          }}
          onBlur={() => commitText(which)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              if (!draft) return;
              e.preventDefault();
              if (commitText(which) && which === "start") {
                inputs.current.end?.focus();
                setPicking("end");
              }
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              commitText(which);
              if (!inline) setOpen(true);
              const n2 = which === "end" ? (end ?? start) : start;
              goTo(n2 ?? Math.max(today ?? 0, lo ?? 0));
            } else if (e.key === "Escape" && draft) {
              e.preventDefault();
              e.stopPropagation();
              setDraft(null);
              setProblem(null);
            }
          }}
          className="selection:bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_20%,transparent)] w-full truncate bg-transparent p-0 text-[15px] font-medium leading-6 tabular-nums [outline:none] placeholder:font-normal placeholder:text-[var(--ro-muted,#62676d)] disabled:cursor-not-allowed [@media(pointer:coarse)]:text-[16px]"
        />
      </label>
    );
  };

  return (
    <div
      ref={rootRef}
      className={cn("relative w-full text-[var(--ro-fg,#16181a)]", disabled && "opacity-50", className)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
          inputs.current[picking]?.focus({ preventScroll: true });
        }
      }}
      onBlur={(e) => {
        const to = e.relatedTarget as Node | null;
        if (open && to && !e.currentTarget.contains(to)) setOpen(false);
      }}
    >
      <div
        ref={fieldsRef}
        role="group"
        className={cn(
          "relative flex h-[54px] overflow-hidden rounded-[var(--ro-radius,10px)] bg-[var(--ro-bg,#ffffff)]",
          "[--edge:color-mix(in_srgb,var(--ro-fg,#16181a)_50%,var(--ro-bg,#ffffff))] shadow-[inset_0_0_0_1px_var(--edge),inset_0_2px_2px_-1px_rgba(0,0,0,0.08)]",
          !disabled && "hover:[--edge:color-mix(in_srgb,var(--ro-fg,#16181a)_72%,var(--ro-bg,#ffffff))]",
          problem && draft && "[--edge:var(--ro-bad,#c2281d)] hover:[--edge:var(--ro-bad,#c2281d)]",
          "[&:has(input:focus-visible)]:[outline:2px_solid_var(--ro-fg,#16181a)] [&:has(input:focus-visible)]:[outline-offset:2px]",
        )}
      >
        {field("start")}
        <span aria-hidden className="my-3 w-px shrink-0 bg-[var(--ro-line,#d9dcdf)]" />
        {field("end")}
        {/* Which end the next click sets. */}
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute bottom-0 h-[3px] w-1/2 [--way:1] [inset-inline-start:0] rtl:[--way:-1] bg-[var(--ro-fg,#16181a)]",
            inline ? (start !== null && end !== null && picking === "start" ? "opacity-0" : "opacity-100") : open ? "opacity-100" : "opacity-0",
          )}
          style={{
            transform: picking === "end" ? "translateX(calc(var(--way) * 100%))" : "none",
            transition: reduced ? "none" : "transform 220ms cubic-bezier(0.2,0.8,0.3,1), opacity 120ms linear",
          }}
        />
      </div>

      {inline ? (
        <div className="mt-2.5">{calendar}</div>
      ) : shown ? (
        <div
          ref={popRef}
          role="dialog"
          aria-label={`${L.start}, ${L.end}`}
          {...({ popover: "manual" } as object)}
          onMouseDown={(e) => {
            // Clicking the calendar leaves focus where it is.
            if (!(e.target as HTMLElement).closest("button")) e.preventDefault();
          }}
          className={cn(
            "fixed inset-auto z-50 m-0 max-h-[calc(100dvh-16px)] overflow-y-auto rounded-[13px] border-0 bg-[var(--ro-surface,#ffffff)] p-3.5 text-[var(--ro-fg,#16181a)]",
            two ? "w-[588px]" : "w-[min(340px,calc(100vw-16px))]",
            "shadow-[0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_13%,transparent),0_2px_4px_-1px_rgba(0,0,0,0.1),0_18px_36px_-12px_rgba(0,0,0,0.3)]",
          )}
        >
          {calendar}
        </div>
      ) : null}

      {!inline && !open && problem ? (
        <p className="mt-1.5 text-[13.5px] text-[var(--ro-bad,#c2281d)]">{problem}</p>
      ) : null}
      <span id={`${uid}why`} className="sr-only">
        {problem}
      </span>
      <span role="status" className="sr-only">
        {say}
      </span>
      {name ? (
        <>
          <input type="hidden" name={`${name}-start`} value={given.start ?? ""} disabled={disabled} />
          <input type="hidden" name={`${name}-end`} value={given.end ?? ""} disabled={disabled} />
        </>
      ) : null}
    </div>
  );
});

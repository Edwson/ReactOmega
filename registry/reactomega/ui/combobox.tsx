"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface ComboboxOption {
  /** Value reported and posted. */
  value: string;
  /** Visible name, also what is searched first. */
  label: string;
  /** Second line, also searched. */
  description?: string;
  /** Heading the option sits under. Keep options of one group next to each other. */
  group?: string;
  /** Show the option but do not let it be picked. */
  disabled?: boolean;
}

interface ComboboxBase {
  /** All options. A thousand or more is fine: only the visible rows are drawn. */
  options: readonly ComboboxOption[];
  /** Text shown when nothing is picked. */
  placeholder?: string;
  /** Accessible name when there is no `<label htmlFor={id}>`. */
  "aria-label"?: string;
  /** Id of an element naming the field. */
  "aria-labelledby"?: string;
  /** Id of help or error text. */
  "aria-describedby"?: string;
  /** Id of the text input. */
  id?: string;
  /** Form field name. Multiple values post as repeated fields. */
  name?: string;
  /**
   * Show a button that empties the field.
   * @default true
   */
  clearable?: boolean;
  /** Offer to create what was typed when nothing has that exact name. Return the new option. */
  onCreate?: (label: string) => ComboboxOption;
  /** Message when nothing matches. */
  emptyText?: (query: string) => ReactNode;
  /**
   * Mark the field as wrong.
   * @default false
   */
  invalid?: boolean;
  /**
   * Disable the field.
   * @default false
   */
  disabled?: boolean;
  /** Extra class names for the field. */
  className?: string;
}

export interface ComboboxSingleProps extends ComboboxBase {
  /** Pick one. */
  multiple?: false;
  /** Picked value, `null` for none (controlled). */
  value?: string | null;
  /** Initially picked value (uncontrolled). */
  defaultValue?: string | null;
  /** Called with the new value, or `null` when cleared. */
  onValueChange?: (value: string | null) => void;
}

export interface ComboboxMultipleProps extends ComboboxBase {
  /** Pick several. They show as chips on one line, with the rest counted. */
  multiple: true;
  /** Picked values in the order they were added (controlled). */
  value?: string[];
  /** Initially picked values (uncontrolled). */
  defaultValue?: string[];
  /** Called with the new list. */
  onValueChange?: (value: string[]) => void;
}

export type ComboboxProps = ComboboxSingleProps | ComboboxMultipleProps;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** 0 is best; -1 is no match. Every typed word has to appear somewhere. */
function rank(label: string, rest: string, q: string, words: string[]) {
  if (label === q) return 0;
  if (label.startsWith(q)) return 1;
  if (label.includes(` ${q}`)) return 2;
  if (label.includes(q)) return 3;
  const all = `${label} ${rest}`;
  return words.every((w) => all.includes(w)) ? (words.every((w) => label.includes(w)) ? 4 : 5) : -1;
}

type Row =
  | { kind: "group"; key: string; label: string; top: number; h: number }
  | { kind: "option"; key: string; option: ComboboxOption; n: number; top: number; h: number }
  | { kind: "create"; key: string; label: string; n: number; top: number; h: number };

const GAP = 6;
const EDGE = 8;

const ComboboxInner = forwardRef<HTMLInputElement, ComboboxProps>(function Combobox(props, ref) {
  const {
    options,
    placeholder = props.multiple ? "Add one or more" : "Choose one",
    id,
    name,
    clearable = true,
    onCreate,
    emptyText,
    invalid = false,
    disabled = false,
    multiple = false,
    className,
  } = props;
  const reduced = usePrefersReducedMotion();
  const auto = useId();
  const listId = `${auto}list`;
  const rowId = (n: number) => `${auto}o${n}`;

  const toList = (v: string | string[] | null | undefined) =>
    v == null ? [] : Array.isArray(v) ? v : [v];
  const [inner, setInner] = useState<string[]>(() => toList(props.defaultValue));
  const picked = props.value !== undefined ? toList(props.value) : inner;

  // Options made here stay known until the parent lists them.
  const [made, setMade] = useState<ComboboxOption[]>([]);
  const all = useMemo(() => {
    const known = new Set(options.map((o) => o.value));
    const extra = made.filter((m) => !known.has(m.value));
    return extra.length ? [...options, ...extra] : [...options];
  }, [options, made]);
  const byValue = useMemo(() => new Map(all.map((o) => [o.value, o])), [all]);
  const labelOf = (v: string) => byValue.get(v)?.label ?? v;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [active, setActive] = useState(-1);
  const [aboutToRemove, setAboutToRemove] = useState(false);
  const [say, setSay] = useState("");
  const [coarse, setCoarse] = useState(false);

  const fieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

  useEffect(() => {
    const mq = window.matchMedia?.("(pointer: coarse)");
    if (!mq) return;
    const f = () => setCoarse(mq.matches);
    f();
    mq.addEventListener?.("change", f);
    return () => mq.removeEventListener?.("change", f);
  }, []);

  /* ------------------------------------------------------------- filtering */

  const index = useMemo(
    () => all.map((o) => ({ o, label: fold(o.label), rest: fold(`${o.description ?? ""} ${o.group ?? ""}`) })),
    [all],
  );
  const typed = (query ?? "").trim();
  const { rows, count, height } = useMemo(() => {
    const q = fold(typed);
    const words = q.split(/\s+/).filter(Boolean);
    let hits = index;
    if (onlyPicked) hits = hits.filter((e) => picked.includes(e.o.value));
    let grouped = true;
    if (q) {
      const scored = hits
        .map((e, i) => ({ e, i, s: rank(e.label, e.rest, q, words) }))
        .filter((x) => x.s >= 0)
        .sort((a, b) => a.s - b.s || a.i - b.i);
      hits = scored.map((x) => x.e);
      grouped = false;
    }
    const out: Row[] = [];
    let top = 4;
    let n = 0;
    let group: string | undefined;
    const one = coarse ? 44 : 36;
    const two = coarse ? 56 : 50;
    for (const { o } of hits) {
      if (grouped && o.group !== group) {
        group = o.group;
        if (group) {
          out.push({ kind: "group", key: `g${n}${group}`, label: group, top, h: 30 });
          top += 30;
        }
      }
      const h = o.description ? two : one;
      out.push({ kind: "option", key: o.value, option: o, n: n++, top, h });
      top += h;
    }
    if (onCreate && typed && !onlyPicked && !index.some((e) => e.label === q)) {
      out.push({ kind: "create", key: "create", label: typed, n: n++, top, h: one });
      top += one;
    }
    return { rows: out, count: n, height: top + 4 };
    // `picked` only matters while the list is narrowed to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, typed, onlyPicked, onlyPicked ? picked.join("\u0000") : "", coarse, onCreate]);

  const rowAt = (n: number) => rows.find((r) => r.kind !== "group" && r.n === n) as
    | Exclude<Row, { kind: "group" }>
    | undefined;
  const usable = (r: Row | undefined) => !!r && r.kind !== "group" && !(r.kind === "option" && r.option.disabled);

  /* ------------------------------------------------------------- windowing */

  const [scroll, setScroll] = useState({ y: 0, h: 320 });
  const drawn = rows.filter((r) => r.top + r.h > scroll.y - 200 && r.top < scroll.y + scroll.h + 200);
  // The active row must exist in the DOM for aria-activedescendant to point at it.
  const act = rowAt(active);
  if (act && !drawn.includes(act)) drawn.push(act);

  const reveal = useCallback((r: Row | undefined, center = false) => {
    const s = scrollRef.current;
    if (!s || !r) return;
    if (center) s.scrollTop = r.top - s.clientHeight / 2 + r.h / 2;
    else if (r.top - 34 < s.scrollTop) s.scrollTop = r.top <= 40 ? 0 : r.top - 34;
    else if (r.top + r.h + 4 > s.scrollTop + s.clientHeight) s.scrollTop = r.top + r.h + 4 - s.clientHeight;
  }, []);

  /* -------------------------------------------------------------- position */

  const side = useRef<"below" | "above">("below");
  const place = useCallback(
    (first = false) => {
      const f = fieldRef.current;
      const p = popRef.current;
      if (!f || !p) return;
      const r = f.getBoundingClientRect();
      const vv = window.visualViewport;
      const top = vv?.offsetTop ?? 0;
      const vh = vv?.height ?? window.innerHeight;
      const vw = document.documentElement.clientWidth;
      const below = top + vh - r.bottom - GAP - EDGE;
      const above = r.top - top - GAP - EDGE;
      const want = Math.min(340, height + 2);
      const here = side.current === "below" ? below : above;
      if (first || here < Math.min(want, 160)) {
        side.current = below >= want || below >= above ? "below" : "above";
      }
      const room = Math.max(96, side.current === "below" ? below : above);
      const w = Math.min(Math.max(r.width, 240), vw - EDGE * 2);
      p.style.width = `${w}px`;
      p.style.left = `${Math.min(Math.max(EDGE, r.left), vw - w - EDGE)}px`;
      p.style.maxHeight = `${Math.min(340, room)}px`;
      p.style.top = side.current === "below" ? `${r.bottom + GAP}px` : "auto";
      p.style.bottom =
        side.current === "above" ? `${document.documentElement.clientHeight - r.top + GAP}px` : "auto";
      p.dataset.side = side.current;
    },
    [height],
  );

  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) return setShown(true);
    if (!shown) return;
    const p = popRef.current;
    const a = p?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 1 : 90, fill: "forwards" });
    if (!a) return setShown(false);
    a.onfinish = () => setShown(false);
    return () => a.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useIsoLayoutEffect(() => {
    const p = popRef.current;
    if (!shown || !p) return;
    // The browser's top layer keeps the list above everything and outside any clipped
    // parent, while it still inherits the colours of the place it was used in.
    const top = p as HTMLElement & { showPopover?: () => void };
    try {
      if (top.showPopover && !p.matches(":popover-open")) top.showPopover();
    } catch {
      /* Falls back to a fixed layer. */
    }
    place(true);
    const from = side.current === "below" ? -6 : 6;
    p.animate?.(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: `translateY(${from}px)` }, { opacity: 1, transform: "none" }],
      { duration: 150, easing: "cubic-bezier(0.2,0.8,0.3,1)" },
    );
    const s = scrollRef.current;
    if (s) {
      const at = rows.find((r) => r.kind === "option" && picked.includes(r.option.value));
      if (!multiple && !typed) reveal(at, true);
      setScroll({ y: s.scrollTop, h: s.clientHeight });
    }
    // Only when it appears; `place` runs again below when the content changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  useIsoLayoutEffect(() => {
    if (!shown) return;
    place();
    const s = scrollRef.current;
    if (s) setScroll((p) => (p.h === s.clientHeight && p.y === s.scrollTop ? p : { y: s.scrollTop, h: s.clientHeight }));
    let raf = 0;
    const f = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => place());
    };
    window.addEventListener("scroll", f, true);
    window.addEventListener("resize", f);
    window.visualViewport?.addEventListener("resize", f);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", f, true);
      window.removeEventListener("resize", f);
      window.visualViewport?.removeEventListener("resize", f);
    };
  }, [shown, place]);

  /* ------------------------------------------------------------- behaviour */

  const nearest = (from: number, dir: 1 | -1) => {
    for (let k = 0, n = from; k < count; k++, n += dir) {
      const m = (n + count) % count;
      if (usable(rowAt(m))) return m;
    }
    return -1;
  };

  const show = () => {
    if (disabled || open) return;
    setOpen(true);
    const at = rows.find((r) => r.kind === "option" && picked.includes(r.option.value));
    setActive(!multiple && at && at.kind === "option" ? at.n : -1);
  };
  const hide = () => {
    setOpen(false);
    setQuery(null);
    setOnlyPicked(false);
    setAboutToRemove(false);
    setActive(-1);
  };

  // New results: point at the best one, and start from the top.
  const lastTyped = useRef(typed);
  useIsoLayoutEffect(() => {
    if (lastTyped.current === typed) return;
    lastTyped.current = typed;
    if (!open) return;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setActive(typed ? nearest(0, 1) : -1);
  });

  const emit = (next: string[]) => {
    if (props.value === undefined) setInner(next);
    if (props.multiple) props.onValueChange?.(next);
    else props.onValueChange?.(next[0] ?? null);
  };

  const remove = (v: string) => {
    emit(picked.filter((x) => x !== v));
    setSay(`${labelOf(v)} removed`);
    setAboutToRemove(false);
  };

  const choose = (r: Row | undefined) => {
    if (!r || r.kind === "group" || !usable(r)) return;
    let v: string;
    let text: string;
    if (r.kind === "create") {
      const o = onCreate?.(r.label);
      if (!o) return;
      setMade((m) => [...m, o]);
      v = o.value;
      text = `${o.label} created and added`;
    } else {
      v = r.option.value;
      text = `${r.option.label} ${multiple ? "added" : "selected"}`;
    }
    if (!multiple) {
      emit([v]);
      setSay(text);
      hide();
      return;
    }
    if (picked.includes(v)) return remove(v);
    emit([...picked, v]);
    setSay(text);
    setQuery(null);
  };

  const clear = () => {
    emit([]);
    setSay("Cleared");
    setQuery(null);
    setOnlyPicked(false);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const page = Math.max(1, Math.floor(scroll.h / 40) - 1);
    const go = (n: number) => {
      setActive(n);
      reveal(rowAt(n));
    };
    if (e.key !== "Backspace" && aboutToRemove) setAboutToRemove(false);
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) show();
        else if (!e.altKey) go(nearest(active + 1, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (e.altKey) hide();
        else if (!open) show();
        else go(nearest(active < 0 ? count - 1 : active - 1, -1));
        break;
      case "PageDown":
      case "PageUp":
        if (!open || !count) return;
        e.preventDefault();
        go(
          e.key === "PageDown"
            ? nearest(Math.min(count - 1, active + page), -1)
            : nearest(Math.max(0, active - page), 1),
        );
        break;
      case "Enter":
        if (!open) return;
        e.preventDefault();
        if (active >= 0) choose(rowAt(active));
        else if (!multiple && query !== null && !typed) {
          emit([]);
          hide();
        }
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          hide();
        }
        break;
      case "Tab":
        if (open && active >= 0 && !multiple && typed) choose(rowAt(active));
        else if (open) hide();
        break;
      case "Backspace":
        // The first press marks the newest chip, the second removes it.
        if (!multiple || query || !picked.length) return;
        e.preventDefault();
        if (aboutToRemove) remove(picked[picked.length - 1]);
        else {
          setAboutToRemove(true);
          setSay(`Press Backspace again to remove ${labelOf(picked[picked.length - 1])}`);
        }
        break;
    }
  };

  const onBlur = () => {
    // An emptied single field means "none"; anything else half typed is put back.
    if (!multiple && query !== null && !typed && picked.length) emit([]);
    hide();
  };

  /* ----------------------------------------------------------------- chips */

  // Newest first: the chip just added is always in view, and it is the one Backspace removes.
  const chips = useMemo(() => (multiple ? [...picked].reverse() : []), [multiple, picked]);
  const [fit, setFit] = useState(2);
  const chipKey = chips.slice(0, 16).map(labelOf).join("\u0000");
  useIsoLayoutEffect(() => {
    const f = fieldRef.current;
    const m = measureRef.current;
    if (!multiple || !f || !m) return;
    const measure = () => {
      const room = f.clientWidth - (chips.length ? 40 : 12) - 34 - 48;
      const widths = Array.from(m.children, (c) => (c as HTMLElement).offsetWidth + 4);
      const more = 70;
      let used = 0;
      let n = 0;
      while (n < widths.length) {
        const rest = chips.length - n - 1;
        if (used + widths[n] + (rest > 0 ? more : 0) > room) break;
        used += widths[n++];
      }
      setFit(Math.max(1, n));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(f);
    return () => ro.disconnect();
  }, [multiple, chipKey, chips.length]);
  const visible = chips.slice(0, fit);
  const hidden = chips.length - visible.length;

  const singleLabel = !multiple && picked.length ? labelOf(picked[0]) : "";
  const text = query ?? (multiple ? "" : singleLabel);
  const selectedText = !multiple && open && query === null;

  const chipFace =
    "flex h-7 max-w-[180px] shrink-0 items-center rounded-[6px] text-[13.5px] [@media(pointer:coarse)]:h-8";
  const icon =
    "grid shrink-0 cursor-pointer place-items-center rounded-[6px] text-[var(--ro-muted,#62676d)] hover:text-[var(--ro-fg,#16181a)] focus-visible:[outline:2px_solid_var(--ro-fg,#16181a)]";

  return (
    <div className={cn("relative w-full text-[var(--ro-fg,#16181a)]", className)}>
      <div
        ref={fieldRef}
        onMouseDown={(e) => {
          if (disabled || (e.target as HTMLElement).closest("button")) return;
          if (e.target !== inputRef.current) {
            e.preventDefault();
            inputRef.current?.focus();
          }
          if (!open) show();
          else if (e.target !== inputRef.current) hide();
        }}
        className={cn(
          "flex h-10 w-full cursor-text items-center gap-1 rounded-[var(--ro-radius,10px)] bg-[var(--ro-bg,#ffffff)] ps-1.5 pe-1 [@media(pointer:coarse)]:h-11",
          "[--edge:color-mix(in_srgb,var(--ro-fg,#16181a)_50%,var(--ro-bg,#ffffff))]",
          "shadow-[inset_0_0_0_1px_var(--edge),inset_0_2px_2px_-1px_rgba(0,0,0,0.08)] transition-shadow duration-150",
          "hover:[--edge:color-mix(in_srgb,var(--ro-fg,#16181a)_72%,var(--ro-bg,#ffffff))]",
          invalid && "[--edge:var(--ro-bad,#c2281d)] hover:[--edge:var(--ro-bad,#c2281d)]",
          "[&:has(input:focus-visible)]:[outline:2px_solid_var(--ro-fg,#16181a)] [&:has(input:focus-visible)]:[outline-offset:2px]",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        {visible.map((v, i) => (
          <span
            key={v}
            className={cn(
              chipFace,
              "min-w-0 bg-[var(--ro-sunken,#f1f2f3)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_12%,transparent)]",
              visible.length === 1 && "shrink",
              i === 0 && aboutToRemove && "bg-[var(--ro-accent,#16181a)] text-[var(--ro-accent-fg,#ffffff)]",
            )}
          >
            <span className="truncate ps-2" title={labelOf(v)}>
              {labelOf(v)}
            </span>
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              aria-label={`Remove ${labelOf(v)}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => remove(v)}
              className={cn(icon, "relative h-full w-7", i === 0 && aboutToRemove && "text-current hover:text-current")}
            >
              <Cross size={12} />
            </button>
          </span>
        ))}
        {hidden > 0 ? (
          <button
            type="button"
            disabled={disabled}
            aria-pressed={onlyPicked}
            aria-label={`${hidden} more. Show everything picked`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              inputRef.current?.focus();
              setQuery(null);
              setOnlyPicked((p) => !p || !open);
              show();
            }}
            className={cn(
              chipFace,
              "cursor-pointer whitespace-nowrap px-1.5 tabular-nums text-[var(--ro-muted,#62676d)] hover:bg-[var(--ro-sunken,#f1f2f3)] hover:text-[var(--ro-fg,#16181a)] focus-visible:[outline:2px_solid_var(--ro-fg,#16181a)]",
              onlyPicked && "bg-[var(--ro-sunken,#f1f2f3)] text-[var(--ro-fg,#16181a)]",
            )}
          >
            +{hidden} more
          </button>
        ) : null}
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 && act ? rowId(active) : undefined}
          aria-label={props["aria-label"]}
          aria-labelledby={props["aria-labelledby"]}
          aria-describedby={props["aria-describedby"]}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          value={text}
          placeholder={multiple && picked.length ? "" : selectedText && singleLabel ? singleLabel : placeholder}
          onChange={(e) => {
            setOnlyPicked(false);
            setAboutToRemove(false);
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onFocus={(e) => {
            if (!multiple) e.currentTarget.select();
          }}
          onClick={(e) => {
            if (!multiple && query === null) e.currentTarget.select();
          }}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          className="selection:bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_20%,transparent)] h-full min-w-[24px] flex-1 truncate bg-transparent px-1.5 text-[15px] [outline:none] placeholder:text-[var(--ro-muted,#62676d)] disabled:cursor-not-allowed [@media(pointer:coarse)]:text-[16px]"
        />
        {clearable && picked.length && !disabled ? (
          <button
            type="button"
            aria-label={multiple ? "Remove all" : "Clear"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={clear}
            className={cn(icon, "h-8 w-7 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-9")}
          >
            <Cross size={14} />
          </button>
        ) : null}
        <span aria-hidden className="grid h-8 w-7 shrink-0 cursor-pointer place-items-center text-[var(--ro-muted,#62676d)]">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4.5 6.2L8 3l3.5 3.2M4.5 9.8L8 13l3.5-3.2" />
          </svg>
        </span>
      </div>

      {multiple ? (
        <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute left-0 top-0 flex h-0 w-0 overflow-hidden">
          {chips.slice(0, 16).map((v) => (
            <span key={v} className={chipFace}>
              <span className="truncate ps-2">{labelOf(v)}</span>
              <span className="w-7 shrink-0" />
            </span>
          ))}
        </div>
      ) : null}

      {shown ? (
        <div
          ref={popRef}
          {...({ popover: "manual" } as object)}
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            "fixed inset-auto z-50 m-0 flex flex-col overflow-hidden rounded-[var(--ro-radius,10px)] border-0 bg-[var(--ro-surface,#ffffff)] p-0 text-[var(--ro-fg,#16181a)]",
            "shadow-[0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_13%,transparent),0_2px_4px_-1px_rgba(0,0,0,0.1),0_14px_28px_-10px_rgba(0,0,0,0.28)]",
          )}
        >
          {onlyPicked ? (
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--ro-line,#d9dcdf)] ps-3 pe-1 text-[13px] text-[var(--ro-muted,#62676d)]">
              <span className="tabular-nums">{picked.length} picked</span>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setOnlyPicked(false)}
                className="h-8 cursor-pointer rounded-[6px] px-2 font-medium text-[var(--ro-fg,#16181a)] hover:bg-[var(--ro-sunken,#f1f2f3)]"
              >
                Show all
              </button>
            </div>
          ) : null}
          <div
            ref={scrollRef}
            tabIndex={-1}
            onScroll={(e) => setScroll({ y: e.currentTarget.scrollTop, h: e.currentTarget.clientHeight })}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain [outline:none] [scrollbar-color:color-mix(in_srgb,var(--ro-fg,#16181a)_30%,transparent)_transparent] [scrollbar-width:thin]"
          >
            <div
              id={listId}
              role="listbox"
              aria-multiselectable={multiple || undefined}
              aria-label="Options"
              className="relative"
              style={{ height: count ? height : undefined }}
            >
              {drawn.map((r) => {
                if (r.kind === "group")
                  return (
                    <div
                      key={r.key}
                      role="presentation"
                      style={{ top: r.top, height: r.h }}
                      className="absolute inset-x-0 flex items-end truncate px-3 pb-1 text-[12.5px] font-medium text-[var(--ro-muted,#62676d)]"
                    >
                      {r.label}
                    </div>
                  );
                const on = r.kind === "option" && picked.includes(r.option.value);
                const off = !usable(r);
                return (
                  <div
                    key={r.key}
                    id={rowId(r.n)}
                    role="option"
                    aria-selected={on}
                    aria-disabled={off || undefined}
                    aria-setsize={count}
                    aria-posinset={r.n + 1}
                    onPointerMove={(e) => {
                      // Ignore rows that slide under a still pointer while scrolling.
                      if (e.pointerType !== "touch" && (e.movementX || e.movementY) && !off && active !== r.n) setActive(r.n);
                    }}
                    onClick={() => choose(r)}
                    style={{ top: r.top, height: r.h }}
                    className={cn(
                      "absolute inset-x-1 flex cursor-pointer select-none items-center gap-2.5 rounded-[7px] ps-2 pe-2.5 text-[14.5px] leading-5",
                      r.n === active && "bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_8%,transparent)]",
                      !off && "active:bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_13%,transparent)]",
                      off && "cursor-not-allowed opacity-50",
                    )}
                  >
                    {r.kind === "create" ? (
                      <>
                        <span aria-hidden className="grid h-4 w-4 shrink-0 place-items-center">
                          <svg viewBox="0 0 16 16" width="14" height="14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                            <path d="M8 3v10M3 8h10" />
                          </svg>
                        </span>
                        <span className="truncate">Add “{r.label}”</span>
                      </>
                    ) : (
                      <>
                        {multiple ? (
                          <span
                            aria-hidden
                            className={cn(
                              "grid h-4 w-4 shrink-0 place-items-center rounded-[4px]",
                              on
                                ? "bg-[var(--ro-accent,#16181a)] text-[var(--ro-accent-fg,#ffffff)]"
                                : "shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_50%,var(--ro-surface,#ffffff))]",
                            )}
                          >
                            {on ? <Tick size={12} /> : null}
                          </span>
                        ) : null}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate" title={r.option.label}>
                            {r.option.label}
                          </span>
                          {r.option.description ? (
                            <span className="block truncate text-[13px] leading-[18px] text-[var(--ro-muted,#62676d)]">
                              {r.option.description}
                            </span>
                          ) : null}
                        </span>
                        {!multiple && on ? <Tick size={16} /> : null}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            {!count ? (
              <p className="px-3 py-4 text-[14px] leading-5 text-[var(--ro-muted,#62676d)]">
                {emptyText ? emptyText(typed) : `Nothing is called “${typed}”. Check the spelling or try a shorter word.`}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <span role="status" className="sr-only">
        {open && typed ? `${count} ${count === 1 ? "result" : "results"}` : say}
      </span>
      {name
        ? multiple
          ? picked.map((v) => <input key={v} type="hidden" name={name} value={v} disabled={disabled} />)
          : <input type="hidden" name={name} value={picked[0] ?? ""} disabled={disabled} />
        : null}
    </div>
  );
});

function Cross({ size }: { size: number }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" width={size} height={size} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

function Tick({ size }: { size: number }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d="M3.5 8.5l3 3 6-7" />
    </svg>
  );
}

/**
 * Combobox: a searchable select for one value or several. Draws only the rows in view, opens
 * upward when there is no room below, and keeps many chips on one line.
 */
export const Combobox = ComboboxInner as (
  props: ComboboxProps & { ref?: Ref<HTMLInputElement> },
) => ReactElement;

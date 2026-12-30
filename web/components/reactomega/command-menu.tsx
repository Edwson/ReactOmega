"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface CommandItem {
  /** Stable id, also used to remember recent items. */
  id: string;
  /** What the person reads and searches. */
  label: string;
  /** Quiet text after the label. Searched with less weight. */
  description?: string;
  /** Extra words that should find this item. */
  keywords?: string[];
  /** 18px inline SVG. */
  icon?: ReactNode;
  /** Keys to show, for example `["mod", "N"]`. `mod` is Command on Apple devices and Ctrl elsewhere. Display only. */
  shortcut?: string[];
  /** What Enter does, shown in the footer. */
  verb?: string;
  /** Open another page of choices instead of running something. */
  page?: CommandPage;
  /** Runs when chosen. */
  onSelect?: () => void;
  /** Show but do not allow. */
  disabled?: boolean;
}

export interface CommandGroup {
  /** Heading above the items. */
  heading?: string;
  /** Items in order. */
  items: CommandItem[];
}

export interface CommandSearch {
  /** Heading above the results. */
  heading: string;
  /** Fetch results. Abort work when `signal` fires. */
  run: (query: string, signal: AbortSignal) => Promise<CommandItem[]>;
  /** Shown while waiting. */
  loadingText?: string;
  /**
   * Characters needed before searching.
   * @default 2
   */
  minLength?: number;
}

export interface CommandPage {
  /** Name of the page, shown beside the search field. */
  title: string;
  /** Placeholder on this page. */
  placeholder?: string;
  /** Fixed choices. */
  groups?: CommandGroup[];
  /** Slow or remote results, added under the fixed ones. */
  search?: CommandSearch;
}

export interface CommandMenuProps {
  /** Choices on the first page. */
  groups: CommandGroup[];
  /** Slow or remote results for the first page. */
  search?: CommandSearch;
  /** Placeholder of the first page. */
  placeholder?: string;
  /**
   * Render in place instead of in a dialog. Give it a height through `className`.
   * @default false
   */
  inline?: boolean;
  /** Dialog state (controlled). */
  open?: boolean;
  /**
   * Dialog state at first (uncontrolled).
   * @default false
   */
  defaultOpen?: boolean;
  /** Called when the dialog wants to open or close. */
  onOpenChange?: (open: boolean) => void;
  /**
   * Letter that toggles the dialog together with Ctrl or Command. `null` turns it off.
   * @default "k"
   */
  hotkey?: string | null;
  /** Ids shown under "Recent" at first, newest first. */
  defaultRecent?: string[];
  /** Called with the new list of recent ids, so you can store it. */
  onRecentChange?: (ids: string[]) => void;
  /** Choices offered when nothing matches, for example "Add … as a new item". */
  emptyActions?: (query: string) => CommandItem[];
  /**
   * Accessible name.
   * @default "Command menu"
   */
  "aria-label"?: string;
  /** Extra class names for the panel. */
  className?: string;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/* ------------------------------------------------------------------ matching */

/** Lower case without accents, one output character per input character. */
const foldChars = (s: string) =>
  Array.from(s, (c) => c.normalize("NFD")[0].toLowerCase()[0] ?? c);

interface Hit {
  score: number;
  marks: number[];
}

/** Letters in order, preferring whole runs and the starts of words. */
function fuzzy(text: string, query: string): Hit | null {
  const t = foldChars(text);
  const q = foldChars(query).filter((c) => c !== " ");
  if (!q.length) return { score: 0, marks: [] };
  const start = (i: number) => i === 0 || /[^\p{L}\p{N}]/u.test(t[i - 1]);
  const run = foldChars(query.trim()).join("");
  const joined = t.join("");
  let at = joined.indexOf(run);
  while (at > 0 && !start(at)) {
    const next = joined.indexOf(run, at + 1);
    if (next < 0) break;
    at = next;
  }
  if (at >= 0) {
    return {
      score: (at === 0 ? 100 : start(at) ? 90 : 60) - t.length * 0.05,
      marks: Array.from({ length: run.length }, (_, i) => at + i).filter((i) => t[i] !== " "),
    };
  }
  // best[j] = best way to have placed the letters so far with the last one at j.
  let best: ({ s: number; prev: number } | null)[] = [];
  const trail: number[][] = [];
  for (let k = 0; k < q.length; k++) {
    const next: ({ s: number; prev: number } | null)[] = [];
    let far = -Infinity;
    let farAt = -1;
    for (let j = 0; j < t.length; j++) {
      if (k > 0 && j > 1 && best[j - 2] && best[j - 2]!.s > far) {
        far = best[j - 2]!.s;
        farAt = j - 2;
      }
      next[j] = null;
      if (t[j] !== q[k]) continue;
      const own = start(j) ? 9 : 1;
      if (k === 0) next[j] = { s: own, prev: -1 };
      else {
        const near = best[j - 1];
        const a = near ? near.s + 6 : -Infinity;
        const b = farAt >= 0 ? far + (start(j) ? 0 : -4) : -Infinity;
        if (a === -Infinity && b === -Infinity) continue;
        next[j] = a >= b ? { s: a + own, prev: j - 1 } : { s: b + own, prev: farAt };
      }
    }
    trail.push(next.map((n) => (n ? n.prev : -1)));
    best = next;
  }
  let end = -1;
  best.forEach((b, j) => {
    if (b && (end < 0 || b.s > best[end]!.s)) end = j;
  });
  // Scattered letters are noise, not a match.
  if (end < 0 || best[end]!.s < q.length * 4) return null;
  const marks: number[] = [];
  for (let k = q.length - 1, j = end; k >= 0; k--) {
    marks.unshift(j);
    j = trail[k][j];
  }
  return { score: 20 + best[end]!.s / q.length, marks };
}

function match(item: CommandItem, query: string): Hit | null {
  const own = fuzzy(item.label, query);
  const words = [item.description ?? "", ...(item.keywords ?? [])];
  const q = foldChars(query.trim()).join("");
  const aside = words.some((w) => ` ${foldChars(w).join("")}`.includes(` ${q}`));
  if (own && (!aside || own.score > 40)) return own;
  return aside ? { score: 40, marks: [] } : own;
}

function Marked({ text, marks }: { text: string; marks: number[] }) {
  if (!marks.length) return <>{text}</>;
  const set = new Set(marks);
  const parts: { on: boolean; s: string }[] = [];
  Array.from(text).forEach((c, i) => {
    const on = set.has(i);
    const p = parts[parts.length - 1];
    if (p && p.on === on) p.s += c;
    else parts.push({ on, s: c });
  });
  return (
    <>
      {parts.map((p, i) =>
        p.on ? (
          <mark
            key={i}
            className="rounded-[3px] bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_15%,transparent)] text-inherit"
          >
            {p.s}
          </mark>
        ) : (
          <span key={i}>{p.s}</span>
        ),
      )}
    </>
  );
}

/* ---------------------------------------------------------------------- keys */

const GLYPH: Record<string, [string, string]> = {
  shift: ["Shift", "⇧"],
  alt: ["Alt", "⌥"],
  enter: ["Enter", "↵"],
  backspace: ["Backspace", "⌫"],
  esc: ["Esc", "Esc"],
};

/** Draws a shortcut as keycaps. `mod` follows the device. */
export function CommandKeys({ keys, className }: { keys: string[]; className?: string }) {
  const [apple, setApple] = useState(false);
  useEffect(() => setApple(/mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)), []);
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {keys.map((k, i) => {
        const id = k.toLowerCase();
        const face = id === "mod" ? (apple ? "⌘" : "Ctrl") : GLYPH[id] ? GLYPH[id][apple || id === "enter" ? 1 : 0] : k;
        const name = id === "mod" ? (apple ? "Command" : "Control") : (GLYPH[id]?.[0] ?? k);
        return (
          <kbd
            key={i}
            className={cn(
              "grid h-[21px] min-w-[21px] place-items-center rounded-[5px] bg-[color:color-mix(in_srgb,#ffffff_10%,var(--ro-surface,#ffffff))] px-[5px] font-[inherit] text-[12px] leading-none text-[var(--ro-muted,#62676d)]",
              // A key: hairline round the cap, a thicker front face below.
              "shadow-[0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_17%,transparent),0_2px_0_0_color-mix(in_srgb,var(--ro-fg,#16181a)_17%,transparent)]",
            )}
          >
            <span aria-hidden>{face}</span>
            <span className="sr-only">{name}</span>
          </kbd>
        );
      })}
    </span>
  );
}

/* ---------------------------------------------------------------------- menu */

interface Line {
  key: string;
  item: CommandItem;
  marks: number[];
}
interface Section {
  key: string;
  heading?: string;
  lines: Line[];
  remote?: boolean;
}
interface Remote {
  q: string;
  state: "waiting" | "done" | "failed";
  items: CommandItem[];
}

function Panel({
  groups,
  search,
  placeholder = "Search or type a command",
  recent,
  onUsed,
  emptyActions,
  label,
  close,
  inline,
}: {
  groups: CommandGroup[];
  search?: CommandSearch;
  placeholder?: string;
  recent: string[];
  onUsed: (id: string) => void;
  emptyActions?: (query: string) => CommandItem[];
  label: string;
  close?: () => void;
  inline: boolean;
}) {
  const reduced = usePrefersReducedMotion();
  const uid = useId();
  const [trail, setTrail] = useState<{ page: CommandPage; query: string; active: string | null }[]>([]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [remote, setRemote] = useState<Remote | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [slow, setSlow] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const page = trail.length ? trail[trail.length - 1].page : null;
  const here = page ? (page.groups ?? []) : groups;
  const finder = page ? page.search : search;
  const typed = query.trim();
  const min = finder?.minLength ?? 2;
  const wanted = !!finder && typed.length >= min;

  /* --------------------------------------------------------------- searching */

  const finderRef = useRef(finder);
  finderRef.current = finder;
  const pageKey = trail.length ? `${trail.length}${page?.title}` : "root";
  useEffect(() => {
    setSlow(false);
    if (!wanted) {
      setRemote(null);
      return;
    }
    const ctl = new AbortController();
    setRemote((r) => ({ q: typed, state: "waiting", items: r?.items ?? [] }));
    const wait = setTimeout(() => {
      Promise.resolve()
        .then(() => finderRef.current!.run(typed, ctl.signal))
        .then(
          (items) => !ctl.signal.aborted && setRemote({ q: typed, state: "done", items }),
          () => !ctl.signal.aborted && setRemote({ q: typed, state: "failed", items: [] }),
        );
    }, 160);
    // Say that we are waiting only when it is long enough to notice.
    const notice = setTimeout(() => setSlow(true), 380);
    return () => {
      clearTimeout(wait);
      clearTimeout(notice);
      ctl.abort();
    };
  }, [typed, wanted, pageKey, attempt]);

  const waiting = remote?.state === "waiting";
  useEffect(() => {
    const bar = barRef.current;
    if (!bar?.animate || !waiting || !slow) return;
    // One line that slows down and never claims to be finished. No loop.
    const a = bar.animate(
      reduced
        ? [{ opacity: 1, transform: "scaleX(1)" }, { opacity: 1, transform: "scaleX(1)" }]
        : [
            { opacity: 1, transform: "scaleX(0)" },
            { opacity: 1, transform: "scaleX(0.92)" },
          ],
      { duration: 4000, easing: "cubic-bezier(0.1,0.7,0.2,1)", fill: "forwards" },
    );
    return () => a.cancel();
  }, [waiting, slow, reduced]);

  /* ----------------------------------------------------------------- results */

  const sections = useMemo<Section[]>(() => {
    const out: Section[] = [];
    if (!typed) {
      if (!page && recent.length) {
        const every = new Map(groups.flatMap((g) => g.items).map((i) => [i.id, i]));
        const lines = recent
          .map((id) => every.get(id))
          .filter((i): i is CommandItem => !!i)
          .slice(0, 3)
          .map((item) => ({ key: `r-${item.id}`, item, marks: [] }));
        if (lines.length) out.push({ key: "recent", heading: "Recent", lines });
      }
      here.forEach((g, i) => {
        if (g.items.length)
          out.push({
            key: `g${i}`,
            heading: g.heading,
            lines: g.items.map((item) => ({ key: `${i}-${item.id}`, item, marks: [] })),
          });
      });
      return out;
    }
    const scored = here
      .map((g, i) => {
        const hits = g.items
          .map((item) => ({ item, hit: match(item, typed) }))
          .filter((x): x is { item: CommandItem; hit: Hit } => !!x.hit)
          .sort((a, b) => b.hit.score - a.hit.score);
        return {
          top: hits[0]?.hit.score ?? -1,
          section: {
            key: `g${i}`,
            heading: g.heading,
            lines: hits.map(({ item, hit }) => ({ key: `${i}-${item.id}`, item, marks: hit.marks })),
          } as Section,
        };
      })
      .filter((x) => x.section.lines.length)
      .sort((a, b) => b.top - a.top);
    out.push(...scored.map((x) => x.section));
    if (finder && remote?.items.length)
      out.push({
        key: "remote",
        heading: finder.heading,
        remote: true,
        lines: remote.items.map((item) => ({
          key: `s-${item.id}`,
          item,
          marks: fuzzy(item.label, typed)?.marks ?? [],
        })),
      });
    return out;
  }, [typed, page, recent, groups, here, finder, remote?.items]);

  const nothing = !!typed && !sections.length && !waiting && remote?.state !== "failed";
  const fallback = useMemo<Line[]>(
    () => (nothing && emptyActions ? emptyActions(typed).map((item) => ({ key: `e-${item.id}`, item, marks: [] })) : []),
    [nothing, emptyActions, typed],
  );
  const retry: Line | null =
    remote?.state === "failed"
      ? {
          key: "retry",
          marks: [],
          item: { id: "retry", label: "Try the search again", verb: "Try again" },
        }
      : null;

  const lines = [...sections.flatMap((s) => s.lines), ...fallback, ...(retry ? [retry] : [])];
  const usable = lines.filter((l) => !l.item.disabled);
  const current = usable.find((l) => l.key === active) ?? usable[0] ?? null;
  const lineId = (key: string) => `${uid}${key.replace(/\s/g, "_")}`;

  const reveal = useCallback((key: string | undefined, first: boolean) => {
    const box = listRef.current;
    const el = key ? box?.querySelector<HTMLElement>(`[data-line="${CSS.escape(key)}"]`) : null;
    if (!box || !el) return;
    if (first) return void (box.scrollTop = 0);
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top < b.top + 34) box.scrollTop -= b.top + 34 - r.top;
    else if (r.bottom > b.bottom - 6) box.scrollTop += r.bottom - b.bottom + 6;
  }, []);

  const move = (by: number, wrap: boolean) => {
    if (!usable.length) return;
    const from = current ? usable.indexOf(current) : -1;
    const to = wrap
      ? (from + by + usable.length) % usable.length
      : Math.min(usable.length - 1, Math.max(0, from + by));
    setActive(usable[to].key);
    reveal(usable[to].key, to === 0);
  };

  /* ------------------------------------------------------------------- pages */

  const slide = useRef(0);
  useIsoLayoutEffect(() => {
    const dir = slide.current;
    slide.current = 0;
    if (!dir) return;
    bodyRef.current?.animate?.(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: `translateX(${dir * 18}px)` }, { opacity: 1, transform: "none" }],
      { duration: 200, easing: "cubic-bezier(0.2,0.8,0.3,1)" },
    );
    if (dir > 0) {
      if (listRef.current) listRef.current.scrollTop = 0;
    } else reveal(current?.key, false);
    // Runs once per page change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trail.length]);

  const back = () => {
    const top = trail[trail.length - 1];
    if (!top) return;
    slide.current = -1;
    setTrail(trail.slice(0, -1));
    setQuery(top.query);
    setActive(top.active);
    setRemote(null);
    inputRef.current?.focus();
  };

  const choose = (line: Line | null) => {
    if (!line || line.item.disabled) return;
    const { item } = line;
    if (line.key === "retry") return setAttempt((n) => n + 1);
    if (!page) onUsed(item.id);
    if (item.page) {
      slide.current = 1;
      setTrail([...trail, { page: item.page, query, active: line.key }]);
      setQuery("");
      setActive(null);
      setRemote(null);
      inputRef.current?.focus();
      return;
    }
    close?.();
    item.onSelect?.();
    if (inline) {
      if (trail.length) slide.current = -1;
      setTrail([]);
      setQuery("");
      setActive(null);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        move(1, true);
        break;
      case "ArrowUp":
        e.preventDefault();
        move(-1, true);
        break;
      case "PageDown":
        e.preventDefault();
        move(6, false);
        break;
      case "PageUp":
        e.preventDefault();
        move(-6, false);
        break;
      case "Enter":
        e.preventDefault();
        choose(current);
        break;
      case "Backspace":
        if (!query && trail.length) {
          e.preventDefault();
          if (!e.repeat) back();
        }
        break;
      case "Escape":
        if (inline && (query || trail.length)) {
          e.preventDefault();
          if (query) setQuery("");
          else back();
        }
        break;
    }
  };

  const total = sections.reduce((n, s) => n + s.lines.length, 0);
  const status = !typed
    ? ""
    : waiting
      ? slow
        ? (finder?.loadingText ?? "Searching")
        : ""
      : retry
        ? "The search did not go through"
        : nothing
          ? `Nothing found for ${typed}`
          : `${total} ${total === 1 ? "result" : "results"}`;
  // Waiting, empty and failed already speak from the list itself.
  const counted = !!typed && !waiting && !nothing && !retry;
  const verb = current ? (current.item.verb ?? (current.item.page ? "Open" : "Run")) : "";

  const row = (l: Line, dim = false) => {
    const on = l === current;
    return (
      <div
        key={l.key}
        id={lineId(l.key)}
        data-line={l.key}
        role="option"
        aria-selected={on}
        aria-disabled={l.item.disabled || undefined}
        onPointerMove={(e) => {
          if (e.pointerType !== "touch" && (e.movementX || e.movementY) && !on && !l.item.disabled) setActive(l.key);
        }}
        onClick={() => choose(l)}
        className={cn(
          "flex h-[38px] cursor-pointer select-none items-center gap-3 rounded-[8px] px-2.5 text-[14.5px] [@media(pointer:coarse)]:h-11",
          on && "bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_8%,transparent)]",
          !l.item.disabled && "active:bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_13%,transparent)]",
          l.item.disabled && "cursor-not-allowed opacity-45",
          dim && "opacity-55",
        )}
      >
        {l.item.icon ? (
          <span aria-hidden className={cn("grid h-[18px] w-[18px] shrink-0 place-items-center text-[var(--ro-muted,#62676d)]", on && "text-[var(--ro-fg,#16181a)]")}>
            {l.item.icon}
          </span>
        ) : null}
        <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
          <span className="max-w-full shrink-0 truncate" title={l.item.label}>
            <Marked text={l.item.label} marks={l.marks} />
          </span>
          {l.item.description ? (
            <span className="min-w-0 truncate text-[13.5px] text-[var(--ro-muted,#62676d)]">{l.item.description}</span>
          ) : null}
        </span>
        {l.item.shortcut ? <CommandKeys keys={l.item.shortcut} className="hidden shrink-0 sm:inline-flex" /> : null}
        {l.item.page ? (
          <svg aria-hidden viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--ro-muted,#62676d)] rtl:-scale-x-100">
            <path d="M6 3.5L10.5 8 6 12.5" />
          </svg>
        ) : null}
      </div>
    );
  };

  const hasRemote = sections.some((s) => s.remote);

  return (
    <div className="flex h-full min-h-0 flex-col text-[var(--ro-fg,#16181a)]">
      <div className="relative flex h-[52px] shrink-0 items-center gap-2 border-b border-[var(--ro-line,#d9dcdf)] px-3.5">
        {page ? (
          <button
            type="button"
            onClick={back}
            aria-label={`Back from ${page.title}`}
            className="-ms-1.5 flex h-8 max-w-[45%] shrink-0 cursor-pointer items-center gap-1 rounded-[7px] bg-[var(--ro-sunken,#f1f2f3)] pe-2.5 ps-1.5 text-[13.5px] font-medium shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_12%,transparent)] active:translate-y-px focus-visible:[outline:2px_solid_var(--ro-fg,#16181a)] focus-visible:[outline-offset:2px] [@media(pointer:coarse)]:h-10"
          >
            <svg aria-hidden viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 rtl:-scale-x-100">
              <path d="M10 3.5L5.5 8l4.5 4.5" />
            </svg>
            <span className="truncate">{page.title}</span>
          </button>
        ) : (
          <svg aria-hidden viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="shrink-0 text-[var(--ro-muted,#62676d)]">
            <circle cx="8" cy="8" r="5" />
            <path d="M11.8 11.8L15.5 15.5" />
          </svg>
        )}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded
          aria-controls={`${uid}list`}
          aria-autocomplete="list"
          aria-activedescendant={current ? lineId(current.key) : undefined}
          aria-label={page ? page.title : label}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          data-autofocus=""
          value={query}
          placeholder={page ? (page.placeholder ?? "Search") : placeholder}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(null);
            if (listRef.current) listRef.current.scrollTop = 0;
          }}
          onKeyDown={onKeyDown}
          className="selection:bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_20%,transparent)] h-full min-w-0 flex-1 bg-transparent px-1 text-[16px] [outline:none] placeholder:text-[var(--ro-muted,#62676d)]"
        />
        {close ? (
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="-me-1.5 grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-[8px] text-[var(--ro-muted,#62676d)] hover:text-[var(--ro-fg,#16181a)] focus-visible:[outline:2px_solid_var(--ro-fg,#16181a)] [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
          >
            <svg aria-hidden viewBox="0 0 16 16" width="15" height="15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        ) : null}
        <div
          ref={barRef}
          aria-hidden
          className="absolute inset-x-0 -bottom-px h-[2px] origin-left bg-[var(--ro-fg,#16181a)] opacity-0 rtl:origin-right"
        />
      </div>

      <div
        ref={listRef}
        tabIndex={-1}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [outline:none] [scrollbar-color:color-mix(in_srgb,var(--ro-fg,#16181a)_30%,transparent)_transparent] [scrollbar-width:thin]"
        onMouseDown={(e) => e.preventDefault()}
      >
        <div ref={bodyRef} className="px-1.5 pb-2 pt-1">
          {nothing ? (
            <div className="px-2.5 pb-3 pt-4">
              <p className="break-words text-[15px] font-medium">Nothing found for “{typed}”</p>
              <p className="mt-0.5 text-[14px] text-[var(--ro-muted,#62676d)]">
                {fallback.length ? "You could do one of these instead." : "Try fewer letters or another word."}
              </p>
            </div>
          ) : null}
          <div id={`${uid}list`} role="listbox" aria-label={page ? page.title : label}>
            {sections.map((s) => (
              <div key={s.key} role="group" aria-labelledby={s.heading ? lineId(`h${s.key}`) : undefined}>
                {s.heading ? (
                  <div id={lineId(`h${s.key}`)} role="presentation" className="px-2.5 pb-1.5 pt-3 text-[12.5px] font-medium leading-4 text-[var(--ro-muted,#62676d)]">
                    {s.heading}
                  </div>
                ) : null}
                {s.lines.map((l) => row(l, s.remote && waiting))}
              </div>
            ))}
            {fallback.map((l) => row(l))}
            {retry ? (
              <div role="group" aria-label={finder?.heading}>
                <p role="presentation" className="px-2.5 pb-1.5 pt-3 text-[13.5px] text-[var(--ro-bad,#c2281d)]">
                  The search did not go through.
                </p>
                {row(retry)}
              </div>
            ) : null}
          </div>
          {waiting && slow && !hasRemote ? (
            <p className="px-2.5 pt-3.5 text-[14px] text-[var(--ro-muted,#62676d)]">
              {finder?.loadingText ?? "Searching"}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex h-[38px] shrink-0 items-center justify-between gap-4 border-t border-[var(--ro-line,#d9dcdf)] px-3.5 text-[13px] text-[var(--ro-muted,#62676d)]">
        <span role="status" className={cn("min-w-0 truncate tabular-nums", !counted && "sr-only")}>
          {status}
        </span>
        {!counted ? <span className="me-auto truncate">{page ? page.title : label}</span> : null}
        <span aria-hidden className="flex shrink-0 items-center gap-4 [@media(pointer:coarse)]:hidden">
          {page && !query ? (
            <span className="flex items-center gap-2">
              Back <CommandKeys keys={["backspace"]} />
            </span>
          ) : null}
          {verb ? (
            <span className="flex items-center gap-2">
              {verb} <CommandKeys keys={["enter"]} />
            </span>
          ) : null}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- dialog */

let locks = 0;
let unlock: (() => void) | null = null;
/** Stop the page scrolling without letting it jump when the scrollbar goes. */
function lockScroll() {
  if (locks++ === 0) {
    const el = document.documentElement;
    const bar = window.innerWidth - el.clientWidth;
    const { overflow, paddingRight } = el.style;
    const base = parseFloat(getComputedStyle(el).paddingRight) || 0;
    el.style.overflow = "hidden";
    if (bar > 0) el.style.paddingRight = `${base + bar}px`;
    unlock = () => {
      el.style.overflow = overflow;
      el.style.paddingRight = paddingRight;
    };
  }
  return () => {
    if (--locks === 0) {
      unlock?.();
      unlock = null;
    }
  };
}

/**
 * CommandMenu: find anything and do it from the keyboard. Opens over the page with
 * Ctrl or Command and K, or sits in place with `inline`.
 */
export function CommandMenu({
  groups,
  search,
  placeholder,
  inline = false,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  hotkey = "k",
  defaultRecent,
  onRecentChange,
  emptyActions,
  "aria-label": label = "Command menu",
  className,
}: CommandMenuProps) {
  const reduced = usePrefersReducedMotion();
  const [inner, setInner] = useState(defaultOpen);
  const open = openProp ?? inner;
  const [recent, setRecent] = useState<string[]>(defaultRecent ?? []);
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const setOpen = (v: boolean) => {
    if (openProp === undefined) setInner(v);
    onOpenChange?.(v);
  };
  const latest = useRef({ open, setOpen });
  latest.current = { open, setOpen };

  const onUsed = (id: string) => {
    const next = [id, ...recent.filter((r) => r !== id)].slice(0, 8);
    setRecent(next);
    onRecentChange?.(next);
  };

  useEffect(() => {
    if (inline || !hotkey) return;
    const f = (e: globalThis.KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.repeat) return;
      if (e.key.toLowerCase() !== hotkey.toLowerCase()) return;
      e.preventDefault();
      latest.current.setOpen(!latest.current.open);
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [inline, hotkey]);

  useEffect(() => {
    if (open && !inline) setMounted(true);
  }, [open, inline]);

  // Open and close the native dialog. It gives us the top layer, an inert page and focus return.
  useIsoLayoutEffect(() => {
    const d = dialogRef.current;
    if (!d || !mounted) return;
    const ease = "cubic-bezier(0.2,0.8,0.3,1)";
    const shade = (from: number, to: number, duration: number) => {
      try {
        return d.animate([{ opacity: from }, { opacity: to }], { duration, pseudoElement: "::backdrop", fill: "forwards" });
      } catch {
        return null;
      }
    };
    if (open) {
      if (!d.open) {
        d.showModal();
        d.querySelector<HTMLInputElement>("[data-autofocus]")?.focus();
      }
      const a = d.animate?.(
        reduced
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ opacity: 0, transform: "translateY(-10px) scale(0.985)" }, { opacity: 1, transform: "none" }],
        { duration: 190, easing: ease },
      );
      const b = shade(0, 1, 160);
      return () => {
        a?.cancel();
        b?.cancel();
      };
    }
    const a = d.animate?.(
      reduced ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-6px)" }],
      { duration: 110, easing: "ease-in", fill: "forwards" },
    );
    shade(1, 0, 110);
    const done = () => {
      d.close();
      setMounted(false);
    };
    if (!a) return done();
    a.onfinish = done;
    return () => {
      a.onfinish = null;
      a.cancel();
    };
  }, [open, mounted, reduced]);

  useEffect(() => {
    if (!inline && open) return lockScroll();
  }, [inline, open]);

  const shell =
    "overflow-hidden bg-[var(--ro-surface,#ffffff)] text-[var(--ro-fg,#16181a)] text-start";

  if (inline)
    return (
      <div
        className={cn(
          shell,
          "h-[380px] w-full rounded-[var(--ro-radius,10px)] shadow-[0_0_0_1px_var(--ro-line,#d9dcdf),0_1px_2px_rgba(0,0,0,0.05)]",
          "[&:has(input:focus-visible)]:shadow-[0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_50%,transparent),0_1px_2px_rgba(0,0,0,0.05)]",
          className,
        )}
      >
        <Panel {...{ groups, search, placeholder, recent, onUsed, emptyActions, label }} inline />
      </div>
    );

  if (!mounted) return null;
  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        setOpen(false);
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Tab") return;
        const stops = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("input, button:not([disabled])"));
        const first = stops[0];
        const last = stops[stops.length - 1];
        if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }}
      className={cn(
        shell,
        "fixed inset-x-0 bottom-auto top-[min(14vh,120px)] m-0 mx-auto h-[min(440px,calc(100dvh-24px))] max-h-none w-[min(620px,calc(100vw-20px))] max-w-none rounded-[13px] border-0 p-0",
        "shadow-[0_0_0_1px_color-mix(in_srgb,var(--ro-fg,#16181a)_13%,transparent),0_3px_8px_-2px_rgba(0,0,0,0.16),0_32px_64px_-20px_rgba(0,0,0,0.45)]",
        "backdrop:bg-[rgba(8,10,12,0.38)] max-sm:top-2.5",
        className,
      )}
    >
      <Panel {...{ groups, search, placeholder, recent, onUsed, emptyActions, label }} close={() => setOpen(false)} inline={false} />
    </dialog>
  );
}

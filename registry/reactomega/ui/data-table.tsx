"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export type SortDirection = "asc" | "desc";
export interface SortState {
  column: string;
  direction: SortDirection;
}
type Cell = string | number | boolean | Date | null | undefined;

export interface DataTableColumn<T> {
  /** Unique id, used for sorting and saved widths. */
  id: string;
  header: string;
  /** The raw value: used for sorting, and shown as is when there is no `cell`. */
  value: (row: T) => Cell;
  /** How to show it. */
  cell?: (row: T) => ReactNode;
  /** "end" lines numbers up on the right with even digits. @default "start" */
  align?: "start" | "end";
  /** @default true */
  sortable?: boolean;
  /** Direction of the first click. Use "desc" where the biggest matters most. @default "asc" */
  sortFirst?: SortDirection;
  /** Starting width in px. Spare room is shared out until someone resizes. @default 140 */
  width?: number;
  /** @default 72 */
  minWidth?: number;
  /** Role in the narrow layout: heading, figure on the right, line under the heading, or only when opened. */
  narrow?: "title" | "figure" | "meta" | "detail";
}

export interface DataTableProps<T> {
  /** Names the table for everyone. Shown above it. */
  title: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  /** Short name of a row, for checkbox and expand labels. */
  getRowLabel: (row: T) => string;
  sort?: SortState | null;
  defaultSort?: SortState | null;
  onSortChange?: (sort: SortState | null) => void;
  /** Adds checkboxes. Shift-click or Shift with the arrow keys takes a run of rows. @default false */
  selectable?: boolean;
  selected?: string[];
  defaultSelected?: string[];
  onSelectedChange?: (ids: string[]) => void;
  /** Buttons for the bar that replaces the title while rows are selected. */
  bulkActions?: (ids: string[], clear: () => void) => ReactNode;
  /** Adds an expander to each row. */
  renderDetail?: (row: T) => ReactNode;
  /** @default "ready" */
  status?: "ready" | "loading" | "error";
  /** Shown with status "error". */
  errorText?: string;
  onRetry?: () => void;
  /** Shown when there are no rows. */
  empty?: ReactNode;
  /** Right side of the title line: a search field, a button. */
  toolbar?: ReactNode;
  /** Below this container width the table becomes a list. @default 560 */
  narrowBelow?: number;
  /** Any CSS length. The header stays put while rows scroll under it. */
  maxHeight?: number | string;
  className?: string;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const RING =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]";
const CHECK_W = 44;
const OPEN_W = 40;

function compare(a: Cell, b: Cell) {
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
  return Number(a) - Number(b);
}
const missing = (v: Cell) => v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));

function show<T>(c: DataTableColumn<T>, row: T): ReactNode {
  if (c.cell) return c.cell(row);
  const v = c.value(row);
  if (missing(v)) return <span className="text-[var(--ro-muted,#62676d)]">Not recorded</span>;
  if (v instanceof Date) return v.toLocaleDateString("en-US", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  if (typeof v === "number") return v.toLocaleString("en-US");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return v as string;
}

function Checkbox({
  checked,
  mixed = false,
  label,
  onToggle,
  onKeyDown,
  disabled,
  inputRef,
}: {
  checked: boolean;
  mixed?: boolean;
  label: string;
  onToggle: (shift: boolean) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  disabled?: boolean;
  inputRef?: (el: HTMLInputElement | null) => void;
}) {
  const own = useRef<HTMLInputElement | null>(null);
  const shift = useRef(false);
  useEffect(() => {
    if (own.current) own.current.indeterminate = mixed;
  }, [mixed]);
  const on = checked || mixed;
  return (
    <label
      className={cn("relative flex h-11 w-11 items-center justify-center", disabled ? "opacity-50" : "cursor-pointer")}
      // Shift-click would otherwise select the text in between.
      onMouseDown={(e) => {
        shift.current = e.shiftKey;
        if (e.shiftKey) e.preventDefault();
      }}
    >
      <input
        ref={(el) => {
          own.current = el;
          inputRef?.(el);
        }}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        data-row-check=""
        onChange={(e) => {
          onToggle(shift.current || (e.nativeEvent as MouseEvent).shiftKey === true);
          shift.current = false;
        }}
        onKeyDown={onKeyDown}
        className={cn(
          "m-0 h-[18px] w-[18px] cursor-[inherit] appearance-none rounded-[4px] border transition-colors duration-100",
          on
            ? "border-[var(--ro-accent,#16181a)] bg-[var(--ro-accent,#16181a)]"
            : "border-[var(--ro-muted,#62676d)] bg-[var(--ro-surface,#ffffff)]",
          RING,
        )}
      />
      <svg
        aria-hidden
        viewBox="0 0 18 18"
        className="pointer-events-none absolute h-[18px] w-[18px]"
        fill="none"
        stroke="var(--ro-accent-fg,#ffffff)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {mixed ? <path d="M5 9h8" /> : checked ? <path d="M4.8 9.4l2.8 2.8 5.6-6.2" /> : null}
      </svg>
    </label>
  );
}

const Chevron = ({ open }: { open: boolean }) => (
  <svg
    aria-hidden
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={cn("transition-transform duration-200 motion-reduce:transition-none", open ? "rotate-180" : "")}
  >
    <path d="M4 6l4 4 4-4" />
  </svg>
);

const Arrow = ({ dir, faint }: { dir: SortDirection; faint?: boolean }) => (
  <svg
    aria-hidden
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={cn(
      "shrink-0 transition-[transform,opacity] duration-200 motion-reduce:transition-none",
      dir === "desc" && "rotate-180",
      faint && "opacity-0 group-hover/sort:opacity-60 group-focus-visible/sort:opacity-60",
    )}
  >
    <path d="M6 10V2M2.5 5.2L6 2l3.5 3.2" />
  </svg>
);

/** Opens and closes by height, then leaves the page entirely. */
function Reveal({ open, id, children, reduced }: { open: boolean; id: string; children: ReactNode; reduced: boolean }) {
  const [there, setThere] = useState(open);
  const [wide, setWide] = useState(open);
  if (open && !there) setThere(true);
  useEffect(() => {
    if (!there) return;
    if (open) {
      const f = requestAnimationFrame(() => requestAnimationFrame(() => setWide(true)));
      return () => cancelAnimationFrame(f);
    }
    setWide(false);
    const t = setTimeout(() => setThere(false), reduced ? 0 : 220);
    return () => clearTimeout(t);
  }, [open, there, reduced]);
  if (!there) return null;
  return (
    <div
      id={id}
      className="grid"
      style={{ gridTemplateRows: wide ? "1fr" : "0fr", transition: reduced ? "none" : "grid-template-rows 200ms cubic-bezier(.2,.8,.2,1)" }}
    >
      <div
        className="min-h-0 overflow-hidden"
        style={{ opacity: wide ? 1 : 0, transition: reduced ? "none" : "opacity 160ms ease-out" }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * DataTable: sort, resize, select, expand, and stay readable on a phone.
 * It is a real table while there is room, with the header and first column held
 * in place, and turns into a list with the same features when there is not.
 */
export function DataTable<T>({
  title,
  columns,
  rows,
  getRowId,
  getRowLabel,
  sort,
  defaultSort = null,
  onSortChange,
  selectable = false,
  selected,
  defaultSelected,
  onSelectedChange,
  bulkActions,
  renderDetail,
  status = "ready",
  errorText = "This list did not load.",
  onRetry,
  empty = "Nothing here yet.",
  toolbar,
  narrowBelow = 560,
  maxHeight,
  className,
}: DataTableProps<T>) {
  const uid = useId();
  const reduced = usePrefersReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [sortInner, setSortInner] = useState<SortState | null>(defaultSort);
  const [selInner, setSelInner] = useState<string[]>(defaultSelected ?? []);
  const [open, setOpen] = useState<string[]>([]);
  const [sizes, setSizes] = useState<Record<string, number> | null>(null);
  const anchor = useRef<string | null>(null);
  const checks = useRef(new Map<string, HTMLInputElement>());
  const allCheck = useRef<HTMLInputElement | null>(null);

  useIsoLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    // clientWidth of the scroller leaves out a classic scrollbar.
    const read = () => setWidth(scroller.current?.clientWidth || el.clientWidth);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [status, rows.length]);
  const isNarrow = width > 0 && width < narrowBelow;

  /* Sorting */
  const activeSort = sort === undefined ? sortInner : sort;
  const setSort = (s: SortState | null) => {
    if (sort === undefined) setSortInner(s);
    onSortChange?.(s);
  };
  const cycle = (c: DataTableColumn<T>) => {
    const first = c.sortFirst ?? "asc";
    const second: SortDirection = first === "asc" ? "desc" : "asc";
    if (activeSort?.column !== c.id) setSort({ column: c.id, direction: first });
    else if (activeSort.direction === first) setSort({ column: c.id, direction: second });
    else setSort(null);
  };
  const sorted = useMemo(() => {
    const c = columns.find((k) => k.id === activeSort?.column);
    if (!c || !activeSort) return rows;
    const sign = activeSort.direction === "asc" ? 1 : -1;
    return rows
      .map((row, i) => ({ row, i, v: c.value(row) }))
      .sort((a, b) => {
        // Missing values go last whichever way you sort.
        const ma = missing(a.v);
        const mb = missing(b.v);
        if (ma || mb) return ma === mb ? a.i - b.i : ma ? 1 : -1;
        return compare(a.v, b.v) * sign || a.i - b.i;
      })
      .map((r) => r.row);
  }, [rows, columns, activeSort]);
  const ids = useMemo(() => sorted.map(getRowId), [sorted, getRowId]);

  /* Rows slide to their new place after a sort, so you can follow one. */
  const spots = useRef(new Map<string, number>());
  const order = `${activeSort?.column}:${activeSort?.direction}`;
  const lastOrder = useRef(order);
  useIsoLayoutEffect(() => {
    const els = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []);
    const next = new Map(els.map((e) => [e.dataset.row!, e.offsetTop]));
    if (lastOrder.current !== order && !reduced) {
      const v = scroller.current;
      const lo = v ? v.scrollTop - 400 : -Infinity;
      const hi = v ? v.scrollTop + v.clientHeight + 400 : Infinity;
      for (const e of els.slice(0, 300)) {
        const to = next.get(e.dataset.row!)!;
        const from = spots.current.get(e.dataset.row!);
        if (from === undefined || from === to || to < lo || to > hi) continue;
        const d = Math.max(-240, Math.min(240, from - to));
        e.animate?.([{ transform: `translateY(${d}px)` }, { transform: "none" }], {
          duration: 280,
          easing: "cubic-bezier(.2,.8,.2,1)",
        });
      }
    }
    lastOrder.current = order;
    spots.current = next;
  });

  /* Selection */
  const picked = selected ?? selInner;
  const pickedSet = useMemo(() => new Set(picked), [picked]);
  const setPicked = useCallback(
    (next: string[]) => {
      if (selected === undefined) setSelInner(next);
      onSelectedChange?.(next);
    },
    [selected, onSelectedChange],
  );
  const toggle = (id: string, shift: boolean) => {
    const on = !pickedSet.has(id);
    const next = new Set(picked);
    const from = anchor.current ? ids.indexOf(anchor.current) : -1;
    const run = shift && from >= 0 ? ids.slice(Math.min(from, ids.indexOf(id)), Math.max(from, ids.indexOf(id)) + 1) : [id];
    run.forEach((r) => (on ? next.add(r) : next.delete(r)));
    anchor.current = id;
    setPicked(ids.filter((i) => next.has(i)).concat(picked.filter((i) => !ids.includes(i) && next.has(i))));
  };
  const onCheckKey = (e: React.KeyboardEvent<HTMLInputElement>, id: string) => {
    if (e.key === " " && e.shiftKey) {
      e.preventDefault();
      toggle(id, true);
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const to = ids[ids.indexOf(id) + (e.key === "ArrowDown" ? 1 : -1)];
    if (!to) return;
    checks.current.get(to)?.focus();
    if (e.shiftKey) {
      const next = new Set(picked).add(id).add(to);
      anchor.current = to;
      setPicked(ids.filter((i) => next.has(i)).concat(picked.filter((i) => !ids.includes(i))));
    }
  };
  const visiblePicked = ids.filter((i) => pickedSet.has(i)).length;
  const all = ids.length > 0 && visiblePicked === ids.length;
  const clear = () => {
    // The button that was pressed is about to go, so hand focus on.
    const had = root.current?.querySelector("[data-bulk]")?.contains(document.activeElement);
    setPicked([]);
    anchor.current = null;
    if (had) requestAnimationFrame(() => allCheck.current?.focus());
  };

  /* Widths */
  const fixed = (selectable ? CHECK_W : 0) + (renderDetail ? OPEN_W : 0);
  const natural = columns.map((c) => c.width ?? 140);
  const sum = natural.reduce((a, b) => a + b, 0);
  const spare = Math.max(0, (width || sum + fixed) - fixed - sum);
  const widths = columns.map((c, i) => sizes?.[c.id] ?? Math.floor(natural[i] + (spare * natural[i]) / sum));
  const total = widths.reduce((a, b) => a + b, fixed);
  const filler = Math.max(0, width - total);
  const resize = (id: string, to: number) => {
    const c = columns.find((k) => k.id === id)!;
    const all = sizes ?? Object.fromEntries(columns.map((k, i) => [k.id, widths[i]]));
    setSizes({ ...all, [id]: Math.round(Math.min(800, Math.max(c.minWidth ?? 72, to))) });
  };
  const fit = (id: string) => {
    let w = 0;
    root.current?.querySelectorAll<HTMLElement>(`[data-fit="${CSS.escape(id)}"]`).forEach((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      w = Math.max(w, r.getBoundingClientRect().width);
    });
    if (w) resize(id, w + 40);
  };
  const grip = useRef<{ x: number; w: number; sign: number } | null>(null);

  const stickyStart = (offset: number): CSSProperties => ({ position: "sticky", insetInlineStart: offset });
  const onScroll = () => {
    const s = scroller.current;
    if (s) s.dataset.shifted = String(Math.abs(s.scrollLeft) > 1);
  };
  const toggleOpen = (id: string) => setOpen((o) => (o.includes(id) ? o.filter((i) => i !== id) : [...o, id]));

  const busy = status === "loading";
  const fresh = busy && rows.length === 0;
  const failed = status === "error";
  const blank = status === "ready" && rows.length === 0;
  const span = columns.length + (selectable ? 1 : 0) + (renderDetail ? 1 : 0) + 1;

  const message = failed ? (
    <div role="alert" className="px-4 py-12 text-center">
      <p className="m-0 text-[15px] font-medium">{errorText}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className={cn(
            "mt-4 h-10 rounded-[calc(var(--ro-radius,10px)*0.7)] border border-[var(--ro-muted,#62676d)] bg-[var(--ro-surface,#ffffff)] px-4 text-[14px] font-medium transition-transform duration-100 active:translate-y-px",
            RING,
          )}
        >
          Try again
        </button>
      ) : null}
    </div>
  ) : blank ? (
    <div className="px-4 py-12 text-center text-[15px] text-[var(--ro-muted,#62676d)]">{empty}</div>
  ) : null;

  const sel = visiblePicked || picked.length;
  const bar = (
    <div className="relative min-h-[52px]">
      <div
        className={cn(
          "flex min-h-[52px] flex-wrap items-center gap-x-4 gap-y-2 py-2 transition-opacity duration-150",
          sel > 0 && "pointer-events-none opacity-0",
        )}
        // Hidden from focus and readers while the bulk bar is in its place.
        ref={(el) => {
          if (el) el.toggleAttribute("inert", sel > 0);
        }}
      >
        <h3 id={`${uid}-title`} className="m-0 text-[16px] font-semibold leading-6">
          {title}
          {!fresh && !failed ? (
            <span className="ms-2 font-normal tabular-nums text-[var(--ro-muted,#62676d)]">{rows.length}</span>
          ) : null}
        </h3>
        {toolbar ? <div className="ms-auto flex min-w-0 items-center gap-2">{toolbar}</div> : null}
      </div>
      {sel > 0 ? (
        <div
          data-bulk
          role="group"
          aria-label="Actions for selected rows"
          className="absolute inset-0 flex items-center gap-2 rounded-[calc(var(--ro-radius,10px)*0.8)] bg-[var(--ro-accent,#16181a)] ps-4 pe-1.5 text-[14px] text-[var(--ro-accent-fg,#ffffff)]"
        >
          <span className="shrink-0 font-medium tabular-nums">{sel} selected</span>
          <div className="ms-auto flex min-w-0 items-center gap-1">
            {bulkActions?.(picked, clear)}
            <button
              type="button"
              onClick={clear}
              className="h-10 shrink-0 rounded-[6px] px-3 font-medium outline-none hover:bg-[color-mix(in_srgb,currentColor_14%,transparent)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[color:currentColor]"
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}
      <span className="sr-only" role="status">
        {sel > 0 ? `${sel} of ${rows.length} selected` : ""}
      </span>
      <span className="sr-only" role="status">
        {busy ? "Loading" : ""}
      </span>
    </div>
  );

  /* The list used when there is no room for columns. */
  const roleOf = (c: DataTableColumn<T>, i: number) => {
    if (c.narrow) return c.narrow;
    if (i === 0) return "title";
    const firstEnd = columns.findIndex((k, j) => j > 0 && k.align === "end" && !k.narrow);
    if (i === firstEnd && !columns.some((k) => k.narrow === "figure")) return "figure";
    return i <= 2 ? "meta" : "detail";
  };

  if (isNarrow) {
    const by = (r: string) => columns.filter((c, i) => roleOf(c, i) === r);
    const details = by("detail");
    const canOpen = details.length > 0 || !!renderDetail;
    return (
      <div ref={root} className={cn("w-full text-[var(--ro-fg,#16181a)]", className)}>
        {bar}
        <div className="flex items-center border-b border-[var(--ro-line,#d9dcdf)] pb-2 pt-1.5">
          {selectable ? (
            <span className="-ms-3">
              <Checkbox
                checked={all}
                mixed={!all && visiblePicked > 0}
                disabled={!ids.length || busy}
                label="Select all"
                inputRef={(el) => (allCheck.current = el)}
                onToggle={() => setPicked(all ? picked.filter((i) => !ids.includes(i)) : Array.from(new Set([...picked, ...ids])))}
              />
            </span>
          ) : null}
          <label className="ms-auto flex items-center gap-2 text-[14px] text-[var(--ro-muted,#62676d)]">
            Sort by
            <span className="relative">
              <select
                value={activeSort?.column ?? ""}
                onChange={(e) => {
                  const c = columns.find((k) => k.id === e.target.value);
                  setSort(c ? { column: c.id, direction: c.sortFirst ?? "asc" } : null);
                }}
                className={cn(
                  "h-10 max-w-[170px] appearance-none rounded-[6px] border border-[var(--ro-muted,#62676d)] bg-[var(--ro-surface,#ffffff)] pe-8 ps-3 text-[16px] text-[var(--ro-fg,#16181a)]",
                  RING,
                )}
              >
                <option value="">As listed</option>
                {columns
                  .filter((c) => c.sortable !== false)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.header}
                    </option>
                  ))}
              </select>
              <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--ro-fg,#16181a)]">
                <Chevron open={false} />
              </span>
            </span>
          </label>
          <button
            type="button"
            disabled={!activeSort}
            aria-label={activeSort?.direction === "desc" ? "Descending. Switch to ascending" : "Ascending. Switch to descending"}
            onClick={() => activeSort && setSort({ ...activeSort, direction: activeSort.direction === "asc" ? "desc" : "asc" })}
            className={cn("ms-1 flex h-10 w-10 items-center justify-center rounded-[6px] disabled:opacity-35", RING)}
          >
            <Arrow dir={activeSort?.direction ?? "asc"} />
          </button>
        </div>
        {message}
        {fresh ? (
          <div aria-hidden>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex justify-between border-b border-[var(--ro-line,#d9dcdf)] py-4">
                <span className="space-y-2">
                  <span className="block h-3.5 rounded-[3px] bg-[var(--ro-sunken,#f1f2f3)]" style={{ width: 150 - (i % 3) * 24 }} />
                  <span className="block h-3 rounded-[3px] bg-[var(--ro-sunken,#f1f2f3)]" style={{ width: 190 - (i % 2) * 40 }} />
                </span>
                <span className="block h-3.5 w-14 rounded-[3px] bg-[var(--ro-sunken,#f1f2f3)]" />
              </div>
            ))}
          </div>
        ) : null}
        {!failed && !fresh && !blank ? (
          <div
            ref={scroller}
            className="overflow-y-auto overflow-x-hidden"
            style={{ maxHeight, opacity: busy ? 0.55 : 1, transition: "opacity 150ms" }}
          >
            <ul aria-labelledby={`${uid}-title`} aria-busy={busy || undefined} className="relative m-0 list-none p-0">
              {sorted.map((row) => {
                const id = getRowId(row);
                const isOpen = open.includes(id);
                const body = (
                  <>
                    <span className="flex items-baseline justify-between gap-4">
                      <span className="min-w-0 break-words text-[15px] font-medium leading-[22px]">{by("title").map((c) => show(c, row))}</span>
                      <span className="shrink-0 text-end text-[15px] tabular-nums leading-[22px]">{by("figure").map((c) => show(c, row))}</span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap gap-x-4 text-[14px] leading-5 text-[var(--ro-muted,#62676d)]">
                      {by("meta").map((c) => (
                        <span key={c.id}>
                          <span className="sr-only">{c.header}: </span>
                          {show(c, row)}
                        </span>
                      ))}
                    </span>
                  </>
                );
                return (
                  <li
                    key={id}
                    data-row={id}
                    className={cn("border-b border-[var(--ro-line,#d9dcdf)]", pickedSet.has(id) && "bg-[color-mix(in_srgb,var(--ro-fg,#16181a)_7%,var(--ro-bg,#ffffff))]")}
                  >
                    <div className="flex items-start">
                      {selectable ? (
                        <span className="-ms-3 mt-[1px]">
                          <Checkbox
                            checked={pickedSet.has(id)}
                            label={`Select ${getRowLabel(row)}`}
                            inputRef={(el) => void (el ? checks.current.set(id, el) : checks.current.delete(id))}
                            onToggle={(s) => toggle(id, s)}
                            onKeyDown={(e) => onCheckKey(e, id)}
                          />
                        </span>
                      ) : null}
                      {canOpen ? (
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={isOpen ? `${uid}-${id}` : undefined}
                          onClick={() => toggleOpen(id)}
                          className={cn("flex min-w-0 flex-1 items-start gap-2 rounded-[4px] py-3 text-start focus-visible:-outline-offset-2", RING, "focus-visible:-outline-offset-2")}
                        >
                          <span className="block min-w-0 flex-1">{body}</span>
                          <span className="mt-[3px] shrink-0 text-[var(--ro-muted,#62676d)]">
                            <Chevron open={isOpen} />
                          </span>
                        </button>
                      ) : (
                        <div className="min-w-0 flex-1 py-3">{body}</div>
                      )}
                    </div>
                    <Reveal open={isOpen} id={`${uid}-${id}`} reduced={reduced}>
                      <div className={cn("pb-4", selectable && "ps-8")}>
                        {details.length ? (
                          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[14px] leading-5">
                            {details.map((c) => (
                              <div key={c.id} className="contents">
                                <dt className="text-[var(--ro-muted,#62676d)]">{c.header}</dt>
                                <dd className="m-0 min-w-0 break-words tabular-nums">{show(c, row)}</dd>
                              </div>
                            ))}
                          </dl>
                        ) : null}
                        {renderDetail ? <div className={cn("text-[14px]", details.length && "mt-3")}>{renderDetail(row)}</div> : null}
                      </div>
                    </Reveal>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    );
  }

  const cellBg = (on: boolean) =>
    on
      ? "bg-[color-mix(in_srgb,var(--ro-fg,#16181a)_7%,var(--ro-bg,#ffffff))]"
      : "bg-[var(--ro-bg,#ffffff)] group-hover/row:bg-[color-mix(in_srgb,var(--ro-fg,#16181a)_3%,var(--ro-bg,#ffffff))]";
  // Drawn only once something has scrolled underneath.
  const edge =
    "after:pointer-events-none after:absolute after:inset-y-0 after:start-full after:w-2 after:opacity-0 after:transition-opacity after:duration-150 after:content-[''] after:shadow-[inset_1px_0_0_var(--ro-line,#d9dcdf),inset_6px_0_6px_-6px_rgba(0,0,0,.22)] group-data-[shifted=true]/scroll:after:opacity-100";

  return (
    <div ref={root} className={cn("w-full text-[var(--ro-fg,#16181a)]", className)}>
      {bar}
      <div
        ref={scroller}
        onScroll={onScroll}
        role="region"
        aria-labelledby={`${uid}-title`}
        tabIndex={total > width + 1 || maxHeight ? 0 : undefined}
        className={cn("group/scroll relative overflow-auto border-y border-[var(--ro-line,#d9dcdf)]", RING)}
        style={{ maxHeight, overscrollBehaviorX: "contain" }}
      >
        <table
          aria-labelledby={`${uid}-title`}
          aria-busy={busy || undefined}
          className="border-separate border-spacing-0 text-[14px] leading-5"
          style={{ tableLayout: "fixed", width: Math.max(total, width || 0) || "100%" }}
        >
          <colgroup>
            {selectable ? <col style={{ width: CHECK_W }} /> : null}
            {columns.map((c, i) => (
              <col key={c.id} style={{ width: widths[i] }} />
            ))}
            {renderDetail ? <col style={{ width: OPEN_W }} /> : null}
            <col style={{ width: filler }} />
          </colgroup>
          <thead>
            <tr>
              {selectable ? (
                <th
                  scope="col"
                  className="top-0 z-30 border-b border-[var(--ro-line,#d9dcdf)] bg-[var(--ro-bg,#ffffff)] p-0"
                  style={stickyStart(0)}
                >
                  <Checkbox
                    checked={all}
                    mixed={!all && visiblePicked > 0}
                    disabled={!ids.length || busy || failed}
                    label="Select all rows"
                    inputRef={(el) => (allCheck.current = el)}
                    onToggle={() => setPicked(all ? picked.filter((i) => !ids.includes(i)) : Array.from(new Set([...picked, ...ids])))}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" && ids[0]) {
                        e.preventDefault();
                        checks.current.get(ids[0])?.focus();
                      }
                    }}
                  />
                </th>
              ) : null}
              {columns.map((c, i) => {
                const on = activeSort?.column === c.id;
                const end = c.align === "end";
                const canSort = c.sortable !== false;
                return (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={on ? (activeSort!.direction === "asc" ? "ascending" : "descending") : canSort ? "none" : undefined}
                    className={cn(
                      "group/head h-11 border-b border-[var(--ro-line,#d9dcdf)] bg-[var(--ro-bg,#ffffff)] p-0 text-[13px] font-medium",
                      i === 0 ? cn("z-30", edge) : "z-20",
                    )}
                    style={{ position: "sticky", top: 0, ...(i === 0 ? { insetInlineStart: selectable ? CHECK_W : 0 } : null) }}
                  >
                    {canSort ? (
                      <button
                        type="button"
                        onClick={() => cycle(c)}
                        className={cn(
                          "group/sort flex h-11 w-full items-center gap-1.5 rounded-[4px] px-3 text-start",
                          end && "flex-row-reverse",
                          on ? "text-[var(--ro-fg,#16181a)]" : "text-[var(--ro-muted,#62676d)] hover:text-[var(--ro-fg,#16181a)]",
                          RING,
                          "focus-visible:-outline-offset-2",
                        )}
                      >
                        <span data-fit={c.id} className="truncate">
                          {c.header}
                        </span>
                        <Arrow dir={on ? activeSort!.direction : (c.sortFirst ?? "asc")} faint={!on} />
                      </button>
                    ) : (
                      <span className={cn("flex h-11 items-center px-3 text-[var(--ro-muted,#62676d)]", end && "justify-end")}>
                        <span data-fit={c.id} className="truncate">
                          {c.header}
                        </span>
                      </span>
                    )}
                    <span
                      role="separator"
                      tabIndex={0}
                      aria-orientation="vertical"
                      aria-label={`Width of ${c.header}`}
                      aria-valuenow={widths[i]}
                      aria-valuemin={c.minWidth ?? 72}
                      aria-valuemax={800}
                      aria-valuetext={`${widths[i]} pixels`}
                      className="group/grip absolute inset-y-0 end-0 z-10 flex w-3 cursor-col-resize items-center justify-end outline-none"
                      style={{ touchAction: "none" }}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        grip.current = {
                          x: e.clientX,
                          w: widths[i],
                          sign: getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1,
                        };
                      }}
                      onPointerMove={(e) => {
                        const g = grip.current;
                        if (g) resize(c.id, g.w + (e.clientX - g.x) * g.sign);
                      }}
                      onPointerUp={() => (grip.current = null)}
                      onPointerCancel={() => (grip.current = null)}
                      onDoubleClick={() => fit(c.id)}
                      onKeyDown={(e) => {
                        const by = e.shiftKey ? 40 : 8;
                        const sign = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
                        if (e.key === "ArrowRight") resize(c.id, widths[i] + by * sign);
                        else if (e.key === "ArrowLeft") resize(c.id, widths[i] - by * sign);
                        else if (e.key === "Enter") fit(c.id);
                        else return;
                        e.preventDefault();
                      }}
                    >
                      <span className="h-4 w-px bg-[var(--ro-line,#d9dcdf)] transition-[height,background-color] duration-100 group-hover/grip:h-full group-hover/grip:w-0.5 group-hover/grip:bg-[var(--ro-fg,#16181a)] group-focus-visible/grip:h-full group-focus-visible/grip:w-[3px] group-focus-visible/grip:bg-[var(--ro-fg,#16181a)] group-active/grip:h-full group-active/grip:w-0.5 group-active/grip:bg-[var(--ro-fg,#16181a)]" />
                    </span>
                  </th>
                );
              })}
              {renderDetail ? (
                <th scope="col" className="sticky top-0 z-20 border-b border-[var(--ro-line,#d9dcdf)] bg-[var(--ro-bg,#ffffff)] p-0">
                  <span className="sr-only">Details</span>
                </th>
              ) : null}
              <td aria-hidden className="sticky top-0 z-20 border-b border-[var(--ro-line,#d9dcdf)] bg-[var(--ro-bg,#ffffff)] p-0" />
            </tr>
          </thead>
          <tbody style={{ opacity: busy && !fresh ? 0.55 : 1, transition: "opacity 150ms" }}>
            {message ? (
              <tr>
                <td colSpan={span} className="p-0">
                  <div style={{ position: "sticky", insetInlineStart: 0, width: width || "100%" }}>{message}</div>
                </td>
              </tr>
            ) : fresh ? (
              Array.from({ length: 6 }, (_, r) => (
                <tr key={r} aria-hidden>
                  {selectable ? (
                    <td className="h-12 border-b border-[var(--ro-line,#d9dcdf)] p-0">
                      <span className="mx-auto block h-[18px] w-[18px] rounded-[4px] bg-[var(--ro-sunken,#f1f2f3)]" />
                    </td>
                  ) : null}
                  {columns.map((c, i) => (
                    <td key={c.id} className="h-12 border-b border-[var(--ro-line,#d9dcdf)] px-3">
                      <span
                        className={cn("block h-3.5 rounded-[3px] bg-[var(--ro-sunken,#f1f2f3)]", c.align === "end" && "ms-auto")}
                        style={{ width: `${c.align === "end" ? 45 : [78, 60, 88, 52][(r + i) % 4]}%` }}
                      />
                    </td>
                  ))}
                  {renderDetail ? <td className="border-b border-[var(--ro-line,#d9dcdf)]" /> : null}
                  <td className="border-b border-[var(--ro-line,#d9dcdf)] p-0" />
                </tr>
              ))
            ) : (
              sorted.map((row) => {
                const id = getRowId(row);
                const on = pickedSet.has(id);
                const isOpen = open.includes(id);
                const line = isOpen ? "border-transparent" : "border-[var(--ro-line,#d9dcdf)]";
                const cell = cn("border-b", line, cellBg(on));
                return [
                  <tr key={id} data-row={id} className="group/row">
                    {selectable ? (
                      <td className={cn("z-10 p-0", cell)} style={stickyStart(0)}>
                        <Checkbox
                          checked={on}
                          label={`Select ${getRowLabel(row)}`}
                          inputRef={(el) => void (el ? checks.current.set(id, el) : checks.current.delete(id))}
                          onToggle={(s) => toggle(id, s)}
                          onKeyDown={(e) => onCheckKey(e, id)}
                        />
                      </td>
                    ) : null}
                    {columns.map((c, i) => {
                      const inner = (
                        <span data-fit={c.id} className={cn("block truncate", c.align === "end" && "text-end tabular-nums")}>
                          {show(c, row)}
                        </span>
                      );
                      return i === 0 ? (
                        <th
                          key={c.id}
                          scope="row"
                          className={cn("z-10 h-12 px-3 text-start font-medium", cell, edge)}
                          style={stickyStart(selectable ? CHECK_W : 0)}
                        >
                          {inner}
                        </th>
                      ) : (
                        <td key={c.id} className={cn("h-12 px-3", cell)}>
                          {inner}
                        </td>
                      );
                    })}
                    {renderDetail ? (
                      <td className={cn("p-0", cell)}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={isOpen ? `${uid}-${id}` : undefined}
                          aria-label={`Details of ${getRowLabel(row)}`}
                          onClick={() => toggleOpen(id)}
                          className={cn(
                            "flex h-10 w-10 items-center justify-center rounded-[6px] text-[var(--ro-muted,#62676d)] hover:text-[var(--ro-fg,#16181a)]",
                            RING,
                            "focus-visible:-outline-offset-2",
                          )}
                        >
                          <Chevron open={isOpen} />
                        </button>
                      </td>
                    ) : null}
                    <td aria-hidden className={cn("p-0", cell)} />
                  </tr>,
                  renderDetail ? (
                    <DetailRow key={`${id}-detail`} open={isOpen} span={span} id={`${uid}-${id}`} width={width} reduced={reduced} indent={selectable ? CHECK_W : 0} on={on}>
                      {isOpen ? renderDetail(row) : null}
                    </DetailRow>
                  ) : null,
                ];
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DetailRow({
  open,
  span,
  id,
  width,
  reduced,
  indent,
  on,
  children,
}: {
  open: boolean;
  span: number;
  id: string;
  width: number;
  reduced: boolean;
  indent: number;
  on: boolean;
  children: ReactNode;
}) {
  const [there, setThere] = useState(open);
  // Keep the last content while it closes.
  const held = useRef<ReactNode>(children);
  if (open) held.current = children;
  if (open && !there) setThere(true);
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => setThere(false), reduced ? 0 : 240);
    return () => clearTimeout(t);
  }, [open, reduced]);
  if (!there && !open) return null;
  return (
    <tr>
      <td
        colSpan={span}
        className={cn("border-b border-[var(--ro-line,#d9dcdf)] p-0", on && "bg-[color-mix(in_srgb,var(--ro-fg,#16181a)_7%,var(--ro-bg,#ffffff))]")}
      >
        <div style={{ position: "sticky", insetInlineStart: 0, width: width || "100%" }}>
          <DetailReveal open={open} id={id} reduced={reduced}>
            <div className="px-3 pb-4 pt-0.5" style={{ marginInlineStart: indent }}>
              {held.current}
            </div>
          </DetailReveal>
        </div>
      </td>
    </tr>
  );
}

/** Same motion as Reveal, but starts closed so a new row can open into place. */
function DetailReveal({ open, id, children, reduced }: { open: boolean; id: string; children: ReactNode; reduced: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <Reveal open={ready && open} id={id} reduced={reduced}>
      {children}
    </Reveal>
  );
}

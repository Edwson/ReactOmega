"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export type ToastTone = "neutral" | "good" | "bad" | "busy";

export interface ToastAction {
  label: string;
  /** Runs on click. The toast closes afterwards unless `keepOpen` is set. */
  onClick: () => void;
  /** Leave the toast up after the click, for example while retrying. @default false */
  keepOpen?: boolean;
}

export interface ToastOptions {
  /** Reuse an id to change a toast that is already up. */
  id?: string;
  /** Second line, in plain words. */
  description?: string;
  /** Picks the icon and how urgently it is announced. "bad" interrupts, the rest wait. @default "neutral" */
  tone?: ToastTone;
  /** One button, such as Undo. */
  action?: ToastAction;
  /** Milliseconds on screen. `Infinity` stays until dismissed. Defaults to 5000, 8000 with an action, and no limit for "bad" and "busy". */
  duration?: number;
  /** Which `<Toaster id>` shows it, if a page has more than one. */
  toaster?: string;
  /** Runs once when the toast goes away, with the reason. */
  onClose?: (reason: "timeout" | "dismiss" | "action") => void;
}

export interface ToastPromiseOptions<T> {
  /** Title while the work runs. */
  loading: string;
  /** Title once it worked. */
  success: string | ((value: T) => string);
  /** Title if it failed. */
  error: string | ((reason: unknown) => string);
  /** Second line for each stage. */
  descriptions?: { loading?: string; success?: string; error?: string };
  /** Label of the retry button. Shown only when `task` is a function. @default "Try again" */
  retryLabel?: string;
  /** An action offered after success, such as Undo. */
  successAction?: ToastAction;
  toaster?: string;
}

interface ToastRecord extends ToastOptions {
  id: string;
  title: string;
  tone: ToastTone;
  duration: number;
  version: number;
  leaving?: "fade" | "left" | "right";
}

/* ---------------------------------------------------------------- store -- */

let records: ToastRecord[] = [];
let counter = 0;
const listeners = new Set<() => void>();
const NONE: ToastRecord[] = [];
const LEAVE_MS = 220;

function publish(next: ToastRecord[]) {
  records = next;
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function show(title: string, options: ToastOptions = {}): string {
  const id = options.id ?? `toast-${++counter}`;
  const tone = options.tone ?? "neutral";
  const old = records.find((r) => r.id === id && !r.leaving);
  const duration =
    options.duration ?? (tone === "bad" || tone === "busy" ? Infinity : options.action ? 8000 : 5000);
  const record: ToastRecord = { ...options, id, title, tone, duration, version: (old?.version ?? 0) + 1 };
  publish(old ? records.map((r) => (r === old ? record : r)) : [record, ...records.filter((r) => r.id !== id)]);
  return id;
}

function close(id: string, reason: "timeout" | "dismiss" | "action", how: "fade" | "left" | "right" = "fade") {
  const record = records.find((r) => r.id === id);
  if (!record || record.leaving) return;
  const gone: ToastRecord = { ...record, leaving: how };
  publish(records.map((r) => (r === record ? gone : r)));
  record.onClose?.(reason);
  setTimeout(() => publish(records.filter((r) => r !== gone)), LEAVE_MS);
}

function promise<T>(task: Promise<T> | (() => Promise<T>), o: ToastPromiseOptions<T>): string {
  const id = `toast-${++counter}`;
  const run = () => {
    show(o.loading, { id, tone: "busy", description: o.descriptions?.loading, toaster: o.toaster });
    let work: Promise<T>;
    try {
      work = typeof task === "function" ? task() : task;
    } catch (reason) {
      work = Promise.reject(reason);
    }
    work.then(
      (value) =>
        show(typeof o.success === "function" ? o.success(value) : o.success, {
          id,
          tone: "good",
          description: o.descriptions?.success,
          action: o.successAction,
          toaster: o.toaster,
        }),
      (reason) =>
        show(typeof o.error === "function" ? o.error(reason) : o.error, {
          id,
          tone: "bad",
          description: o.descriptions?.error,
          action:
            typeof task === "function"
              ? { label: o.retryLabel ?? "Try again", onClick: run, keepOpen: true }
              : undefined,
          toaster: o.toaster,
        }),
    );
  };
  run();
  return id;
}

/**
 * Show a toast from anywhere. Returns its id.
 *
 * ```ts
 * toast("Order marked as collected", { action: { label: "Undo", onClick: restore } });
 * toast.promise(() => save(), { loading: "Saving", success: "Saved", error: "Could not save" });
 * ```
 */
export const toast = Object.assign(show, {
  /** Confirms something worked. */
  success: (title: string, options?: ToastOptions) => show(title, { ...options, tone: "good" }),
  /** Reports a failure. Stays up until dismissed and is announced at once. */
  error: (title: string, options?: ToastOptions) => show(title, { ...options, tone: "bad" }),
  /** Follows a task from start to finish in one toast. Pass a function to get a retry button on failure. */
  promise,
  /** Close one toast, or all of them. */
  dismiss: (id?: string) => (id ? [id] : records.map((r) => r.id)).forEach((x) => close(x, "dismiss")),
});

/* --------------------------------------------------------------- styles -- */

const CSS = `
.ro-toast-li{transition:transform 320ms cubic-bezier(.22,.9,.28,1),opacity 200ms ease}
.ro-toast-li[data-still]{transition:opacity 160ms ease}
.ro-toast-card{background:var(--ro-surface,#fff);color:var(--ro-fg,#16181a);border-radius:var(--ro-radius,10px);
box-shadow:0 0 0 1px var(--ro-line,#d9dcdf),inset 0 1px 0 rgba(255,255,255,.07),0 1px 1px rgba(12,14,16,.05),0 3px 6px -2px rgba(12,14,16,.08),0 14px 28px -12px rgba(12,14,16,.22);
transition:transform 260ms cubic-bezier(.22,.9,.28,1),opacity 200ms ease}
.ro-toast-card[data-drag]{transition:none}
.ro-toast-body{transition:opacity 180ms ease}
.ro-toast-ring{transform-origin:10px 10px;transition:stroke-dashoffset 260ms ease}
.ro-toast-ring[data-busy]{animation:ro-toast-turn 900ms linear infinite}
.ro-toast-ring[data-busy][data-still]{animation-duration:3600ms;animation-timing-function:steps(8)}
.ro-toast-mark{stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset 240ms cubic-bezier(.3,.7,.3,1) 120ms}
.ro-toast-mark[data-on]{stroke-dashoffset:0}
.ro-toast-mark:not([data-on]){opacity:0}
@keyframes ro-toast-turn{to{transform:rotate(360deg)}}
`;

const focusRing =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** One drawing for every state, so a saving ring closes and turns into a tick rather than being swapped out. */
function Glyph({ tone, still }: { tone: ToastTone; still: boolean }) {
  if (tone === "neutral") return null;
  const colour = tone === "good" ? "var(--ro-good,#0b7a4b)" : tone === "bad" ? "var(--ro-bad,#c2281d)" : "var(--ro-muted,#62676d)";
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 20 20" fill="none" stroke={colour} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <circle cx="10" cy="10" r="7.6" opacity={tone === "busy" ? 0.22 : 0} />
      <circle
        className="ro-toast-ring"
        data-busy={tone === "busy" ? "" : undefined}
        data-still={still ? "" : undefined}
        cx="10"
        cy="10"
        r="7.6"
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={tone === "busy" ? 0.72 : 0}
      />
      <path className="ro-toast-mark" data-on={tone === "good" ? "" : undefined} d="m6.7 10.3 2.3 2.2 4.4-4.8" pathLength={1} />
      <path className="ro-toast-mark" data-on={tone === "bad" ? "" : undefined} d="M10 6.2v4.4M10 13.6v.05" pathLength={1} />
    </svg>
  );
}

/* -------------------------------------------------------------- toaster -- */

export interface ToasterProps {
  /** Only show toasts sent with the same `toaster` option. */
  id?: string;
  /** Corner or edge of the screen. @default "bottom-right" */
  position?: "bottom-right" | "bottom-center" | "bottom-left" | "top-right" | "top-center" | "top-left";
  /** How many show in the closed stack. @default 3 */
  max?: number;
  /** Key that moves focus to the newest toast, and back again. @default "F6" */
  hotkey?: string;
  /** Name of the region for screen readers. @default "Notifications" */
  label?: string;
  /** Text of the close button for screen readers. @default "Dismiss" */
  dismissLabel?: string;
  /** Pass `absolute` to pin the stack to a positioned parent instead of the window. */
  className?: string;
}

const PLACE: Record<NonNullable<ToasterProps["position"]>, string> = {
  "bottom-right": "bottom-0 right-0",
  "bottom-center": "bottom-0 left-1/2 -translate-x-1/2",
  "bottom-left": "bottom-0 left-0",
  "top-right": "top-0 right-0",
  "top-center": "top-0 left-1/2 -translate-x-1/2",
  "top-left": "top-0 left-0",
};

const GAP = 10;
const PEEK = 9;

/**
 * Toaster: put one near the root of the app, then call `toast()` from anywhere.
 * The stack opens on hover, tap or keyboard focus, and every timer waits while it is open
 * or the tab is hidden. It never takes focus by itself; F6 goes there and comes back.
 */
export function Toaster({
  id: toasterId,
  position = "bottom-right",
  max = 3,
  hotkey = "F6",
  label = "Notifications",
  dismissLabel = "Dismiss",
  className,
}: ToasterProps) {
  const still = usePrefersReducedMotion();
  const all = useSyncExternalStore(subscribe, () => records, () => NONE);
  const list = all.filter((r) => r.toaster === toasterId);
  const live = list.filter((r) => !r.leaving);

  const region = useRef<HTMLElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [over, setOver] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const open = (over || focused) && live.length > 0;

  /* Announce: polite for news, assertive for failures. The regions stay mounted so readers notice changes. */
  const heard = useRef(new Map<string, number>());
  const [spoken, setSpoken] = useState<{ key: string; text: string; urgent: boolean }[]>([]);
  useEffect(() => {
    const fresh = live.filter((r) => heard.current.get(r.id) !== r.version);
    if (!fresh.length) return;
    fresh.forEach((r) => heard.current.set(r.id, r.version));
    setSpoken((old) =>
      [
        ...old,
        ...fresh.reverse().map((r) => ({
          key: `${r.id}-${r.version}`,
          urgent: r.tone === "bad",
          text: [r.title, r.description, r.action && `${r.action.label}: press ${hotkey} to reach it`].filter(Boolean).join(". "),
        })),
      ].slice(-4),
    );
  });

  useEffect(() => {
    if (live.length) return;
    setOver(false);
    setFocused(false);
  }, [live.length]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const goBack = useCallback(() => {
    const el = cameFrom.current;
    if (el?.isConnected) el.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
  }, []);

  const has = live.length > 0;
  useEffect(() => {
    if (!has) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== hotkey || e.defaultPrevented) return;
      e.preventDefault();
      if (region.current?.contains(document.activeElement)) return goBack();
      region.current?.querySelector<HTMLElement>("[data-ro-toast]:not([data-leaving])")?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [has, hotkey, goBack]);

  /* A tap opens the stack on touch screens; a tap elsewhere closes it. */
  useEffect(() => {
    if (!over) return;
    const onDown = (e: PointerEvent) => {
      if (!region.current?.contains(e.target as Node)) setOver(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [over]);

  /* If the toast holding focus is going away, hand focus to its neighbour or back to the page. */
  const remove = useCallback(
    (id: string, reason: "timeout" | "dismiss" | "action", how?: "fade" | "left" | "right") => {
      const items = Array.from(region.current?.querySelectorAll<HTMLElement>("[data-ro-toast]:not([data-leaving])") ?? []);
      const at = items.findIndex((el) => el.dataset.roToast === id);
      if (at >= 0 && items[at].contains(document.activeElement)) {
        const next = items[at + 1] ?? items[at - 1];
        if (next && reason === "dismiss") next.focus({ preventScroll: true });
        else goBack();
      }
      close(id, reason, how);
    },
    [goBack],
  );

  const measure = useCallback((id: string, h: number) => {
    setHeights((old) => (old[id] === h ? old : { ...old, [id]: h }));
  }, []);

  const top = position.startsWith("top");
  const front = live.length ? (heights[live[0].id] ?? 0) : 0;
  let run = 0;
  const offsets = new Map<string, number>();
  live.forEach((r) => {
    offsets.set(r.id, run);
    run += (heights[r.id] ?? 0) + GAP;
  });
  const total = open ? Math.max(0, run - GAP) : front + Math.min(live.length - 1, max - 1) * PEEK;

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {[false, true].map((urgent) => (
        <div
          key={String(urgent)}
          role={urgent ? "alert" : "status"}
          aria-live={urgent ? "assertive" : "polite"}
          aria-atomic="false"
          className="sr-only"
        >
          {spoken.filter((s) => s.urgent === urgent).map((s) => <p key={s.key}>{s.text}</p>)}
        </div>
      ))}
      <section
        ref={region}
        aria-label={`${label} (${hotkey})`}
        className={cn(
          "pointer-events-none fixed z-[100] w-full max-w-[388px] p-4",
          PLACE[position],
          className,
        )}
        style={{
          margin: 0, // a parent that spaces its children must not move it
          paddingBottom: top ? undefined : "max(16px, env(safe-area-inset-bottom))",
          paddingTop: top ? "max(16px, env(safe-area-inset-top))" : undefined,
        }}
      >
        <ol
          className="relative m-0 list-none p-0"
          style={{ height: Math.max(0, total), pointerEvents: has ? "auto" : "none" }}
          onPointerEnter={(e) => e.pointerType !== "touch" && setOver(true)}
          onPointerLeave={(e) => e.pointerType !== "touch" && setOver(false)}
          onPointerUp={(e) => e.pointerType === "touch" && setOver(true)}
          onFocus={(e) => {
            const from = e.relatedTarget as HTMLElement | null;
            if (from && !region.current?.contains(from)) cameFrom.current = from;
            else if (!from && !region.current?.contains(cameFrom.current)) cameFrom.current ??= null;
            setFocused((e.target as HTMLElement).matches(":focus-visible"));
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            const el = (e.target as HTMLElement).closest<HTMLElement>("[data-ro-toast]");
            if (!el) return;
            e.preventDefault();
            e.stopPropagation();
            remove(el.dataset.roToast!, "dismiss");
          }}
        >
          {list.map((r) => {
            const i = live.indexOf(r);
            return (
              <ToastItem
                key={r.id}
                record={r}
                index={i}
                depth={live.length}
                top={top}
                side={position.endsWith("left") ? "left" : position.endsWith("right") ? "right" : "both"}
                open={open}
                offset={offsets.get(r.id) ?? 0}
                front={front}
                max={max}
                paused={open || hidden || i >= max}
                still={still}
                dismissLabel={dismissLabel}
                onMeasure={measure}
                onRemove={remove}
              />
            );
          })}
        </ol>
      </section>
    </>
  );
}

interface ToastItemProps {
  record: ToastRecord;
  index: number;
  depth: number;
  top: boolean;
  side: "left" | "right" | "both";
  open: boolean;
  offset: number;
  front: number;
  max: number;
  paused: boolean;
  still: boolean;
  dismissLabel: string;
  onMeasure: (id: string, height: number) => void;
  onRemove: (id: string, reason: "timeout" | "dismiss" | "action", how?: "fade" | "left" | "right") => void;
}

function ToastItem({
  record: r,
  index,
  depth,
  top,
  side,
  open,
  offset,
  front,
  max,
  paused,
  still,
  dismissLabel,
  onMeasure,
  onRemove,
}: ToastItemProps) {
  const body = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [entered, setEntered] = useState(false);
  const last = useRef({ index: 0, offset: 0, height: 0 });

  useIsoLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const read = () => onMeasure(r.id, el.offsetHeight);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [r.id, onMeasure]);

  useEffect(() => {
    // Commit the starting position first, then move.
    card.current?.getBoundingClientRect();
    const f = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(f);
  }, []);

  /* The clock. Whatever is left when it pauses is what remains when it resumes, and never under a second. */
  const left = useRef(r.duration);
  useEffect(() => {
    left.current = r.duration;
  }, [r.version, r.duration]);
  useEffect(() => {
    if (paused || r.leaving || !Number.isFinite(r.duration)) return;
    const started = performance.now();
    const t = setTimeout(() => onRemove(r.id, "timeout"), left.current);
    return () => {
      clearTimeout(t);
      left.current = Math.max(1000, left.current - (performance.now() - started));
    };
  }, [paused, r.leaving, r.version, r.duration, r.id, onRemove]);

  /* Swipe */
  const swipe = useRef<{ id: number; x: number; y: number; t: number; dx: number; v: number; on: boolean } | null>(null);
  const allowed = (dx: number) => side === "both" || (side === "right" ? dx > 0 : dx < 0);
  const setX = (dx: number, dragging: boolean) => {
    const el = card.current;
    if (!el) return;
    el.toggleAttribute("data-drag", dragging);
    el.style.transform = dx ? `translateX(${dx}px)` : "";
    el.style.opacity = dx && allowed(dx) ? String(Math.max(0.25, 1 - Math.abs(dx) / 420)) : "";
  };
  const endSwipe = (cancelled: boolean) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s?.on) return;
    const width = card.current?.offsetWidth ?? 340;
    if (!cancelled && allowed(s.dx) && (Math.abs(s.dx) > width * 0.38 || (Math.abs(s.v) > 0.45 && allowed(s.v)))) {
      card.current?.removeAttribute("data-drag");
      onRemove(r.id, "dismiss", s.dx > 0 ? "right" : "left");
    } else setX(0, false);
  };

  if (index >= 0) last.current = { index, offset, height: front };
  const at = r.leaving ? last.current : { index, offset, height: front };
  const dir = top ? 1 : -1;
  const behind = !open && at.index > 0;
  const scale = behind ? 1 - at.index * 0.045 : 1;
  // Scaling shrinks towards the edge the stack sits on, so add back what the far edge lost.
  const y = open ? at.offset : at.index * PEEK + at.height * (1 - scale);
  const visible = entered && !r.leaving && (open || at.index < max);

  // A long action goes under the text, where it does not squeeze it.
  const roomy = (r.action?.label.length ?? 0) > 11;
  const action = r.action ? (
    <button
      type="button"
      className={cn(
        roomy ? "mt-2.5 max-w-full" : "-my-1 shrink-0",
        "relative h-8 truncate rounded-[7px] border border-[color:var(--ro-line,#d9dcdf)] bg-transparent px-2.5 text-[13px] font-medium text-[color:var(--ro-fg,#16181a)]",
        "transition-[background-color,transform] duration-150 after:absolute after:-inset-1 after:content-[''] hover:bg-[var(--ro-sunken,#f1f2f3)] active:translate-y-px",
        focusRing,
      )}
      onClick={() => {
        const action = r.action!;
        if (!action.keepOpen) onRemove(r.id, "action");
        action.onClick();
      }}
    >
      {r.action.label}
    </button>
  ) : null;

  let transform = `translateY(${dir * y}px) scale(${scale})`;
  if (!still && !entered) transform = `translateY(${-dir * 28}px)`;
  if (!still && r.leaving === "fade") transform = `translateY(${dir * y}px) scale(${scale * 0.97})`;

  return (
    <li
      data-ro-toast={r.id}
      data-leaving={r.leaving ? "" : undefined}
      data-still={still ? "" : undefined}
      tabIndex={r.leaving ? -1 : 0}
      aria-hidden={r.leaving ? true : undefined}
      className={cn("ro-toast-li absolute inset-x-0 m-0 rounded-[var(--ro-radius,10px)]", top ? "top-0 origin-top" : "bottom-0 origin-bottom", focusRing)}
      style={{
        transform,
        opacity: visible ? 1 : 0,
        zIndex: depth - at.index + 1,
        pointerEvents: r.leaving || (!open && at.index >= max) ? "none" : undefined,
      }}
    >
      <div
        ref={card}
        className="ro-toast-card relative select-none overflow-hidden"
        style={{
          touchAction: "pan-y",
          height: behind && at.height ? at.height : undefined,
          ...(r.leaving && r.leaving !== "fade" && !still
            ? { transform: `translateX(${r.leaving === "right" ? 115 : -115}%)`, opacity: 0 }
            : null),
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
          swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, v: 0, on: false };
        }}
        onPointerMove={(e) => {
          const s = swipe.current;
          if (!s || s.id !== e.pointerId) return;
          const dx = e.clientX - s.x;
          if (!s.on) {
            if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - s.y)) return;
            s.on = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          const dt = Math.max(1, e.timeStamp - s.t);
          s.v = s.v * 0.4 + ((dx - s.dx) / dt) * 0.6;
          s.t = e.timeStamp;
          s.dx = dx;
          // The wrong way pulls back harder the further it goes.
          setX(allowed(dx) ? dx : (dx * 24) / (24 + Math.abs(dx)), true);
        }}
        onPointerUp={() => endSwipe(false)}
        onPointerCancel={() => endSwipe(true)}
      >
        <div
          ref={body}
          className="ro-toast-body flex items-start gap-3 py-3 pl-4 pr-2"
          style={{ opacity: behind ? 0 : 1 }}
        >
          <Glyph tone={r.tone} still={still} />
          <div className="min-w-0 flex-1 py-px">
            <p className="m-0 text-sm font-medium leading-5 [overflow-wrap:anywhere]">{r.title}</p>
            {r.description ? (
              <p className="m-0 mt-0.5 text-[13px] leading-[18px] text-[color:var(--ro-muted,#62676d)] [overflow-wrap:anywhere]">
                {r.description}
              </p>
            ) : null}
            {roomy ? action : null}
          </div>
          {roomy ? null : action}
          <button
            type="button"
            aria-label={`${dismissLabel}: ${r.title}`}
            className={cn(
              "relative -my-1 grid h-8 w-8 shrink-0 place-items-center rounded-[7px] text-[color:var(--ro-muted,#62676d)]",
              "transition-colors duration-150 after:absolute after:-inset-1 after:content-[''] hover:bg-[var(--ro-sunken,#f1f2f3)] hover:text-[color:var(--ro-fg,#16181a)]",
              focusRing,
            )}
            onClick={() => onRemove(r.id, "dismiss")}
          >
            <svg aria-hidden width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="m3 3 8 8M11 3l-8 8" />
            </svg>
          </button>
        </div>
      </div>
    </li>
  );
}

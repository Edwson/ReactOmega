"use client";

import { cloneElement, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface SheetProps {
  /** Open state, if you control it. Setting it to false always closes, whatever `guard` says. */
  open?: boolean;
  /** @default false */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The button that opens it. */
  trigger?: React.ReactElement<{ onClick?: React.MouseEventHandler }>;
  /** Heading, and the name of the dialog. */
  title: React.ReactNode;
  /** One line under the heading. */
  description?: React.ReactNode;
  children: React.ReactNode;
  /** Pinned to the bottom edge at every height. The function form is given `close`; `close(true)` skips the guard. */
  footer?: React.ReactNode | ((close: (force?: boolean) => void) => React.ReactNode);
  /** Resting heights on a phone, low to high. Up to 1 is a share of the screen, above 1 is pixels. Leave out to fit the content. */
  snapPoints?: number[];
  /** Index of the resting height, if you control it. */
  snap?: number;
  /** @default 0 */
  defaultSnap?: number;
  onSnapChange?: (index: number) => void;
  /** Side of the panel on wide screens. @default "right" */
  side?: "left" | "right";
  /** Window width in px at which the sheet becomes a side panel. @default 768 */
  breakpoint?: number;
  /** Width of the side panel in px. @default 420 */
  width?: number;
  /** Ask before closing, because something is not saved. A string replaces the question. @default false */
  guard?: boolean | string;
  /** @default "Keep editing" */
  keepLabel?: string;
  /** @default "Discard" */
  discardLabel?: string;
  /** @default "Close" */
  closeLabel?: string;
  className?: string;
}

const CSS = `
.ro-sheet{color:var(--ro-fg,#16181a)}
.ro-sheet::backdrop{background:transparent}
.ro-sheet-panel{background:var(--ro-surface,#fff);
box-shadow:0 0 0 1px var(--ro-line,#d9dcdf),inset 0 1px 0 rgba(255,255,255,.07),0 -2px 6px rgba(12,14,16,.05),0 0 48px rgba(12,14,16,.18)}
.ro-sheet-tail{position:absolute;left:0;right:0;top:100%;height:50vh;background:inherit;box-shadow:-1px 0 0 var(--ro-line,#d9dcdf),1px 0 0 var(--ro-line,#d9dcdf)}
.ro-sheet-ask{animation:ro-sheet-in 200ms ease both}
.ro-sheet[data-still] .ro-sheet-panel{transition:opacity 150ms ease}
@keyframes ro-sheet-in{from{opacity:0}}
`;

const focusRing =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]";
const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

/* Page scroll lock, shared by every open sheet. The scrollbar's width is kept, so nothing shifts. */
let locks = 0;
let restore: (() => void) | null = null;
function lockScroll() {
  if (locks++ === 0) {
    const el = document.documentElement;
    const { overflow, paddingRight } = el.style;
    const bar = window.innerWidth - el.clientWidth;
    el.style.overflow = "hidden";
    if (bar > 0 && !getComputedStyle(el).scrollbarGutter?.includes("stable")) el.style.paddingRight = `${bar}px`;
    restore = () => {
      el.style.overflow = overflow;
      el.style.paddingRight = paddingRight;
    };
  }
  return () => {
    if (--locks === 0) {
      restore?.();
      restore = null;
    }
  };
}

const rubber = (past: number, size: number) => (past * 0.5 * size) / (size + 0.5 * past);

interface Drag {
  id: number;
  x: number;
  y: number;
  from: number;
  inBody: boolean;
  on: boolean;
  trail: { t: number; y: number }[];
}

/**
 * Sheet: rises from the bottom on a phone and slides in as a side panel on a wide screen.
 * Built on the native `<dialog>`, so the page behind is inert, it sits above every z-index,
 * and it inherits theme variables from where you place it.
 */
export function Sheet({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  footer,
  snapPoints,
  snap: snapProp,
  defaultSnap = 0,
  onSnapChange,
  side = "right",
  breakpoint = 768,
  width = 420,
  guard = false,
  keepLabel = "Keep editing",
  discardLabel = "Discard",
  closeLabel = "Close",
  className,
}: SheetProps) {
  const still = usePrefersReducedMotion();
  const uid = useId();
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const [mounted, setMounted] = useState(false);
  const [wide, setWide] = useState(false);
  const [asking, setAsking] = useState(false);
  const [snapState, setSnapState] = useState(defaultSnap);
  const count = snapPoints?.length ?? 1;
  const snap = Math.min(Math.max(0, snapProp ?? snapState), count - 1);

  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const pos = useRef({ x: 0, v: 0, target: 0 });
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);
  const dragged = useRef(false);
  const opener = useRef<HTMLElement | null>(null);

  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOpenState(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );
  const setSnap = useCallback(
    (next: number) => {
      if (snapProp === undefined) setSnapState(next);
      if (next !== snap) onSnapChange?.(next);
    },
    [snapProp, snap, onSnapChange],
  );
  const requestClose = useCallback(
    (force = false) => {
      if (guard && !force) setAsking(true);
      else setOpen(false);
      return !guard || force;
    },
    [guard, setOpen],
  );

  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${breakpoint}px)`);
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [breakpoint]);

  useEffect(() => {
    if (open) setMounted(true);
    else setAsking(false);
  }, [open]);
  useEffect(() => {
    if (!guard) setAsking(false);
  }, [guard]);

  /* Geometry. An offset of 0 is fully out; it grows as the panel leaves. */
  const rests = useCallback(() => {
    const full = panel.current?.offsetHeight ?? 0;
    const screen = dialog.current?.clientHeight ?? 0;
    if (wide || !snapPoints) return [0];
    return snapPoints.map((p) => Math.max(0, full - Math.min(full, p <= 1 ? p * screen : p)));
  }, [snapPoints, wide]);
  const away = useCallback(() => {
    const el = panel.current;
    return el ? (wide ? el.offsetWidth : el.offsetHeight) + 8 : 0;
  }, [wide]);

  const paint = useCallback(() => {
    const el = panel.current;
    if (!el) return;
    const x = pos.current.x;
    el.style.transform = wide ? `translate3d(${side === "right" ? x : -x}px,0,0)` : `translate3d(0,${x}px,0)`;
    const lowest = Math.max(...rests());
    // The footer rides up by as much as the panel hangs below the screen.
    if (foot.current) foot.current.style.transform = wide ? "" : `translate3d(0,${-Math.min(Math.max(0, x), lowest)}px,0)`;
    if (scrim.current) {
      const out = away() - lowest;
      scrim.current.style.opacity = String(Math.min(1, Math.max(0, 1 - (x - lowest) / Math.max(1, out))));
    }
  }, [away, rests, side, wide]);

  const settle = useCallback(
    (target: number, done?: () => void) => {
      cancelAnimationFrame(frame.current);
      const s = pos.current;
      s.target = target;
      if (still) {
        s.x = target;
        s.v = 0;
        paint();
        done?.();
        return;
      }
      let before = performance.now();
      const w = 21; // critically damped: quick, and it does not bounce
      const tick = (now: number) => {
        const dt = Math.min(0.05, Math.max(0, (now - before) / 1000));
        before = now;
        const d = s.x - s.target;
        const c = s.v + w * d;
        const e = Math.exp(-w * dt);
        s.x = s.target + (d + c * dt) * e;
        s.v = (s.v - w * c * dt) * e;
        const finished = Math.abs(s.x - s.target) < 0.4 && Math.abs(s.v) < 12;
        if (finished) {
          s.x = s.target;
          s.v = 0;
        }
        paint();
        if (finished) done?.();
        else frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    },
    [paint, still],
  );

  /* Open and close the dialog itself. */
  useLayoutEffectSafe(() => {
    const el = dialog.current;
    if (!mounted || !el) return;
    if (!el.open) el.showModal();
    const unlock = lockScroll();
    (panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current)?.focus({ preventScroll: true });
    return () => {
      cancelAnimationFrame(frame.current);
      unlock();
      if (el.open) el.close();
    };
  }, [mounted]);

  /** Close the dialog while it is still in the page, so focus has somewhere to return from. */
  const leave = useCallback(() => {
    dialog.current?.close();
    const at = document.activeElement;
    if ((!at || at === document.body) && opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    setMounted(false);
  }, []);

  const first = useRef(true);
  useLayoutEffectSafe(() => {
    if (!mounted || !panel.current) {
      first.current = true;
      return;
    }
    if (first.current) {
      first.current = false;
      pos.current = { x: away(), v: 0, target: away() };
      paint();
      if (still) {
        panel.current.style.opacity = "0";
        panel.current.getBoundingClientRect();
      }
    }
    if (open) {
      panel.current.style.opacity = "";
      settle(rests()[snap] ?? 0);
      if (scroller.current) scroller.current.style.paddingBottom = `${rests()[snap] ?? 0}px`;
      return;
    }
    if (still) {
      panel.current.style.opacity = "0";
      if (scrim.current) scrim.current.style.opacity = "0";
      const t = setTimeout(leave, 150);
      return () => clearTimeout(t);
    }
    settle(away(), leave);
  }, [mounted, open, snap, wide, still, settle, away, rests, paint, leave]);

  /* Follow the visible part of the window, so a phone keyboard never covers the sheet. */
  useEffect(() => {
    if (!mounted) return;
    const vv = window.visualViewport;
    const fit = () => {
      const el = dialog.current;
      if (!el) return;
      const covered = vv && vv.scale === 1 && window.innerHeight - vv.height > 60;
      el.style.height = covered ? `${vv.height}px` : "";
      el.style.top = covered ? `${vv.offsetTop}px` : "";
      if (!drag.current?.on && open) {
        const to = rests()[snap] ?? 0;
        if (Math.abs(to - pos.current.target) > 0.5) settle(to);
        else paint();
      }
    };
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    const ro = new ResizeObserver(fit);
    if (panel.current) ro.observe(panel.current);
    return () => {
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      ro.disconnect();
    };
  }, [mounted, open, paint, rests, settle, snap]);

  useEffect(() => {
    if (asking) keep.current?.focus({ preventScroll: true });
  }, [asking]);
  const stay = useCallback(() => {
    setAsking(false);
    panel.current?.focus({ preventScroll: true });
  }, []);

  /* --- dragging ---------------------------------------------------------- */

  /** Decide whether this gesture moves the sheet or scrolls what is inside it. */
  const claim = useCallback(
    (x: number, y: number, target: Element): boolean => {
      const d = drag.current;
      if (!d) return false;
      if (d.on) return true;
      const dx = x - d.x;
      const dy = y - d.y;
      if (Math.abs(dy) < 5 && Math.abs(dx) < 5) return false;
      if (Math.abs(dx) > Math.abs(dy)) {
        drag.current = null;
        return false;
      }
      if (d.inBody && snap === count - 1) {
        let el: Element | null = target;
        let scrolled = false;
        while (el && el !== panel.current) {
          if (el.scrollTop > 0) scrolled = true;
          el = el.parentElement;
        }
        if (dy < 0 || scrolled) {
          drag.current = null;
          return false;
        }
      }
      cancelAnimationFrame(frame.current);
      d.on = true;
      d.y = y;
      d.from = pos.current.x;
      dragged.current = true;
      return true;
    },
    [count, snap],
  );

  useEffect(() => {
    const el = scroller.current;
    if (!mounted || !el) return;
    // Has to be a non-passive listener: this is what stops the browser scrolling once the sheet has the gesture.
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length === 1 && claim(t.clientX, t.clientY, e.target as Element) && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => el.removeEventListener("touchmove", onTouchMove);
  }, [mounted, claim]);

  const onPointerDown = (e: React.PointerEvent) => {
    dragged.current = false;
    if (wide || e.button !== 0 || !e.isPrimary || !open) return;
    const t = e.target as HTMLElement;
    const inBody = !!scroller.current?.contains(t);
    if (inBody && e.pointerType === "mouse") return; // leave text selection alone
    if (foot.current?.contains(t)) return;
    if (t.closest('input[type="range"],textarea,select,[contenteditable="true"],[data-no-drag]')) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: pos.current.x, inBody, on: false, trail: [] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !claim(e.clientX, e.clientY, e.target as Element)) return;
    if (!panel.current?.hasPointerCapture(e.pointerId)) panel.current?.setPointerCapture(e.pointerId);
    d.trail.push({ t: e.timeStamp, y: e.clientY });
    while (d.trail.length > 2 && e.timeStamp - d.trail[0].t > 90) d.trail.shift();
    const highest = Math.min(...rests());
    const raw = d.from + e.clientY - d.y;
    pos.current.x = raw < highest ? highest - rubber(highest - raw, 120) : raw;
    paint();
  };
  const onPointerEnd = (e: React.PointerEvent, cancelled = false) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.on) return;
    const a = d.trail[0];
    const b = d.trail[d.trail.length - 1];
    // A finger that stops before lifting has no speed left, however fast it was going.
    const v = !cancelled && a && b && b.t > a.t && e.timeStamp - b.t < 60 ? (b.y - a.y) / (b.t - a.t) : 0;
    pos.current.v = v * 1000;
    const heading = pos.current.x + v * 180;
    const stops = rests();
    let best = 0;
    stops.forEach((s, i) => {
      if (Math.abs(s - heading) < Math.abs(stops[best] - heading)) best = i;
    });
    const lowest = Math.max(...stops);
    const leaves = !cancelled && heading > lowest && heading - lowest > (away() - lowest) * 0.45;
    if (leaves && requestClose()) return;
    if (best !== snap && !leaves) setSnap(best);
    settle(stops[snapProp === undefined && !leaves ? best : snap]);
  };

  const headId = `${uid}-title`;
  const descId = `${uid}-desc`;
  const max = snapPoints ? Math.max(...snapPoints) : 0;
  const footNode = typeof footer === "function" ? footer((force) => void requestClose(force)) : footer;
  const quiet = "border border-[color:var(--ro-line,#d9dcdf)] hover:bg-[var(--ro-sunken,#f1f2f3)]";

  return (
    <>
      {isValidElement(trigger)
        ? cloneElement(trigger as React.ReactElement<Record<string, unknown>>, {
            "aria-haspopup": "dialog",
            "aria-expanded": open,
            onClick: (e: React.MouseEvent) => {
              opener.current = e.currentTarget as HTMLElement;
              trigger.props.onClick?.(e);
              if (!e.defaultPrevented) setOpen(true);
            },
          })
        : null}
      {mounted ? (
        <dialog
          ref={dialog}
          aria-labelledby={headId}
          aria-describedby={description ? descId : undefined}
          data-still={still ? "" : undefined}
          style={{ margin: 0 }}
          className="ro-sheet fixed inset-0 m-0 h-full max-h-none w-full max-w-none [overflow:clip] border-0 bg-transparent p-0 text-left"
          onClose={(e) => {
            if (e.target === dialog.current && open) setOpen(false);
          }}
          onCancel={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !e.nativeEvent.isComposing) {
              // Taken here, not from "cancel": browsers force a dialog shut on a second Escape.
              e.preventDefault();
              e.stopPropagation();
              if (asking) stay();
              else requestClose();
            }
            if (e.key === "Tab" && panel.current) {
              const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.getClientRects().length);
              if (!items.length) return e.preventDefault();
              const at = document.activeElement;
              const edge = e.shiftKey ? items[0] : items[items.length - 1];
              if (at === edge || (e.shiftKey && at === panel.current)) {
                e.preventDefault();
                (e.shiftKey ? items[items.length - 1] : items[0]).focus();
              }
            }
          }}
        >
          <style dangerouslySetInnerHTML={{ __html: CSS }} />
          <div
            ref={scrim}
            className="absolute inset-0 bg-[rgba(10,12,14,0.42)]"
            style={{ opacity: 0, transition: still ? "opacity 150ms ease" : undefined }}
            onClick={() => requestClose()}
          />
          <div
            ref={panel}
            tabIndex={-1}
            className={cn(
              "ro-sheet-panel absolute flex flex-col outline-none",
              wide ? "inset-y-0" : "inset-x-0 bottom-0 mx-auto max-w-[640px] rounded-t-[calc(var(--ro-radius,10px)+4px)]",
              wide && (side === "right" ? "right-0" : "left-0"),
              className,
            )}
            style={
              wide
                ? { width, maxWidth: "calc(100% - 48px)" }
                : { height: snapPoints ? (max <= 1 ? `${max * 100}%` : max) : undefined, maxHeight: "calc(100% - 20px)" }
            }
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => onPointerEnd(e)}
            onPointerCancel={(e) => onPointerEnd(e, true)}
            onClickCapture={(e) => {
              if (!dragged.current) return;
              dragged.current = false;
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            {wide ? null : <span aria-hidden className="ro-sheet-tail" />}
            <header className={cn("relative shrink-0 select-none px-5", wide ? "pb-3 pt-5" : "cursor-grab pb-3 pt-6 active:cursor-grabbing")} style={{ touchAction: wide ? undefined : "none" }}>
              {wide ? null : count > 1 ? (
                <button
                  type="button"
                  aria-label={snap === count - 1 ? "Make the sheet shorter" : "Make the sheet taller"}
                  className={cn("group absolute left-1/2 top-0 grid h-6 w-20 -translate-x-1/2 place-items-center rounded-md after:absolute after:-inset-x-2 after:-bottom-4 after:top-0 after:content-['']", focusRing)}
                  onClick={() => setSnap(snap === count - 1 ? 0 : snap + 1)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    setSnap(Math.min(count - 1, Math.max(0, snap + (e.key === "ArrowUp" ? 1 : -1))));
                  }}
                >
                  <span className="h-1 w-9 rounded-full bg-[var(--ro-muted,#62676d)] opacity-50 transition-opacity duration-150 group-hover:opacity-90" />
                </button>
              ) : (
                <span aria-hidden className="absolute left-1/2 top-2.5 h-1 w-9 -translate-x-1/2 rounded-full bg-[var(--ro-muted,#62676d)] opacity-50" />
              )}
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 id={headId} className="m-0 text-[17px] font-semibold leading-6 tracking-[-0.01em] [overflow-wrap:anywhere]">
                    {title}
                  </h2>
                  {description ? (
                    <p id={descId} className="m-0 mt-0.5 text-sm leading-5 text-[color:var(--ro-muted,#62676d)]">
                      {description}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label={closeLabel}
                  className={cn(
                    "-mr-2.5 -mt-2 grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg text-[color:var(--ro-muted,#62676d)] transition-colors duration-150 hover:bg-[var(--ro-sunken,#f1f2f3)] hover:text-[color:var(--ro-fg,#16181a)]",
                    focusRing,
                  )}
                  onClick={() => requestClose()}
                >
                  <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                    <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />
                  </svg>
                </button>
              </div>
            </header>
            <div
              ref={scroller}
              className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
              style={{ touchAction: wide || snap === count - 1 ? "pan-y" : "none" }}
              onFocus={(e) => {
                // Tabbing to something below the fold of a half-open sheet brings the sheet up to it.
                const edge = foot.current?.getBoundingClientRect().top ?? dialog.current!.getBoundingClientRect().bottom;
                if (wide || snap === count - 1 || e.target.getBoundingClientRect().bottom <= edge) return;
                const el = e.target;
                setSnap(count - 1);
                setTimeout(() => el.scrollIntoView({ block: "nearest" }), still ? 0 : 340);
              }}
            >
              <div className="px-5 pb-6 pt-1">{children}</div>
            </div>
            {footNode || asking ? (
              <div
                ref={foot}
                className="relative shrink-0 border-t border-[color:var(--ro-line,#d9dcdf)] bg-[var(--ro-surface,#ffffff)] px-5 pt-3"
                style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
              >
                {asking ? (
                  <div role="group" aria-labelledby={`${uid}-ask`} className="ro-sheet-ask flex flex-wrap items-center gap-x-3 gap-y-2.5">
                    <p id={`${uid}-ask`} className="m-0 min-w-[180px] flex-1 text-sm leading-5">
                      {typeof guard === "string" ? guard : "Your changes are not saved. Close anyway?"}
                    </p>
                    <span className="flex gap-2">
                      <button ref={keep} type="button" aria-describedby={`${uid}-ask`} className={cn("h-10 rounded-lg px-3.5 text-sm font-medium transition-[background-color,transform] duration-150 active:translate-y-px", quiet, focusRing)} onClick={stay}>
                        {keepLabel}
                      </button>
                      <button type="button" className={cn("h-10 rounded-lg bg-[var(--ro-bad,#c2281d)] px-3.5 text-sm font-medium text-[color:var(--ro-bg,#ffffff)] transition-transform duration-150 active:translate-y-px", focusRing)} onClick={() => requestClose(true)}>
                        {discardLabel}
                      </button>
                    </span>
                  </div>
                ) : (
                  footNode
                )}
              </div>
            ) : null}
          </div>
        </dialog>
      ) : null}
    </>
  );
}

const useLayoutEffectSafe = typeof window === "undefined" ? useEffect : useLayoutEffect;

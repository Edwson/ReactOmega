"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

type Phase = "idle" | "holding" | "armed" | "busy" | "done" | "failed";

export interface HoldButtonProps {
  /** What to hold for, such as "Hold to erase". */
  children: string;
  /** Milliseconds to hold. The fill is this clock and nothing else. @default 1000 */
  duration?: number;
  /** Runs the moment the fill is complete. Return a promise to show the busy state until it settles. */
  onConfirm: () => void | Promise<unknown>;
  /** Shown while held. @default "Keep holding" */
  holdingLabel?: string;
  /** Shown after a plain click, for people who cannot hold. The second click confirms. @default "Press again to confirm" */
  armedLabel?: string;
  /** Shown while `onConfirm` is pending. @default "Working" */
  busyLabel?: string;
  /** Shown afterwards. @default "Done" */
  doneLabel?: string;
  /** Shown if `onConfirm` rejects. @default "Failed. Hold to retry" */
  failedLabel?: string;
  /** Offer Undo afterwards. The fill drains as the time runs out, and waits while Undo is hovered or focused. */
  onUndo?: () => void;
  /** Milliseconds Undo stays available. @default 8000 */
  undoWindow?: number;
  /** @default "Undo" */
  undoLabel?: string;
  /** Runs when it can no longer be undone. The right place to really delete. */
  onFinal?: () => void;
  /** "bad" for destructive actions, "neutral" for anything else that needs care. @default "bad" */
  tone?: "bad" | "neutral";
  disabled?: boolean;
  className?: string;
}

const CSS = `
.ro-hold{box-shadow:inset 0 0 0 1px var(--ro-hold-edge),inset 0 1px 0 1px rgba(255,255,255,.08),0 1px 1px rgba(12,14,16,.06),0 2px 3px -1px rgba(12,14,16,.10);
transition:transform 160ms cubic-bezier(.3,.7,.3,1),box-shadow 160ms ease,background-color 160ms ease}
.ro-hold[data-down]{transform:translateY(1px) scale(.99);box-shadow:inset 0 0 0 1px var(--ro-hold-edge),inset 0 2px 3px rgba(12,14,16,.10)}
.ro-hold[data-flat]{box-shadow:inset 0 0 0 1px var(--ro-line,#d9dcdf)}
.ro-hold[data-still]{transform:none}
.ro-hold-word{transition:opacity 140ms ease}
.ro-hold-tick{stroke-dasharray:1;stroke-dashoffset:1}
.ro-hold-tick[data-on]{stroke-dashoffset:0;transition:stroke-dashoffset 260ms cubic-bezier(.3,.7,.3,1) 60ms}
`;

const focusRing =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]";

/** Below this a press counts as a click, not an abandoned hold. */
const CLICK_MS = 260;

/**
 * HoldButton: press and hold to do something that is hard to take back.
 * Works with a finger, a mouse, or Space and Enter. Anyone who cannot hold can click once,
 * read what will happen, and click again; there is no time limit on that.
 */
export const HoldButton = forwardRef<HTMLButtonElement, HoldButtonProps>(function HoldButton(
  {
    children,
    duration = 1000,
    onConfirm,
    holdingLabel = "Keep holding",
    armedLabel = "Press again to confirm",
    busyLabel = "Working",
    doneLabel = "Done",
    failedLabel = "Failed. Hold to retry",
    onUndo,
    undoWindow = 8000,
    undoLabel = "Undo",
    onFinal,
    tone = "bad",
    disabled = false,
    className,
  },
  outer,
) {
  const still = usePrefersReducedMotion();
  const [phase, setPhase] = useState<Phase>("idle");
  const [canUndo, setCanUndo] = useState(false);
  const [said, setSaid] = useState("");

  const button = useRef<HTMLButtonElement>(null);
  useImperativeHandle(outer, () => button.current!, []);
  const fill = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const drain = useRef<HTMLSpanElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const p = useRef(0);
  const raf = useRef(0);
  const started = useRef(0);
  const armedAt = useRef(0);
  const press = useRef<"pointer" | "key" | null>(null);
  const swallow = useRef(false);
  const waiting = useRef(false);
  const live = useRef(true);
  const now = useRef<Phase>("idle");
  const calls = useRef({ onConfirm, onFinal });
  calls.current = { onConfirm, onFinal };

  const go = useCallback((next: Phase, words = "") => {
    now.current = next;
    setPhase(next);
    setSaid(words);
  }, []);

  /* The filled copy of the label slides in while its contents slide back, so only transforms move. */
  const paint = useCallback(
    (v: number) => {
      p.current = v;
      if (!fill.current || !inner.current) return;
      // With reduced motion the fill advances in eight plain steps instead of sweeping.
      const s = still ? Math.floor(v * 8) / 8 : v;
      fill.current.style.opacity = s > 0 ? "1" : "0";
      fill.current.style.transform = `translateX(${(s - 1) * 100}%)`;
      inner.current.style.transform = `translateX(${(1 - s) * 100}%)`;
    },
    [still],
  );

  const spring = useCallback(() => {
    cancelAnimationFrame(raf.current);
    if (still) return paint(0);
    let v = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
      last = t;
      const w = 19;
      const c = v + w * p.current;
      const e = Math.exp(-w * dt);
      const x = (p.current + c * dt) * e;
      v = (v - w * c * dt) * e;
      paint(x < 0.002 ? 0 : x);
      if (p.current > 0) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [paint, still]);

  const confirm = useCallback(() => {
    cancelAnimationFrame(raf.current);
    paint(1);
    const finish = () => {
      if (!live.current) return;
      const undoable = !!onUndo;
      setCanUndo(undoable);
      go("done", undoable ? `${doneLabel}. ${undoLabel} is the next button, for ${Math.round(undoWindow / 1000)} seconds.` : doneLabel);
      paint(0);
      if (!undoable) calls.current.onFinal?.();
    };
    let result: void | Promise<unknown>;
    try {
      result = calls.current.onConfirm();
    } catch {
      result = Promise.reject();
    }
    if (result && typeof result.then === "function") {
      go("busy", busyLabel);
      result.then(finish, () => {
        if (!live.current) return;
        go("failed", failedLabel);
        spring();
      });
    } else finish();
  }, [busyLabel, doneLabel, failedLabel, go, onUndo, paint, spring, undoLabel, undoWindow]);

  const begin = (how: "pointer" | "key") => {
    if (disabled || now.current === "busy" || now.current === "done" || now.current === "holding") return;
    if (now.current === "armed") return; // the click decides
    press.current = how;
    started.current = performance.now();
    go("holding");
    cancelAnimationFrame(raf.current);
    const from = p.current;
    const tick = (t: number) => {
      const v = from + Math.max(0, t - started.current) / duration;
      if (v >= 1) {
        swallow.current = true;
        confirm();
        return;
      }
      paint(v);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };

  const release = (abandon = false) => {
    if (!press.current) return;
    press.current = null;
    if (now.current !== "holding") return;
    const quick = performance.now() - started.current < CLICK_MS;
    spring();
    if (quick && !abandon) {
      armedAt.current = performance.now();
      swallow.current = true;
      go("armed", armedLabel);
    } else {
      swallow.current = true;
      go("idle", "Let go early. Nothing happened.");
    }
  };

  /* Clicks that did not come from our own press: a second press, a screen reader, voice control. */
  const onClick = () => {
    if (swallow.current) {
      swallow.current = false;
      return;
    }
    if (disabled) return;
    if (now.current === "armed") {
      if (performance.now() - armedAt.current > 300) confirm(); // not the tail of a double click
    } else if (now.current === "idle" || now.current === "failed") {
      armedAt.current = performance.now();
      go("armed", armedLabel);
    }
  };

  /* Undo countdown. */
  useEffect(() => {
    if (!canUndo) return;
    // It drains only up to the Undo button, so none of the time is hidden behind it.
    if (drain.current) drain.current.style.insetInlineEnd = `${(undo.current?.offsetWidth ?? 0) + 4}px`;
    let left = undoWindow;
    let last = performance.now();
    let f = 0;
    const tick = (t: number) => {
      if (!waiting.current && !document.hidden) left -= Math.min(250, Math.max(0, t - last));
      last = t;
      if (drain.current) drain.current.style.transform = `scaleX(${Math.max(0, left / undoWindow)})`;
      if (left <= 0) {
        setCanUndo(false);
        waiting.current = false;
        calls.current.onFinal?.();
        return;
      }
      f = requestAnimationFrame(tick);
    };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, [canUndo, undoWindow]);

  /* A press anywhere else calls off the second click. */
  useEffect(() => {
    if (phase !== "armed") return;
    const off = (e: PointerEvent) => {
      if (!button.current?.contains(e.target as Node)) go("idle");
    };
    window.addEventListener("pointerdown", off);
    return () => window.removeEventListener("pointerdown", off);
  }, [phase, go]);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      cancelAnimationFrame(raf.current);
    };
  }, []);

  const words: Record<Phase, string> = {
    idle: children,
    holding: holdingLabel,
    armed: armedLabel,
    busy: busyLabel,
    done: doneLabel,
    failed: failedLabel,
  };
  const ink = tone === "bad" ? "var(--ro-bad,#c2281d)" : "var(--ro-fg,#16181a)";
  const on = tone === "bad" ? "var(--ro-bg,#ffffff)" : "var(--ro-accent-fg,#ffffff)";
  const done = phase === "done";

  // Every label sits in the same grid cell, so the button is as wide as its longest and never resizes.
  const label = (
    <span className="grid h-full place-items-center px-4">
      {(Object.keys(words) as Phase[]).map((k) => (
        <span
          key={k}
          className={cn("ro-hold-word col-start-1 row-start-1 flex items-center gap-2 whitespace-nowrap", k === "done" && onUndo && "justify-self-start")}
          style={{ opacity: k === phase ? 1 : 0, paddingInlineEnd: k === "done" && onUndo ? 80 : undefined }}
        >
          {k === "done" ? (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path className="ro-hold-tick" data-on={done ? "" : undefined} pathLength={1} d="m3 8.4 3.2 3.1L13 4.6" />
            </svg>
          ) : null}
          {words[k]}
        </span>
      ))}
    </span>
  );

  return (
    <span className={cn("relative inline-grid h-11 text-sm font-medium", className)}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <button
        ref={button}
        type="button"
        aria-label={words[phase]}
        aria-disabled={disabled || phase === "busy" || done || undefined}
        data-down={phase === "holding" ? "" : undefined}
        data-flat={done || disabled ? "" : undefined}
        data-still={still ? "" : undefined}
        className={cn(
          "ro-hold relative h-full w-full select-none overflow-hidden rounded-[var(--ro-radius,10px)] bg-[var(--ro-surface,#ffffff)]",
          disabled ? "cursor-not-allowed" : done || phase === "busy" ? "cursor-default" : "cursor-pointer",
          focusRing,
        )}
        style={
          {
            color: disabled ? "var(--ro-muted,#62676d)" : done ? "var(--ro-fg,#16181a)" : ink,
            background: done || disabled ? "var(--ro-sunken,#f1f2f3)" : phase === "armed" ? `color-mix(in srgb, ${ink} 11%, var(--ro-surface,#fff))` : undefined,
            "--ro-hold-edge": tone === "bad" ? "color-mix(in srgb, var(--ro-bad,#c2281d) 62%, var(--ro-surface,#fff))" : "color-mix(in srgb, var(--ro-fg,#16181a) 48%, var(--ro-surface,#fff))",
            touchAction: "pan-y",
            WebkitTouchCallout: "none",
          } as React.CSSProperties
        }
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          swallow.current = false;
          begin("pointer");
          if (press.current) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (press.current !== "pointer") return;
          const r = e.currentTarget.getBoundingClientRect();
          const slack = 24;
          if (e.clientX < r.left - slack || e.clientX > r.right + slack || e.clientY < r.top - slack || e.clientY > r.bottom + slack) release(true);
        }}
        onPointerUp={() => release()}
        onPointerCancel={() => release(true)}
        onContextMenu={(e) => press.current && e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === "Escape" && (now.current === "armed" || now.current === "holding")) {
            e.preventDefault();
            e.stopPropagation();
            press.current = null;
            spring();
            return go("idle", "Cancelled. Nothing happened.");
          }
          if (e.key !== " " && e.key !== "Enter") return;
          e.preventDefault(); // we decide what a key press means, and it must not scroll the page
          if (e.repeat) return;
          if (now.current === "armed") {
            swallow.current = false;
            onClick();
          } else begin("key");
        }}
        onKeyUp={(e) => {
          if (e.key !== " " && e.key !== "Enter") return;
          e.preventDefault();
          release();
          swallow.current = false;
        }}
        onBlur={() => {
          if (press.current) release(true);
          if (now.current === "armed") go("idle");
        }}
        onClick={onClick}
      >
        <span
          ref={drain}
          aria-hidden
          className="absolute inset-y-0 origin-left bg-[var(--ro-fg,#16181a)] rtl:origin-right"
          style={{ insetInlineStart: 0, opacity: canUndo ? 0.12 : 0, transition: "opacity 200ms ease" }}
        />
        <span aria-hidden className="absolute inset-0">
          {label}
        </span>
        {/* Holds the width */}
        <span aria-hidden className="invisible block h-full">
          {label}
        </span>
        <span
          ref={fill}
          aria-hidden
          dir="ltr"
          className="absolute inset-0 overflow-hidden"
          style={{ background: tone === "bad" ? ink : "var(--ro-accent,#16181a)", color: on, opacity: 0, transform: "translateX(-100%)" }}
        >
          <span ref={inner} className="absolute inset-0" style={{ transform: "translateX(100%)" }}>
            {label}
          </span>
        </span>
      </button>
      {done && canUndo ? (
        <button
          type="button"
          className={cn(
            "absolute top-1 h-9 rounded-[calc(var(--ro-radius,10px)-3px)] bg-[var(--ro-surface,#ffffff)] px-3 text-sm font-medium text-[color:var(--ro-fg,#16181a)] shadow-[0_0_0_1px_var(--ro-line,#d9dcdf),0_1px_2px_rgba(12,14,16,0.08)] active:translate-y-px",
            "after:absolute after:-inset-1 after:content-['']",
            focusRing,
          )}
          ref={undo}
          style={{ insetInlineEnd: 4 }}
          onPointerEnter={() => (waiting.current = true)}
          onPointerLeave={() => (waiting.current = false)}
          onFocus={() => (waiting.current = true)}
          onBlur={() => (waiting.current = false)}
          onClick={() => {
            waiting.current = false;
            setCanUndo(false);
            go("idle", "Undone.");
            onUndo?.();
            button.current?.focus({ preventScroll: true });
          }}
        >
          {undoLabel}
        </button>
      ) : null}
      <span role="status" className="sr-only">
        {said}
      </span>
    </span>
  );
});

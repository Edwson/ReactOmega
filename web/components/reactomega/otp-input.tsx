"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export type OtpStatus = "idle" | "checking" | "error" | "success";

export interface OtpInputProps {
  /**
   * Number of characters.
   * @default 6
   */
  length?: number;
  /** How the slots are grouped, for example `[3, 3]`. Defaults to two halves when `length` is even and above 4. */
  groups?: number[];
  /**
   * Characters accepted.
   * @default "digits"
   */
  allow?: "digits" | "letters-and-digits";
  /** The code (controlled). */
  value?: string;
  /** Initial code (uncontrolled). */
  defaultValue?: string;
  /** Called on every edit. */
  onValueChange?: (value: string) => void;
  /** Called once each time the last slot is filled. */
  onComplete?: (value: string) => void;
  /**
   * Where the check stands. `error` shakes once and selects the code so the next key replaces it.
   * @default "idle"
   */
  status?: OtpStatus;
  /** Text under the slots. Announced to screen readers when it changes. */
  message?: ReactNode;
  /** Visible label. */
  label?: ReactNode;
  /** Optional resend control: a countdown that turns into a button. */
  resend?: {
    /** Seconds to wait before another code can be asked for. */
    after: number;
    /** Called when the person asks for a new code. The countdown then starts again. */
    onResend: () => void;
  };
  /** Form field name. */
  name?: string;
  /** Id of the real input. */
  id?: string;
  /** Focus on mount. */
  autoFocus?: boolean;
  /**
   * Disable the field.
   * @default false
   */
  disabled?: boolean;
  /** Extra class names for the wrapper. */
  className?: string;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Keep only accepted characters. Full-width digits and lower case are normalised. */
function tidy(text: string, digits: boolean) {
  const t = text.normalize("NFKC").toUpperCase();
  return t.replace(digits ? /[^0-9]/g : /[^0-9A-Z]/g, "");
}

/** Find the code inside a pasted message such as "Your code is 481 902, valid 10 min". */
function extract(text: string, length: number, digits: boolean) {
  const t = text.normalize("NFKC").toUpperCase().trim();
  const one = digits ? "[0-9]" : "[0-9A-Z]";
  const edge = digits ? "[0-9]" : "[0-9A-Z]";
  const hits = t.match(new RegExp(`(?<!${edge})${one}{${length}}(?!${edge})`, "g"));
  if (hits) return hits.find((h) => /[0-9]/.test(h)) ?? hits[0];
  const spaced = t.match(new RegExp(`(?<!${edge})(?:${one}[ -]?){${length - 1}}${one}(?!${edge})`, "g"));
  const best = spaced?.find((h) => /[0-9]/.test(h));
  return tidy(best ?? t, digits).slice(0, length);
}

function clock(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Resend({ after, onResend, disabled }: { after: number; onResend: () => void; disabled: boolean }) {
  const [round, setRound] = useState(0);
  const [left, setLeft] = useState(after);
  useEffect(() => {
    // Count against the clock, so a sleeping tab comes back with the right number.
    const until = Date.now() + after * 1000;
    setLeft(after);
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(s);
      if (!s) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [after, round]);

  return (
    <div className="flex h-10 items-center text-[14px]">
      {left > 0 ? (
        <span className="text-[var(--ro-muted,#62676d)]">
          Send a new code in <span className="tabular-nums">{clock(left)}</span>
        </span>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setRound((n) => n + 1);
            onResend();
          }}
          className={cn(
            "-mx-2 h-10 cursor-pointer rounded-[8px] px-2 font-medium text-[var(--ro-fg,#16181a)] underline decoration-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_35%,transparent)] decoration-1 underline-offset-4",
            "hover:decoration-[color:var(--ro-fg,#16181a)] active:opacity-70 disabled:cursor-not-allowed disabled:opacity-50",
            "focus-visible:[outline:2px_solid_var(--ro-fg,#16181a)] focus-visible:[outline-offset:-2px]",
          )}
        >
          Send a new code
        </button>
      )}
      <span role="status" className="sr-only">
        {left === 0 ? "You can ask for a new code now." : ""}
      </span>
    </div>
  );
}

/**
 * OtpInput: a one-time code. One real text field sits over the slots, so autofill, paste,
 * undo and screen readers all see a single ordinary input.
 */
export const OtpInput = forwardRef<HTMLInputElement, OtpInputProps>(function OtpInput(
  {
    length = 6,
    groups,
    allow = "digits",
    value,
    defaultValue = "",
    onValueChange,
    onComplete,
    status = "idle",
    message,
    label,
    resend,
    name,
    id,
    autoFocus,
    disabled = false,
    className,
  },
  ref,
) {
  const reduced = usePrefersReducedMotion();
  const digits = allow === "digits";
  const auto = useId();
  const inputId = id ?? `${auto}code`;
  const [inner, setInner] = useState(() => tidy(defaultValue, digits).slice(0, length));
  const code = (value !== undefined ? tidy(value, digits) : inner).slice(0, length);
  const [focused, setFocused] = useState(false);
  const [sel, setSel] = useState<[number, number]>([0, 0]);

  const inputRef = useRef<HTMLInputElement>(null);
  const plateRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const nextSel = useRef<[number, number] | null>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

  const locked = disabled || status === "checking" || status === "success";

  /** Put the caret on a slot. A filled slot is selected so typing replaces it. */
  const place = useCallback(
    (at: number, len: number): [number, number] => {
      const i = Math.max(0, Math.min(at, Math.min(len, length - 1)));
      return i < len ? [i, i + 1] : [i, i];
    },
    [length],
  );

  const applySel = useCallback((s: [number, number]) => {
    const el = inputRef.current;
    if (!el) return;
    if (el.selectionStart !== s[0] || el.selectionEnd !== s[1]) el.setSelectionRange(s[0], s[1]);
    setSel(s);
  }, []);

  const change = (next: string, caret: number) => {
    nextSel.current = place(caret, next.length);
    if (value === undefined) setInner(next);
    if (next !== code) {
      onValueChange?.(next);
      if (next.length === length) onComplete?.(next);
    }
    setSel(nextSel.current);
  };

  useIsoLayoutEffect(() => {
    if (nextSel.current && document.activeElement === inputRef.current) applySel(nextSel.current);
    nextSel.current = null;
  }, [code, sel, applySel]);

  // Shift+arrow, double click and select-all move the native selection; mirror it.
  useEffect(() => {
    const onSel = () => {
      const el = inputRef.current;
      if (!el || document.activeElement !== el) return;
      setSel([el.selectionStart ?? 0, el.selectionEnd ?? 0]);
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, []);

  // One damped shake on a wrong code, then select everything.
  const last = useRef(status);
  useEffect(() => {
    const before = last.current;
    last.current = status;
    if (status === before) return;
    if (status === "error") {
      const el = inputRef.current;
      if (el && !disabled && (document.activeElement === el || document.activeElement === document.body)) {
        el.focus({ preventScroll: true });
        applySel([0, el.value.length]);
      }
      if (!reduced) {
        plateRef.current?.animate?.(
          [0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
          { duration: 320, easing: "ease-out" },
        );
      }
    }
    if (status === "success" && !reduced) {
      slotRefs.current.forEach((s, i) =>
        s?.animate?.(
          [{ transform: "none" }, { transform: "translateY(2px)" }, { transform: "none" }],
          { duration: 200, delay: i * 28, easing: "ease-out" },
        ),
      );
    }
  }, [status, reduced, disabled, applySel]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (locked || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.currentTarget;
    const a = el.selectionStart ?? 0;
    const b = el.selectionEnd ?? 0;
    const many = b - a > 1;
    if (e.key === "Backspace" && !e.shiftKey) {
      e.preventDefault();
      if (many) change(code.slice(0, a) + code.slice(b), a);
      else if (b > a) change(code.slice(0, a) + code.slice(b), a - 1);
      else if (a > 0) change(code.slice(0, a - 1) + code.slice(a), a - 1);
      return;
    }
    if (e.shiftKey) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      applySel(place(a - 1, code.length));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      applySel(place(many ? b : a + 1, code.length));
    } else if (e.key === "Home" || e.key === "ArrowUp") {
      e.preventDefault();
      applySel(place(0, code.length));
    } else if (e.key === "End" || e.key === "ArrowDown") {
      e.preventDefault();
      applySel(place(code.length, code.length));
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (locked) return;
    const text = e.clipboardData.getData("text");
    const found = extract(text, length, digits);
    if (!found) return;
    if (found.length === length) return change(found, length);
    const a = e.currentTarget.selectionStart ?? code.length;
    const next = (code.slice(0, a) + found + code.slice(a + found.length)).slice(0, length);
    change(next, a + found.length);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLInputElement>) => {
    if (locked || e.button !== 0) return;
    e.preventDefault();
    let at = code.length;
    let gap = Infinity;
    slotRefs.current.forEach((s, i) => {
      if (!s) return;
      const r = s.getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - e.clientX);
      if (d < gap) {
        gap = d;
        at = i;
      }
    });
    e.currentTarget.focus({ preventScroll: true });
    applySel(place(at, code.length));
  };

  const shape = groups ?? (length > 4 && length % 2 === 0 ? [length / 2, length / 2] : [length]);
  let cursor = 0;
  const messageId = `${auto}msg`;
  const bad = status === "error";
  const good = status === "success";

  return (
    <div className={cn("w-fit max-w-full text-[var(--ro-fg,#16181a)]", className)}>
      {label ? (
        <label htmlFor={inputId} className="mb-2 block text-[14px] font-medium">
          {label}
        </label>
      ) : null}
      <div ref={plateRef} className={cn("relative w-fit max-w-full", disabled && "opacity-50")}>
        <div aria-hidden className="flex items-center gap-3 sm:gap-4">
          {shape.map((n, g) => (
            <div key={g} className="flex min-w-0 gap-1.5 sm:gap-2">
              {Array.from({ length: n }, () => {
                const i = cursor++;
                const ch = code[i];
                const inRange = focused && !locked && (sel[0] === sel[1] ? sel[0] === i : i >= sel[0] && i < sel[1]);
                const caret = inRange && !ch;
                const many = sel[1] - sel[0] > 1;
                return (
                  <span
                    key={i}
                    ref={(el) => {
                      slotRefs.current[i] = el;
                    }}
                    className={cn(
                      "relative grid h-[52px] w-[42px] min-w-0 shrink place-items-center rounded-[8px] text-[22px] font-medium tabular-nums sm:h-[56px] sm:w-[46px]",
                      "[outline-offset:2px] transition-[background-color,box-shadow,color] duration-150",
                      // Empty slots are wells; a character fills the slot with a raised key.
                      ch
                        ? "bg-[color:color-mix(in_srgb,#ffffff_10%,var(--ro-surface,#ffffff))] shadow-[inset_0_0_0_1px_var(--slot),0_1px_1px_rgba(0,0,0,0.07),0_3px_5px_-2px_rgba(0,0,0,0.16)]"
                        : "bg-[var(--ro-sunken,#f1f2f3)] shadow-[inset_0_0_0_1px_var(--slot),inset_0_2px_3px_rgba(0,0,0,0.08)]",
                      "[--slot:color-mix(in_srgb,var(--ro-fg,#16181a)_50%,var(--ro-bg,#ffffff))]",
                      bad && "[--slot:var(--ro-bad,#c2281d)]",
                      good &&
                        "text-[var(--ro-good,#0b7a4b)] [--slot:var(--ro-good,#0b7a4b)] shadow-[inset_0_0_0_1px_var(--slot)]",
                      status === "checking" && "text-[var(--ro-muted,#62676d)]",
                      inRange && !many && "[outline:2px_solid_var(--ro-fg,#16181a)]",
                      inRange && many && "bg-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_14%,var(--ro-surface,#ffffff))]",
                    )}
                    style={good ? { transitionDelay: `${i * 28}ms` } : undefined}
                  >
                    {ch ? <Glyph key={`${i}${ch}`} ch={ch} still={reduced} /> : null}
                    {caret ? <span className="h-[24px] w-[2px] rounded-[1px] bg-[var(--ro-fg,#16181a)]" /> : null}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="text"
          value={code}
          autoComplete="one-time-code"
          inputMode={digits ? "numeric" : "text"}
          autoCapitalize={digits ? "off" : "characters"}
          autoCorrect="off"
          spellCheck={false}
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={autoFocus}
          disabled={disabled}
          readOnly={status === "checking" || good}
          aria-label={label ? undefined : `Code, ${length} ${digits ? "digits" : "characters"}`}
          aria-invalid={bad || undefined}
          aria-describedby={message ? messageId : undefined}
          onChange={(e) => {
            // Autofill and some keyboards send the whole code in one change.
            const raw = e.target.value;
            const next = raw.length > length ? extract(raw, length, digits) : tidy(raw, digits);
            const clean = next.slice(0, length);
            const at = e.target.selectionStart ?? clean.length;
            if (clean === code) {
              nextSel.current = place(sel[0], code.length);
              setSel([...nextSel.current]);
              return;
            }
            change(clean, clean.length === length && raw.length - code.length > 1 ? length : Math.min(at, clean.length));
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onPointerDown={onPointerDown}
          onFocus={() => {
            setFocused(true);
            applySel(place(code.length === length ? 0 : code.length, code.length));
          }}
          onBlur={() => setFocused(false)}
          className={cn(
            "absolute -inset-y-1 inset-x-0 m-0 w-full cursor-text appearance-none border-0 bg-transparent p-0 text-[16px] text-transparent [caret-color:transparent] [outline:none] selection:bg-transparent",
            "[-webkit-text-fill-color:transparent] [transition:background-color_99999s] disabled:cursor-not-allowed",
          )}
        />
      </div>
      <div
        id={messageId}
        role="status"
        className={cn(
          "mt-3 flex min-h-[20px] items-start gap-1.5 text-[14px] leading-5 text-[var(--ro-muted,#62676d)]",
          bad && "text-[var(--ro-bad,#c2281d)]",
          good && "text-[var(--ro-good,#0b7a4b)]",
        )}
      >
        {good ? <Tick still={reduced} /> : null}
        {message}
      </div>
      {resend ? <Resend {...resend} disabled={locked} /> : null}
    </div>
  );
});

function Glyph({ ch, still }: { ch: string; still: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useIsoLayoutEffect(() => {
    if (still) return;
    ref.current?.animate?.(
      [{ opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }],
      { duration: 130, easing: "cubic-bezier(0.2,0.8,0.3,1)" },
    );
  }, [still]);
  return <span ref={ref}>{ch}</span>;
}

function Tick({ still }: { still: boolean }) {
  const ref = useRef<SVGPathElement>(null);
  useEffect(() => {
    if (still) return;
    ref.current?.animate?.([{ strokeDashoffset: 14 }, { strokeDashoffset: 0 }], {
      duration: 240,
      easing: "ease-out",
    });
  }, [still]);
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 shrink-0" fill="none">
      <path
        ref={ref}
        d="M3.5 8.5l3 3 6-7"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="14"
      />
    </svg>
  );
}

"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface TextRevealProps {
  text: string;
  className?: string;
  /** Colour of words not reached yet. Keep it at 4.5:1 or better: it is still text. @default "var(--ro-muted, #62676d)" */
  dimColor?: string;
  /** Colour of words you have reached. @default "var(--ro-fg, #16181a)" */
  litColor?: string;
  /** Length of the soft edge, in words. @default 4 */
  softness?: number;
  /** Where on the screen reading happens, from 0 (top) to 1 (bottom) of the scroll area. @default 0.6 */
  readAt?: number;
}

/** Nearest ancestor that scrolls vertically, or null for the page itself. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    if (/(auto|scroll|overlay)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}

/**
 * TextReveal: a passage that darkens word by word as you scroll, in step with
 * reading: one line of travel lights one line of words. Words ahead stay
 * readable. The last word is always reached, even at the very end of a page.
 */
export function TextReveal({
  text,
  className,
  dimColor = "var(--ro-muted, #62676d)",
  litColor = "var(--ro-fg, #16181a)",
  softness = 4,
  readAt = 0.6,
}: TextRevealProps) {
  const ref = useRef<HTMLParagraphElement>(null);
  const reduced = usePrefersReducedMotion();
  const words = text.split(/(\s+)/);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const spans = Array.from(el.querySelectorAll<HTMLElement>("[data-word]"));
    if (reduced) {
      spans.forEach((s) => (s.style.color = litColor));
      return;
    }

    let raf = 0;
    let stale = true;
    let at: number[] = []; // each word's place, counted in lines
    let lineCount = 1;
    let perLine = 1;
    const painted: number[] = [];

    const layout = () => {
      stale = false;
      const box = el.getBoundingClientRect();
      const rtl = getComputedStyle(el).direction === "rtl";
      let top = NaN;
      let line = -1;
      at = spans.map((s) => {
        const r = s.getClientRects()[0] ?? s.getBoundingClientRect();
        if (Number.isNaN(top) || Math.abs(r.top - top) > r.height / 2) {
          top = r.top;
          line += 1;
        }
        const x = (r.left + r.width / 2 - box.left) / (box.width || 1);
        return line + Math.min(1, Math.max(0, rtl ? 1 - x : x));
      });
      lineCount = Math.max(1, line + 1);
      perLine = Math.max(1, spans.length / lineCount);
    };

    const update = () => {
      raf = 0;
      if (stale) layout();
      const sc = scrollerOf(el);
      const page = document.scrollingElement ?? document.documentElement;
      const view = sc ? sc.getBoundingClientRect() : { top: 0, height: window.innerHeight };
      const scrolled = sc ? sc.scrollTop : page.scrollTop;
      const max = sc ? sc.scrollHeight - sc.clientHeight : page.scrollHeight - window.innerHeight;
      const r = el.getBoundingClientRect();
      const readY = view.top + view.height * readAt;
      // Scroll positions where the first and last line meet the reading height,
      // kept inside what the container can actually reach.
      let start = scrolled + r.top - readY;
      let end = start + r.height;
      start = Math.max(0, start);
      end = Math.min(max, end);
      const soft = Math.max(0.001, softness / perLine);
      const p = max <= 0 ? 1 : end - start < 1 ? (scrolled >= end ? 1 : 0) : (scrolled - start) / (end - start);
      const head = Math.min(1, Math.max(0, p)) * (lineCount + soft);
      spans.forEach((s, i) => {
        const t = Math.round(Math.min(1, Math.max(0, (head - at[i]) / soft)) * 100);
        if (painted[i] === t) return;
        painted[i] = t;
        s.style.color = t === 0 ? "" : t === 100 ? litColor : `color-mix(in srgb, ${litColor} ${t}%, ${dimColor})`;
      });
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const relayout = () => {
      stale = true;
      queue();
    };
    update();
    // Capture sees scrolling in any container, including ones added later.
    document.addEventListener("scroll", queue, { passive: true, capture: true });
    window.addEventListener("resize", relayout);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(relayout);
    ro?.observe(el);
    document.fonts?.ready.then(relayout);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      document.removeEventListener("scroll", queue, { capture: true });
      window.removeEventListener("resize", relayout);
    };
  }, [text, dimColor, litColor, softness, readAt, reduced]);

  return (
    <p ref={ref} className={className ? cn(className) : undefined} style={{ color: dimColor }}>
      {words.map((w, i) =>
        w === "" || /^\s+$/.test(w) ? (
          w
        ) : (
          <span key={i} data-word>
            {w}
          </span>
        ),
      )}
    </p>
  );
}

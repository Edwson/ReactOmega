"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ElementType } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface SplitTextProps {
  text: string;
  className?: string;
  /** What moves as one piece. Joined scripts such as Arabic move by word when "chars" is asked for. @default "words" */
  by?: "chars" | "words" | "lines";
  /** Seconds between one piece and the next. @default 0.014 for chars, 0.035 for words, 0.09 for lines */
  stagger?: number;
  /** Seconds each piece takes. @default 0.8 */
  duration?: number;
  /** Play only the first time it comes into view. @default true */
  once?: boolean;
  /** Travel in px, with a fade, instead of a full rise from behind the line. */
  distance?: number;
  /** Wait until scrolled into view. Set false to play on mount. @default true */
  startOnView?: boolean;
  /** Element to render as. @default "p" */
  as?: ElementType;
  /** Called when the last piece has landed. */
  onRevealed?: () => void;
}

interface Piece {
  text: string;
  left: number;
  /** Index of its first character in the full text. */
  at: number;
}
interface Line {
  top: number;
  height: number;
  left: number;
  width: number;
  pieces: Piece[];
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const STAGGER = { chars: 0.014, words: 0.035, lines: 0.09 } as const;
/** Scripts whose letters join or stack: cutting between them breaks the shapes. */
const JOINED = /[\u0590-\u08ff\u0900-\u0dff\u0e00-\u109f\u1780-\u17ff\ufb50-\ufdff\ufe70-\ufeff]/;

function cut(text: string, by: "chars" | "words" | "lines"): { text: string; index: number }[] {
  const out: { text: string; index: number }[] = [];
  if (by === "chars" && !JOINED.test(text)) {
    const Seg = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
    if (Seg) {
      for (const s of new Seg(undefined, { granularity: "grapheme" }).segment(text)) {
        if (s.segment.trim()) out.push({ text: s.segment, index: s.index });
      }
    } else {
      let i = 0;
      for (const ch of Array.from(text)) {
        if (ch.trim()) out.push({ text: ch, index: i });
        i += ch.length;
      }
    }
    return out;
  }
  // Text without spaces, such as Japanese, can wrap anywhere, so go by character there.
  const re = /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]|[^\s\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ text: m[0], index: m.index });
  return out;
}

/** Read where the browser really put each piece, kerning and wrapping included. */
function measure(host: HTMLElement, node: Text, by: "chars" | "words" | "lines"): Line[] {
  const box = host.getBoundingClientRect();
  const scale = host.offsetWidth ? box.width / host.offsetWidth : 1;
  const range = document.createRange();
  const lines: Line[] = [];
  for (const p of cut(node.data, by)) {
    range.setStart(node, p.index);
    range.setEnd(node, p.index + p.text.length);
    const rects = range.getClientRects();
    if (!rects.length) continue;
    const r = rects[0];
    const top = (r.top - box.top) / scale;
    const left = (r.left - box.left) / scale;
    const width = r.width / scale;
    const height = r.height / scale;
    let line = lines[lines.length - 1];
    if (!line || Math.abs(line.top - top) > height / 2) {
      line = { top, height, left, width: 0, pieces: [] };
      lines.push(line);
    }
    const start = Math.min(line.left, left);
    line.width = Math.max(line.left + line.width, left + width) - start;
    line.left = start;
    if (by === "lines" && line.pieces.length) {
      const first = line.pieces[0];
      first.text = node.data.slice(first.at, p.index + p.text.length);
      first.left = start;
    } else line.pieces.push({ text: p.text, left, at: p.index });
  }
  return lines;
}

/**
 * SplitText: a headline that rises into place from behind each line.
 * The real text stays in the page the whole time and holds the layout. A copy,
 * cut where the browser actually set each word, does the moving and is removed
 * at the end, so kerning, wrapping, selection and find all stay native.
 */
export function SplitText({
  text,
  className,
  by = "words",
  stagger,
  duration = 0.8,
  once = true,
  distance,
  startOnView = true,
  as: Tag = "p",
  onRevealed,
}: SplitTextProps) {
  const host = useRef<HTMLElement>(null);
  const base = useRef<HTMLSpanElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const reduced = usePrefersReducedMotion();
  // "rest" is the server state too: with no JavaScript the text is simply there.
  const [phase, setPhase] = useState<"rest" | "waiting" | "playing">("rest");
  const [lines, setLines] = useState<Line[]>([]);
  const done = useRef(onRevealed);
  done.current = onRevealed;

  useIsoLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    if (reduced || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !el.animate) {
      setPhase("rest");
      return;
    }
    setPhase("waiting");
    let live = true;
    const play = async () => {
      // Measuring before the web font arrives would cut in the wrong places.
      await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 500))]);
      const node = base.current?.firstChild;
      if (!live || !host.current || !(node instanceof Text)) return;
      setLines(measure(host.current, node, by));
      setPhase("playing");
    };
    const print = () => setPhase("rest");
    window.addEventListener("beforeprint", print);
    let io: IntersectionObserver | undefined;
    if (!startOnView || typeof IntersectionObserver === "undefined") void play();
    else {
      io = new IntersectionObserver(
        ([e]) => {
          const enough = e.intersectionRatio >= 0.2 || e.intersectionRect.height > 80;
          if (e.isIntersecting && enough) {
            if (once) io?.disconnect();
            void play();
          } else if (!once && !e.isIntersecting) setPhase("waiting");
        },
        { threshold: [0, 0.2] },
      );
      io.observe(el);
    }
    return () => {
      live = false;
      io?.disconnect();
      window.removeEventListener("beforeprint", print);
    };
  }, [text, by, once, startOnView, reduced]);

  useIsoLayoutEffect(() => {
    const root = layer.current;
    if (phase !== "playing" || !root) return;
    const pieces = Array.from(root.querySelectorAll<HTMLElement>("[data-piece]"));
    // Long text must not become a wait: the whole spread stays under 0.9 s unless you set it.
    const gap = stagger ?? Math.min(STAGGER[by], 0.9 / Math.max(1, pieces.length));
    const from =
      distance === undefined
        ? { transform: "translateY(108%)" }
        : { transform: `translateY(${distance}px)`, opacity: 0 };
    const to = distance === undefined ? { transform: "translateY(0)" } : { transform: "translateY(0)", opacity: 1 };
    const runs = pieces.map((p, i) =>
      p.animate([from, to], {
        duration: duration * 1000,
        delay: i * gap * 1000,
        easing: "cubic-bezier(.19,1,.22,1)",
        fill: "both",
      }),
    );
    let live = true;
    const finish = () => {
      if (!live) return;
      live = false;
      setPhase("rest");
      done.current?.();
    };
    Promise.all(runs.map((r) => r.finished)).then(finish, () => {});
    // If the column changes width half way, the cuts are wrong. Land at once.
    const w = host.current?.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (host.current && host.current.offsetWidth !== w) finish();
    });
    if (host.current) ro.observe(host.current);
    return () => {
      live = false;
      ro.disconnect();
      runs.forEach((r) => r.cancel());
    };
  }, [phase, lines, stagger, duration, distance, by]);

  return (
    <Tag ref={host as React.Ref<HTMLElement>} className={cn("relative", className)}>
      {/* One text node, so it can be measured, selected and read as it is. */}
      <span ref={base} style={phase === "rest" ? undefined : { opacity: 0 }}>
        {text}
      </span>
      {phase === "playing" ? (
        <span ref={layer} aria-hidden className="pointer-events-none absolute left-0 top-0 block h-0 w-0 select-none">
          {lines.map((l, i) => (
            <span
              key={i}
              className={cn("absolute block", distance === undefined && "overflow-hidden")}
              // Room for descenders and for letters that lean past their box.
              style={{
                top: l.top,
                height: l.height,
                left: l.left,
                width: l.width,
                padding: "0.06em 0.12em",
                margin: "-0.06em -0.12em",
                boxSizing: "content-box",
              }}
            >
              {l.pieces.map((p, j) => (
                <span
                  key={j}
                  data-piece
                  className="absolute block whitespace-pre"
                  style={{
                    left: `calc(${p.left - l.left}px + 0.12em)`,
                    top: "0.06em",
                    height: l.height,
                    lineHeight: `${l.height}px`,
                    transform: "translateY(108%)",
                    willChange: "transform",
                  }}
                >
                  {p.text}
                </span>
              ))}
            </span>
          ))}
        </span>
      ) : null}
    </Tag>
  );
}

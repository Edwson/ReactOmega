"use client";

import { useRef, useState } from "react";

/** A block of code with its own copy button. The button says what happened, including when the browser refuses. */
export function Code({ children, wrap, max }: { children: string; wrap?: boolean; max?: number }) {
  const body = children.trim();
  const [state, setState] = useState<"" | "Copied" | "Couldn’t copy">("");
  const t = useRef<number>();
  const copy = async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(body); } catch { ok = false; }
    setState(ok ? "Copied" : "Couldn’t copy");
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setState(""), 1800);
  };
  return (
    <div className="flex items-start gap-3 rounded-[8px] bg-[var(--ro-sunken)] pl-4 pr-1.5">
      <pre tabIndex={0} aria-label="Code" style={max ? { maxHeight: max } : undefined} className={`min-w-0 flex-1 overflow-auto py-3.5 font-mono text-[14px] leading-[1.6] ${wrap ? "whitespace-pre-wrap break-words" : ""}`}><code>{body}</code></pre>
      <button type="button" onClick={copy} className="mt-1.5 shrink-0 rounded-[6px] px-3 py-2 text-[15px] font-medium hover:bg-[var(--ro-line)]"><span aria-live="polite">{state || "Copy"}</span></button>
    </div>
  );
}

"use client";

import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

export interface FileDropItem {
  id: string;
  name: string;
  /** Bytes. */
  size: number;
  type: string;
  /** Missing for files that were already on the server. */
  file?: File;
  /** Address of a preview image. */
  url?: string;
  /** "ready" means chosen, with no `upload` function to send it. "refused" broke a rule and is never sent. */
  status: "ready" | "waiting" | "uploading" | "done" | "failed" | "refused";
  /** 0 to 1. */
  progress: number;
  /** What went wrong, in words for the person. */
  error?: string;
  /** Whatever `upload` resolved with. */
  result?: unknown;
}

export interface FileDropHandle {
  /** Add files from code, as if they had been dropped. */
  addFiles: (files: File[]) => void;
  /** Open the system file picker. */
  browse: () => void;
}

export interface FileDropProps {
  /** Sends one file. Call `onProgress` with 0 to 1, stop when `signal` aborts, throw an Error whose message a person can read. */
  upload?: (file: File, tools: { onProgress: (fraction: number) => void; signal: AbortSignal }) => Promise<unknown>;
  /** Name of the field. */
  label: string;
  /** Same format as a file input: ".pdf,image/*". */
  accept?: string;
  /** Largest file allowed, in bytes. */
  maxSize?: number;
  /** Most files allowed. */
  maxFiles?: number;
  /** @default true */
  multiple?: boolean;
  /** Replaces the rules line written from `accept`, `maxSize` and `maxFiles`. */
  hint?: string;
  /** Items, if you control them. Store what `onValueChange` gives you. */
  value?: FileDropItem[];
  /** Items to start with, for example files already attached to a record. */
  defaultValue?: FileDropItem[];
  onValueChange?: (items: FileDropItem[]) => void;
  /** For form posting. Without `upload` the files are posted; with it, each string that `upload` resolved with. */
  name?: string;
  /** Uploads at the same time. @default 3 */
  parallel?: number;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

const CSS = `
.ro-drop-well{--ro-drop-edge:color-mix(in srgb,var(--ro-fg,#16181a) 46%,var(--ro-bg,#fff));box-shadow:inset 0 0 0 1px var(--ro-drop-edge),inset 0 1px 2px rgba(12,14,16,.07);transition:box-shadow 160ms ease,background-color 160ms ease}
input:enabled:hover+.ro-drop-well,.ro-drop-well[data-near]{--ro-drop-edge:var(--ro-fg,#16181a)}
.ro-drop-well[data-over]{box-shadow:inset 0 0 0 2px var(--ro-drop-edge),inset 0 3px 8px rgba(12,14,16,.14)}
.ro-drop-paper{transition:transform 260ms cubic-bezier(.22,.9,.28,1)}
.ro-drop-well[data-near] .ro-drop-paper{transform:translateY(-3px)}
.ro-drop-well[data-over] .ro-drop-paper{transform:translateY(5px)}
.ro-drop-still .ro-drop-paper{transition:none;transform:none!important}
.ro-drop-row{animation:ro-drop-in 220ms ease both}
.ro-drop-bar{transition:transform 200ms linear}
@keyframes ro-drop-in{from{opacity:0}}
`;

const focusRing =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
let seq = 0;

function bytes(n: number): string {
  if (n < 1000) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do {
    n /= 1000;
    i++;
  } while (n >= 999.5 && i < units.length - 1);
  return `${n < 10 && i > 0 ? Math.round(n * 10) / 10 : Math.round(n)} ${units[i]}`;
}

function kinds(accept?: string): string[] {
  const names = (accept ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean).map((t) => {
    if (t === "image/*") return "images";
    if (t === "video/*") return "videos";
    if (t === "audio/*") return "audio";
    const short = t.replace(/^\./, "").replace(/^.*\//, "");
    return short === "jpeg" ? "JPG" : short.toUpperCase();
  });
  return Array.from(new Set(names));
}

function either(list: string[]): string {
  return list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} or ${list[list.length - 1]}`;
}

function fits(accept: string | undefined, name: string, type: string): boolean {
  const rules = (accept ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!rules.length) return true;
  const n = name.toLowerCase();
  const t = type.toLowerCase();
  return rules.some((r) => (r.startsWith(".") ? n.endsWith(r) : r.endsWith("/*") ? t.startsWith(r.slice(0, -1)) : t === r));
}

const countable = (i: FileDropItem) => i.status !== "refused";
const plural = (n: number) => (n === 1 ? "1 file" : `${n} files`);

/**
 * FileDrop: drop, browse or paste. Underneath is a real file input, so it is reachable by keyboard,
 * opens the phone's own picker, and posts with a form. The rules are stated before anyone breaks them.
 */
export const FileDrop = forwardRef<FileDropHandle, FileDropProps>(function FileDrop(
  {
    upload,
    label,
    accept,
    maxSize,
    maxFiles,
    multiple = true,
    hint,
    value,
    defaultValue,
    onValueChange,
    name,
    parallel = 3,
    disabled = false,
    required,
    className,
  },
  ref,
) {
  const still = usePrefersReducedMotion();
  const uid = useId();
  const [inner, setInner] = useState<FileDropItem[]>(defaultValue ?? []);
  const items = value ?? inner;
  const latest = useRef(items);
  latest.current = items;

  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const jobs = useRef(new Map<string, AbortController>());
  const urls = useRef(new Map<string, string>());
  const [near, setNear] = useState(false);
  const [over, setOver] = useState<{ n: number; bad: boolean } | null>(null);
  const [note, setNote] = useState("");
  const [said, setSaid] = useState("");
  const limit = multiple ? maxFiles : 1;

  const commit = useCallback(
    (change: (old: FileDropItem[]) => FileDropItem[]) => {
      const next = change(latest.current);
      latest.current = next;
      if (value === undefined) setInner(next);
      onValueChange?.(next);
    },
    [onValueChange, value],
  );
  const patch = useCallback(
    (id: string, part: Partial<FileDropItem>) => commit((old) => old.map((i) => (i.id === id ? { ...i, ...part } : i))),
    [commit],
  );

  const rules = useMemo(() => {
    if (hint !== undefined) return hint;
    const k = kinds(accept);
    const parts = [
      k.length ? either(k) : "Any kind of file",
      maxSize ? `up to ${bytes(maxSize)}${multiple ? " each" : ""}` : "",
      limit && multiple ? `${limit} at most` : "",
    ].filter(Boolean);
    const s = parts.join(", ");
    return s.charAt(0).toUpperCase() + s.slice(1) + ".";
  }, [accept, hint, limit, maxSize, multiple]);

  /* Uploading: a small queue that tops itself up. */
  const pump = useCallback(() => {
    if (!upload) return;
    for (const item of latest.current) {
      if (jobs.current.size >= parallel) return;
      if (item.status !== "waiting" || !item.file || jobs.current.has(item.id)) continue;
      const { id } = item;
      const job = new AbortController();
      jobs.current.set(id, job);
      patch(id, { status: "uploading", progress: 0, error: undefined });
      const mine = () => jobs.current.get(id) === job;
      let painted = 0;
      upload(item.file, {
        signal: job.signal,
        onProgress: (f) => {
          const t = performance.now();
          if (!mine() || (t - painted < 60 && f < 1)) return;
          painted = t;
          patch(id, { progress: Math.min(1, Math.max(0, f)) });
        },
      })
        .then(
          (result) => {
            if (!mine()) return;
            patch(id, { status: "done", progress: 1, result });
            setSaid(`${item.name} uploaded.`);
          },
          (reason) => {
            if (!mine()) return;
            const error = reason instanceof Error && reason.message ? reason.message : "The upload failed.";
            patch(id, { status: "failed", error });
            setSaid(`${item.name} did not upload. ${error}`);
          },
        )
        .finally(() => {
          if (mine()) jobs.current.delete(id);
          pump();
        });
    }
  }, [parallel, patch, upload]);

  const add = useCallback(
    (files: File[], folders = 0) => {
      if (disabled) return;
      if (!files.length) {
        if (folders) setNote("A folder cannot be added. Open it and choose the files inside.");
        return;
      }
      if (!multiple) files = files.slice(0, 1);
      if (!multiple) latest.current.forEach((i) => jobs.current.get(i.id)?.abort()), jobs.current.clear();
      const before = multiple ? latest.current : [];
      let room = (limit ?? Infinity) - before.filter(countable).length;
      let twice = 0;
      const fresh: FileDropItem[] = [];
      for (const file of files) {
        const same = (i: FileDropItem) => i.status !== "refused" && i.name === file.name && i.size === file.size;
        if (before.some(same) || fresh.some(same)) {
          twice++;
          continue;
        }
        let error: string | undefined;
        if (!fits(accept, file.name, file.type)) error = `Wrong kind of file. Use ${either(kinds(accept))}.`;
        else if (maxSize && file.size > maxSize) error = `Too large. The limit is ${bytes(maxSize)}.`;
        else if (file.size === 0) error = "This file is empty.";
        else if (room <= 0) error = `No room. ${limit} is the most you can add.`;
        const id = `f${++seq}-${file.name}`;
        let url: string | undefined;
        if (!error) {
          room--;
          if (file.type.startsWith("image/")) urls.current.set(id, (url = URL.createObjectURL(file)));
        }
        fresh.push({
          id,
          name: file.name,
          size: file.size,
          type: file.type,
          file,
          url,
          progress: 0,
          error,
          status: error ? "refused" : upload ? "waiting" : "ready",
        });
      }
      commit(() => [...before, ...fresh]);
      const good = fresh.filter(countable).length;
      const bad = fresh.length - good;
      setNote(
        [
          twice ? (twice === 1 ? "One file was already on the list." : `${twice} files were already on the list.`) : "",
          folders ? "Folders were left out." : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      setSaid([good ? `${plural(good)} added.` : "", bad ? `${plural(bad)} refused: ${fresh.find((f) => f.error)!.error}` : ""].join(" "));
      pump();
    },
    [accept, commit, disabled, limit, maxSize, multiple, pump, upload],
  );

  useImperativeHandle(ref, () => ({ addFiles: (f) => add(f), browse: () => input.current?.click() }), [add]);

  /** After a press on a button that is about to disappear, put focus somewhere sensible. */
  const focusRow = (id?: string) =>
    requestAnimationFrame(() => {
      const row = id && Array.from(list.current?.children ?? []).find((el) => (el as HTMLElement).dataset.id === id);
      ((row && row.querySelector<HTMLElement>("[data-remove]")) || input.current)?.focus({ preventScroll: true });
    });

  const remove = (id: string) => {
    const job = jobs.current.get(id);
    jobs.current.delete(id);
    job?.abort();
    const url = urls.current.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.current.delete(id);
    const at = latest.current.findIndex((i) => i.id === id);
    const item = latest.current[at];
    const next = latest.current[at + 1] ?? latest.current[at - 1];
    commit((old) => old.filter((i) => i.id !== id));
    setNote("");
    setSaid(`${item?.name ?? "File"} removed.`);
    focusRow(next?.id);
    pump();
  };

  /* Keep the native input holding what the list shows, so a plain form post works. */
  useEffect(() => {
    if (upload || !input.current || typeof DataTransfer === "undefined") return;
    const dt = new DataTransfer();
    items.forEach((i) => i.file && i.status === "ready" && dt.items.add(i.file));
    input.current.files = dt.files;
  }, [items, upload]);

  useEffect(() => {
    const j = jobs.current;
    const u = urls.current;
    return () => {
      j.forEach((c) => c.abort());
      j.clear();
      u.forEach((x) => URL.revokeObjectURL(x));
      u.clear();
    };
  }, []);

  /* Files dragged anywhere over the window wake the field up. A near miss must not open the file and lose the page. */
  useEffect(() => {
    if (disabled) return;
    let depth = 0;
    const carries = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
    const enter = (e: DragEvent) => {
      if (carries(e) && ++depth === 1) setNear(true);
    };
    const leave = (e: DragEvent) => {
      if (carries(e) && --depth <= 0) (depth = 0), setNear(false);
    };
    const hover = (e: DragEvent) => {
      if (!carries(e) || e.defaultPrevented) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = "none";
    };
    const drop = (e: DragEvent) => {
      depth = 0;
      setNear(false);
      if (carries(e) && !e.defaultPrevented) e.preventDefault();
    };
    const paste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      const el = root.current;
      if (!files.length || !el || !(el.contains(document.activeElement) || el.matches(":hover"))) return;
      e.preventDefault();
      add(files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", hover);
    window.addEventListener("drop", drop);
    document.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", hover);
      window.removeEventListener("drop", drop);
      document.removeEventListener("paste", paste);
    };
  }, [add, disabled]);

  /* When a row goes, the ones below slide up into its place. */
  const tops = useRef(new Map<string, number>());
  useIsoLayoutEffect(() => {
    const seen = new Map<string, number>();
    Array.from(list.current?.children ?? []).forEach((n) => {
      const el = n as HTMLElement;
      const id = el.dataset.id!;
      const y = el.offsetTop;
      const was = tops.current.get(id);
      seen.set(id, y);
      if (was !== undefined && was !== y && !still)
        el.animate([{ transform: `translateY(${was - y}px)` }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.22,.9,.28,1)" });
    });
    tops.current = seen;
  });

  const real = items.filter(countable);
  const sent = real.filter((i) => i.status === "done").length;
  const active = real.some((i) => i.status === "uploading" || i.status === "waiting");
  const failed = real.filter((i) => i.status === "failed").length;
  const full = limit !== undefined && multiple && real.length >= limit;

  const headline = over
    ? over.bad
      ? `That will not work here. Use ${either(kinds(accept))}.`
      : `Drop to add ${over.n > 1 ? plural(over.n) : "it"}`
    : full
      ? `That is all ${limit}`
      : null;

  return (
    <div ref={root} role="group" aria-labelledby={`${uid}-l`} className={cn("w-full text-[color:var(--ro-fg,#16181a)]", still && "ro-drop-still", className)}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span id={`${uid}-l`} className="text-sm font-medium leading-5">
          {label}
        </span>
        {real.length ? (
          <span className="shrink-0 text-[13px] tabular-nums leading-5 text-[color:var(--ro-muted,#62676d)]">
            {active ? `${sent} of ${real.length} sent` : failed ? `${failed} not sent` : limit && multiple ? `${real.length} of ${limit}` : plural(real.length)}
          </span>
        ) : null}
      </div>

      <div className="relative">
        <input
          ref={input}
          id={uid}
          type="file"
          name={upload ? undefined : name}
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          required={required && !real.length}
          aria-labelledby={`${uid}-l`}
          aria-describedby={`${uid}-r`}
          className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) add(files);
            if (upload) e.target.value = "";
          }}
          onDragOver={(e) => {
            const dt = e.dataTransfer;
            if (disabled || !Array.from(dt.types).includes("Files")) return;
            e.preventDefault();
            dt.dropEffect = "copy";
            const held = Array.from(dt.items).filter((i) => i.kind === "file");
            // Browsers share the type but not the name until the drop, so only call out a clear mismatch.
            const mimes = (accept ?? "").split(",").every((r) => r.includes("/"));
            const bad = !!accept && mimes && held.length > 0 && held.every((i) => i.type && !fits(accept, "", i.type));
            setOver((o) => (o && o.n === held.length && o.bad === bad ? o : { n: held.length, bad }));
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(null);
            const entries = Array.from(e.dataTransfer.items).map((i) => i.webkitGetAsEntry?.());
            const folders = entries.filter((x) => x?.isDirectory).map((x) => x!.name);
            add(Array.from(e.dataTransfer.files).filter((f) => !folders.includes(f.name) || f.type), folders.length);
          }}
        />
        <div
          data-near={near && !disabled ? "" : undefined}
          data-over={over ? "" : undefined}
          className={cn(
            "ro-drop-well pointer-events-none flex min-h-[76px] items-center gap-4 rounded-[var(--ro-radius,10px)] bg-[var(--ro-sunken,#f1f2f3)] py-3 pl-4 pr-4",
            "peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[color:var(--ro-fg,#16181a)]",
            disabled && "opacity-60",
          )}
          style={{ ["--ro-drop-edge" as string]: over?.bad ? "var(--ro-bad,#c2281d)" : undefined }}
        >
          <Tray bad={!!over?.bad} />
          <div className="min-w-0 flex-1">
            <p className="m-0 text-sm leading-5">
              {headline ?? (
                <>
                  Drop {multiple ? "files" : "a file"} here, paste, or{" "}
                  <span className="font-medium underline decoration-[color:var(--ro-muted,#62676d)] underline-offset-[3px]">browse</span>
                </>
              )}
            </p>
            <p id={`${uid}-r`} className="m-0 mt-0.5 text-[13px] leading-[18px] text-[color:var(--ro-muted,#62676d)]">
              {rules}
            </p>
          </div>
        </div>
      </div>

      {note ? <p className="m-0 mt-2 text-[13px] leading-[18px] text-[color:var(--ro-muted,#62676d)]">{note}</p> : null}

      {items.length ? (
        <ul ref={list} className="relative m-0 mt-2 list-none p-0">
          {items.map((i) => (
            <Row
              key={i.id}
              item={i}
              disabled={disabled}
              onRemove={() => remove(i.id)}
              onRetry={() => {
                patch(i.id, { status: "waiting", error: undefined, progress: 0 });
                setSaid(`Trying ${i.name} again.`);
                focusRow(i.id);
                pump();
              }}
            />
          ))}
        </ul>
      ) : null}

      {upload && name
        ? items.filter((i) => i.status === "done" && typeof i.result === "string").map((i) => <input key={i.id} type="hidden" name={name} value={i.result as string} />)
        : null}
      <span role="status" className="sr-only">
        {said}
      </span>
    </div>
  );
});

/** A sheet of paper going into a slot. It lifts when files come near and slides in when they are over it. */
function Tray({ bad }: { bad: boolean }) {
  const ink = bad ? "var(--ro-bad,#c2281d)" : "var(--ro-fg,#16181a)";
  return (
    <svg aria-hidden width="40" height="44" viewBox="0 0 40 44" fill="none" className="shrink-0" strokeLinejoin="round" strokeLinecap="round">
      <g className="ro-drop-paper">
        <path d="M10 7.5A1.5 1.5 0 0 1 11.5 6H23l7 7v20H10z" fill="var(--ro-surface,#fff)" stroke={ink} strokeWidth="1.4" />
        <path d="M23 6v5.5A1.5 1.5 0 0 0 24.5 13H30" stroke={ink} strokeWidth="1.4" />
        <path d="M14 18h12M14 22h8" stroke="var(--ro-muted,#62676d)" strokeWidth="1.4" />
      </g>
      <path d="M3 27h6.5l2 3.5h17l2-3.5H37v10.5a2.5 2.5 0 0 1-2.5 2.5h-29A2.5 2.5 0 0 1 3 37.5z" fill="var(--ro-surface,#fff)" stroke={ink} strokeWidth="1.4" />
    </svg>
  );
}

function Row({ item: i, disabled, onRemove, onRetry }: { item: FileDropItem; disabled: boolean; onRemove: () => void; onRetry: () => void }) {
  const [broken, setBroken] = useState(false);
  const dot = i.name.lastIndexOf(".");
  // Shorten the middle: the end of a file name is often the part that tells two apart.
  const cut = i.name.length > 14 ? Math.max(dot > 0 ? dot - 4 : 0, i.name.length - 9) : i.name.length;
  const sending = i.status === "uploading" || i.status === "waiting";
  const wrong = i.status === "failed" || i.status === "refused";
  const pct = Math.floor(i.progress * 100);
  const button = cn(
    "relative h-8 shrink-0 rounded-[7px] text-[13px] font-medium transition-colors duration-150 after:absolute after:-inset-1 after:content-[''] hover:bg-[var(--ro-sunken,#f1f2f3)]",
    focusRing,
  );
  return (
    <li data-id={i.id} className="ro-drop-row flex items-center gap-3 border-b border-[color:var(--ro-line,#d9dcdf)] py-2 last:border-b-0">
      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-[var(--ro-sunken,#f1f2f3)]" style={{ opacity: i.status === "refused" ? 0.5 : 1 }}>
        {i.url && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={i.url} alt="" className="h-full w-full object-cover" onError={() => setBroken(true)} />
        ) : (
          <svg aria-hidden width="26" height="30" viewBox="0 0 26 30" fill="none">
            <path d="M3 3.5A1.5 1.5 0 0 1 4.5 2H16l7 7v17.5a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 3 26.5z" fill="var(--ro-surface,#fff)" stroke="var(--ro-muted,#62676d)" strokeWidth="1.2" />
            <path d="M16 2v5.5A1.5 1.5 0 0 0 17.5 9H23" stroke="var(--ro-muted,#62676d)" strokeWidth="1.2" />
            <text x="13" y="21.5" textAnchor="middle" fontSize="7" fontWeight="600" fill="var(--ro-fg,#16181a)">
              {(dot > 0 ? i.name.slice(dot + 1, dot + 5) : "file").toUpperCase()}
            </text>
          </svg>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 flex text-sm leading-5" title={i.name}>
          <span className="truncate whitespace-pre">{i.name.slice(0, cut)}</span>
          <span className="shrink-0 whitespace-pre">{i.name.slice(cut)}</span>
        </p>
        {sending ? (
          <div className="flex h-[18px] items-center gap-3">
            <div
              role="progressbar"
              aria-label={`Uploading ${i.name}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="h-1 flex-1 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--ro-fg,#16181a)_14%,transparent)]"
            >
              <div className="ro-drop-bar h-full w-full origin-left rounded-full bg-[var(--ro-accent,#16181a)] rtl:origin-right" style={{ transform: `scaleX(${i.progress})` }} />
            </div>
            <span className="w-[52px] shrink-0 text-right text-[13px] tabular-nums leading-4 text-[color:var(--ro-muted,#62676d)]">
              {i.status === "waiting" ? "Waiting" : `${pct}%`}
            </span>
          </div>
        ) : (
          <p className={cn("m-0 text-[13px] leading-[18px]", wrong ? "text-[color:var(--ro-bad,#c2281d)]" : "text-[color:var(--ro-muted,#62676d)]")}>
            {wrong ? i.error : <span className="tabular-nums">{bytes(i.size)}</span>}
          </p>
        )}
      </div>
      {i.status === "done" ? (
        <svg role="img" aria-label="Uploaded" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="var(--ro-good,#0b7a4b)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
          <path d="m4 9.5 3.3 3.2L14 5.7" />
        </svg>
      ) : null}
      {i.status === "failed" ? (
        <button type="button" disabled={disabled} className={cn(button, "border border-[color:var(--ro-line,#d9dcdf)] px-2.5")} aria-label={`Try ${i.name} again`} onClick={onRetry}>
          Try again
        </button>
      ) : null}
      <button
        type="button"
        data-remove=""
        disabled={disabled}
        aria-label={`${sending ? "Cancel" : "Remove"} ${i.name}`}
        className={cn(button, "-mr-1.5 grid w-8 place-items-center text-[color:var(--ro-muted,#62676d)] hover:text-[color:var(--ro-fg,#16181a)]")}
        onClick={onRemove}
      >
        <svg aria-hidden width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="m3 3 8 8M11 3l-8 8" />
        </svg>
      </button>
    </li>
  );
}

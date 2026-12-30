"use client";

import { useId, useRef, useState } from "react";
import { Dock, DockItem, DockSeparator, DockTile } from "@/components/reactomega/dock";
import { FileDrop, type FileDropHandle, type FileDropItem } from "@/components/reactomega/file-drop";
import { HoldButton } from "@/components/reactomega/hold-button";
import { ImageCompare } from "@/components/reactomega/image-compare";
import { Sheet } from "@/components/reactomega/sheet";
import { Toaster, toast } from "@/components/reactomega/toast";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const muted = "text-[color:var(--ro-muted,#62676d)]";
const ring =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]";
const plain = `h-10 rounded-lg border border-[color:var(--ro-line,#d9dcdf)] bg-[var(--ro-surface,#ffffff)] px-3.5 text-sm font-medium transition-[background-color,transform] duration-150 hover:bg-[var(--ro-sunken,#f1f2f3)] active:translate-y-px disabled:opacity-50 ${ring}`;
const strong = `h-10 rounded-lg bg-[var(--ro-accent,#16181a)] px-3.5 text-sm font-medium text-[color:var(--ro-accent-fg,#ffffff)] transition-transform duration-150 active:translate-y-px disabled:opacity-50 ${ring}`;
const page = "relative h-full w-full text-[color:var(--ro-fg,#16181a)]";

/* ---------------------------------------------------------------- toast -- */

const ORDERS = [
  { id: "o1", who: "Marit Solberg", what: "2 rye loaves, 6 cardamom buns", at: "07:30" },
  { id: "o2", who: "The school kitchen", what: "40 bread rolls", at: "08:00" },
  { id: "o3", who: "Jonas Lind", what: "Birthday cake, lemon and poppy seed", at: "10:15" },
  { id: "o4", who: "Nadia Rahimi", what: "1 sourdough, sliced", at: "11:00" },
];

function ToastDemo() {
  const scope = useId();
  const [gone, setGone] = useState<string[]>([]);
  const tries = useRef(0);
  const left = ORDERS.filter((o) => !gone.includes(o.id));

  const send = () =>
    toast.promise(
      async () => {
        await wait(1600);
        if (tries.current++ % 2 === 0) throw new Error();
      },
      {
        toaster: scope,
        loading: "Sending to the bakehouse",
        success: "The bakehouse has the list",
        error: "The list was not sent",
        descriptions: { success: `${left.length} orders for tomorrow morning.`, error: "Their printer is not answering." },
      },
    );

  return (
    <div className={`${page} flex flex-col p-5 sm:p-8`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="m-0 text-[17px] font-semibold leading-6 tracking-[-0.01em]">Saturday pick-ups</h3>
          <p className={`m-0 text-sm leading-5 ${muted}`}>{left.length === 1 ? "1 order to hand over" : `${left.length} orders to hand over`}</p>
        </div>
        <button type="button" className={plain} onClick={send}>
          Send list
        </button>
      </div>
      <ul className="m-0 mt-4 list-none border-t border-[color:var(--ro-line,#d9dcdf)] p-0">
        {left.map((o) => (
          <li key={o.id} className="flex items-center gap-4 border-b border-[color:var(--ro-line,#d9dcdf)] py-2">
            <span className="w-11 shrink-0 text-sm font-medium tabular-nums">{o.at}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm leading-5">{o.who}</span>
              <span className={`block truncate text-[13px] leading-[18px] ${muted}`}>{o.what}</span>
            </span>
            <button
              type="button"
              className={`${plain} shrink-0`}
              aria-label={`Hand over to ${o.who}`}
              onClick={() => {
                setGone((g) => [...g, o.id]);
                toast(`${o.who} has collected`, {
                  toaster: scope,
                  description: o.what,
                  action: { label: "Undo", onClick: () => setGone((g) => g.filter((x) => x !== o.id)) },
                });
              }}
            >
              Hand over
            </button>
          </li>
        ))}
      </ul>
      {left.length ? null : (
        <p className={`mt-6 text-sm ${muted}`}>
          Everything has been collected.{" "}
          <button type="button" className={`rounded font-medium text-[color:var(--ro-fg,#16181a)] underline underline-offset-[3px] ${ring}`} onClick={() => setGone([])}>
            Start the day again
          </button>
        </p>
      )}
      <Toaster id={scope} className="absolute" />
    </div>
  );
}

/* ---------------------------------------------------------------- sheet -- */

const JOBS = [
  { label: "Straighten rear wheel", price: 28 },
  { label: "New brake pads, front and rear", price: 34 },
  { label: "Replace chain", price: 31 },
  { label: "Adjust gears", price: 18 },
  { label: "Clean and oil", price: 12 },
  { label: "New handlebar tape", price: 22 },
];

function Bicycle() {
  return (
    <svg viewBox="0 0 220 132" fill="none" role="img" aria-label="Green touring bicycle" className="block w-full" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="110" cy="125" rx="96" ry="4" fill="var(--ro-fg,#16181a)" opacity=".08" />
      {[46, 174].map((x) => (
        <g key={x}>
          <circle cx={x} cy="86" r="36" stroke="color-mix(in srgb, var(--ro-fg,#16181a) 74%, var(--ro-bg,#fff))" strokeWidth="4.5" />
          <circle cx={x} cy="86" r="32.2" stroke="#b9a88a" strokeWidth="2.6" />
          {Array.from({ length: 14 }, (_, i) => {
            const a = (i / 14) * Math.PI * 2;
            return (
              <path key={i} d={`M${x} 86L${(x + Math.cos(a) * 31).toFixed(1)} ${(86 + Math.sin(a) * 31).toFixed(1)}`} stroke="var(--ro-muted,#62676d)" strokeWidth=".7" opacity=".75" />
            );
          })}
          <circle cx={x} cy="86" r="3.5" fill="var(--ro-muted,#62676d)" />
        </g>
      ))}
      <path d="M46 82.5 98 81M46 89.5l52 4.5" stroke="var(--ro-muted,#62676d)" strokeWidth="1.5" />
      <path d="m156 38 6 20 12 28" stroke="#2f6b57" strokeWidth="5" />
      <path d="M46 86 86 42 98 87zM86 42l72 2-60 43" stroke="#2f6b57" strokeWidth="5.5" />
      <path d="M86 42 82 28" stroke="var(--ro-muted,#62676d)" strokeWidth="4" />
      <path d="M68 25c8-4 18-2 30 1-6 4-20 6-30-1Z" fill="#7a4a2b" stroke="#7a4a2b" strokeWidth="2" />
      <path d="m156 38-2-8 12-3c8-1 10 10 1 11" stroke="var(--ro-fg,#16181a)" strokeWidth="4" />
      <circle cx="98" cy="87" r="10" stroke="var(--ro-fg,#16181a)" strokeWidth="3" fill="var(--ro-bg,#ffffff)" />
      <path d="m98 87 8 17m-5 1 11-2" stroke="var(--ro-fg,#16181a)" strokeWidth="3.5" />
    </svg>
  );
}

function SheetDemo() {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState({ jobs: [0, 1], note: "Clicks when pedalling uphill." });
  const [draft, setDraft] = useState(saved);
  const field = useId();
  const total = (j: number[]) => j.reduce((sum, i) => sum + JOBS[i].price, 0);
  const dirty = draft.note !== saved.note || [...draft.jobs].sort().join() !== [...saved.jobs].sort().join();

  return (
    <div className={`${page} flex items-center p-5 sm:p-8`}>
      <div className="mx-auto grid w-full max-w-[540px] items-center gap-6 sm:grid-cols-[1fr_1fr] sm:gap-9">
        <div className="mx-auto w-full max-w-[210px] sm:max-w-none">
          <Bicycle />
        </div>
        <div>
          <p className={`m-0 text-[13px] leading-5 ${muted}`}>Ticket 2186, promised for Thursday</p>
          <h3 className="m-0 text-[17px] font-semibold leading-6 tracking-[-0.01em]">Green touring bike</h3>
          <ul className="m-0 mt-2.5 list-none border-t border-[color:var(--ro-line,#d9dcdf)] p-0 text-sm">
            {saved.jobs.slice(0, 3).map((i) => (
              <li key={i} className="flex justify-between gap-3 border-b border-[color:var(--ro-line,#d9dcdf)] py-1.5 leading-5">
                <span className="truncate">{JOBS[i].label}</span>
                <span className="tabular-nums">€{JOBS[i].price}</span>
              </li>
            ))}
          </ul>
          <p className="m-0 mt-2 flex justify-between text-sm font-medium leading-5">
            <span>{saved.jobs.length > 3 ? `Total for ${saved.jobs.length} jobs` : "Total"}</span>
            <span className="tabular-nums">€{total(saved.jobs)}</span>
          </p>
          <Sheet
            open={open}
            onOpenChange={(o) => {
              if (o) setDraft(saved);
              setOpen(o);
            }}
            trigger={
              <button type="button" className={`${plain} mt-4`}>
                Edit the work
              </button>
            }
            title="Green touring bike"
            description="Ticket 2186, for Ines Duarte"
            snapPoints={[0.58, 0.94]}
            guard={dirty && "This ticket has changes you have not saved."}
            footer={
              <div className="flex items-center justify-between gap-3">
                <p className="m-0 text-sm">
                  <span className={muted}>Total</span> <span className="text-[17px] font-semibold tabular-nums">€{total(draft.jobs)}</span>
                </p>
                <button
                  type="button"
                  className={strong}
                  onClick={() => {
                    setSaved(draft);
                    setOpen(false);
                  }}
                >
                  Save ticket
                </button>
              </div>
            }
          >
            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-1 p-0 text-sm font-medium">Work to do</legend>
              {JOBS.map((j, i) => (
                <label key={j.label} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-[color:var(--ro-line,#d9dcdf)] text-sm">
                  <input
                    type="checkbox"
                    className={`h-[18px] w-[18px] shrink-0 accent-[var(--ro-accent,#16181a)] ${ring}`}
                    checked={draft.jobs.includes(i)}
                    onChange={() => setDraft((d) => ({ ...d, jobs: d.jobs.includes(i) ? d.jobs.filter((x) => x !== i) : [...d.jobs, i] }))}
                  />
                  <span className="flex-1">{j.label}</span>
                  <span className={`tabular-nums ${muted}`}>€{j.price}</span>
                </label>
              ))}
            </fieldset>
            <label htmlFor={field} className="mb-1.5 mt-5 block text-sm font-medium">
              What the owner told us
            </label>
            <textarea
              id={field}
              rows={3}
              className={`block w-full resize-none rounded-lg border border-[color:color-mix(in_srgb,var(--ro-fg,#16181a)_46%,transparent)] bg-[var(--ro-surface,#ffffff)] px-3 py-2 text-base leading-6 sm:text-sm ${ring}`}
              value={draft.note}
              onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
            />
            <p className="mb-1 mt-5 text-sm font-medium">Seen before</p>
            <ul className={`m-0 list-none p-0 text-sm leading-6 ${muted}`}>
              <li>March: two new tyres, €64</li>
              <li>Last October: winter check, €35</li>
              <li>Last June: bottom bracket replaced, €58</li>
            </ul>
          </Sheet>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- hold-button -- */

function wave(seed: number, n = 84) {
  return Array.from({ length: n }, (_, i) => {
    const t = i / n;
    const phrase = Math.pow(Math.abs(Math.sin(t * Math.PI * (2.4 + seed))), 0.7);
    const grain = Math.abs(Math.sin(i * 12.9898 * seed) * 43758.5453) % 1;
    return Math.max(0.05, Math.min(1, phrase * (0.35 + 0.65 * grain) * Math.min(1, t * 14, (1 - t) * 9)));
  });
}

function Wave({ seed, dim }: { seed: number; dim: boolean }) {
  return (
    <svg viewBox="0 0 336 60" preserveAspectRatio="none" aria-hidden className="block h-[60px] w-full transition-opacity duration-300" style={{ opacity: dim ? 0.12 : 1 }}>
      {wave(seed).map((h, i) => (
        <rect key={i} x={i * 4 + 0.75} width="2.5" y={(30 - h * 28).toFixed(2)} height={(h * 56).toFixed(2)} rx="1" fill="currentColor" />
      ))}
    </svg>
  );
}

function HoldDemo() {
  const [erased, setErased] = useState(false);
  const [round, setRound] = useState(0);
  const [final, setFinal] = useState(false);
  return (
    <div className={`${page} flex items-center p-5 sm:p-8`}>
      <div className="mx-auto w-full max-w-[480px]">
        <p className={`m-0 text-[13px] leading-5 ${muted}`}>Second movement, cello and piano</p>
        <div className="mt-0.5 flex items-baseline justify-between gap-3">
          <h3 className="m-0 text-[17px] font-semibold leading-6 tracking-[-0.01em]">Take 7</h3>
          <span className="text-sm tabular-nums">{erased ? "0:00" : "4:12"}</span>
        </div>
        <div className="mt-3 rounded-[var(--ro-radius,10px)] bg-[var(--ro-sunken,#f1f2f3)] px-3 py-4 shadow-[inset_0_1px_2px_rgba(12,14,16,0.08)]">
          <Wave seed={1.37} dim={erased} />
        </div>
        <p className="m-0 mt-3 min-h-10 text-sm leading-5">
          {final
            ? "Take 7 is gone from the tape."
            : erased
              ? "Take 7 is off the tape. You can still bring it back."
              : "The cello comes in late at 2:50. There is no other copy of this take."}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <HoldButton
            key={round}
            armedLabel="Press again to erase"
            busyLabel="Erasing"
            doneLabel="Erased"
            onConfirm={async () => {
              await wait(500);
              setErased(true);
            }}
            onUndo={() => setErased(false)}
            onFinal={() => setFinal(true)}
          >
            Hold to erase
          </HoldButton>
          {final ? (
            <button
              type="button"
              className={plain}
              onClick={() => {
                setErased(false);
                setFinal(false);
                setRound((r) => r + 1);
              }}
            >
              Record it again
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- file-drop -- */

const JAR = (sky: string, clay: string, dark: string, turn: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 48 48"><defs><linearGradient id="g"><stop stop-color="${dark}"/><stop offset=".4" stop-color="${clay}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs><rect width="48" height="48" fill="${sky}"/><rect y="37" width="48" height="11" fill="#000" opacity=".12"/><ellipse cx="25" cy="40" rx="12" ry="2" opacity=".25"/><path d="M19 8h10l-1.5 5c7 3 9.5 8 9.5 13 0 7-5 10-7.5 14h-11C16 36 11 33 11 26c0-5 2.5-10 9.5-13z" fill="url(#g)"/><path d="M${12 + turn} 23c6 3 17 3 24 0M${12 + turn} 27c6 3 17 3 24 0" stroke="${dark}" stroke-width="1.4" fill="none"/><path d="M19 8h10" stroke="#fff" stroke-opacity=".5"/></svg>`;
const jarUrl = (...a: Parameters<typeof JAR>) => `data:image/svg+xml,${encodeURIComponent(JAR(...a))}`;

const ATTACHED: FileDropItem[] = [
  { id: "a1", name: "Storage jar, front.jpg", size: 3_420_000, type: "image/jpeg", url: jarUrl("#cfd4d6", "#c77f4f", "#7d4426", 0), status: "done", progress: 1 },
];

async function sample(name: string, art: string): Promise<File> {
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(art)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = 480;
  c.getContext("2d")!.drawImage(img, 0, 0, 480, 480);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.9));
  return new File([blob], name, { type: "image/jpeg" });
}

function FileDemo() {
  const drop = useRef<FileDropHandle>(null);
  const failedOnce = useRef(false);
  const [used, setUsed] = useState(false);

  const upload = async (file: File, { onProgress, signal }: { onProgress: (f: number) => void; signal: AbortSignal }) => {
    const breaks = file.name.includes("base") && !failedOnce.current;
    for (let f = 0; f < 1; f += 0.02 + Math.random() * 0.05) {
      if (signal.aborted) return;
      if (breaks && f > 0.62) {
        failedOnce.current = true;
        throw new Error("The connection dropped.");
      }
      onProgress(f);
      await wait(90);
    }
    onProgress(1);
    return file.name;
  };

  return (
    <div className={`${page} overflow-y-auto p-5 sm:p-8`}>
      <div className="mx-auto w-full max-w-[480px]">
        <h3 className="m-0 text-[17px] font-semibold leading-6 tracking-[-0.01em]">Condition report for the loan</h3>
        <p className={`m-0 mb-4 text-sm leading-5 ${muted}`}>Storage jar with two bands, fired clay. Leaves on 14 May.</p>
        <FileDrop
          ref={drop}
          label="Photos of every side"
          accept="image/jpeg,image/png"
          maxSize={8_000_000}
          maxFiles={6}
          defaultValue={ATTACHED}
          upload={upload}
        />
        {used ? null : (
          <button
            type="button"
            className={`${plain} mt-3`}
            onClick={async () => {
              setUsed(true);
              const files = await Promise.all([
                sample("Storage jar, left handle side.jpg", JAR("#d8d3c8", "#c98455", "#7d4426", 3)),
                sample("Storage jar, chip on the base.jpg", JAR("#bfc6c9", "#b87245", "#6d3a20", -2)),
              ]);
              drop.current?.addFiles([...files, new File([new Uint8Array(24_000)], "Insurance letter.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })]);
            }}
          >
            Try it with three sample files
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ dock -- */

const compass = (
  <DockTile from="#fbf7ee" to="#ddd2bd">
    <circle cx="32" cy="32" r="24" fill="#a8823c" />
    <circle cx="32" cy="31.4" r="23" fill="#d9b566" />
    <circle cx="32" cy="32" r="20.5" fill="#8a6a2e" />
    <circle cx="32" cy="32.6" r="19.8" fill="#fdfcf8" />
    {Array.from({ length: 24 }, (_, i) => (
      <path key={i} d={i % 6 ? "M32 15.5v2" : "M32 15v4.5"} stroke="#2b2a26" strokeWidth={i % 6 ? 0.8 : 1.6} transform={`rotate(${i * 15} 32 32.6)`} />
    ))}
    <g transform="rotate(28 32 32.6)">
      <path d="M32 18.5 36 32.6h-8z" fill="#b8301f" />
      <path d="M32 18.5v14.1h-4z" fill="#d84a35" />
      <path d="M32 46.7 36 32.6h-8z" fill="#2f3a44" />
      <path d="M32 46.7V32.6h-4z" fill="#53616d" />
    </g>
    <circle cx="32" cy="32.6" r="2.4" fill="#d9b566" stroke="#7a5c25" strokeWidth=".6" />
    <path d="M15.5 25C19 17 26 14 33 14.3c-8 2-13 6-15.5 13z" fill="#fff" opacity=".55" />
  </DockTile>
);

const chart = (
  <DockTile from="#cfe2e6" to="#a9c8d0">
    <path d="M0 0h30c3 8-5 10-4 17 1 6-8 7-9 13-1 7-10 5-17 9z" fill="#eadfbe" stroke="#a8935c" strokeWidth=".8" />
    <path d="M45 64c1-7 6-8 8-13s7-4 11-8v21z" fill="#eadfbe" stroke="#a8935c" strokeWidth=".8" />
    <path d="M35 0c2 9-5 12-4 18 1 7-8 9-9 15-2 8-12 8-22 12M42 0c2 10-5 13-5 20 0 8-9 10-10 16-3 9-14 11-27 15M39 64c1-9 7-10 9-16s8-6 16-11" fill="none" stroke="#6fa0ad" strokeWidth=".8" />
    <path d="M21.3 0v64M42.6 0v64" stroke="#fff" strokeOpacity=".5" strokeWidth=".6" />
    <path d="M21.3 0h10v64h-10z" fill="#000" opacity=".05" />
    <path d="m15 52 12-9 9-1 13-17" fill="none" stroke="#a3261b" strokeWidth="1.8" strokeDasharray="3.2 2.4" strokeLinecap="round" />
    <circle cx="15" cy="52" r="2.3" fill="#fff" stroke="#a3261b" strokeWidth="1.6" />
    <ellipse cx="50.5" cy="26" rx="3.5" ry="1.2" opacity=".25" />
    <path d="M49 25V15" stroke="#6b7278" strokeWidth="1.3" />
    <circle cx="49" cy="13" r="4.2" fill="#c3331f" />
    <circle cx="47.7" cy="11.6" r="1.3" fill="#fff" opacity=".7" />
  </DockTile>
);

const radio = (
  <DockTile from="#565d63" to="#2c3135">
    <rect x="9" y="11" width="46" height="15" rx="3" fill="#15181a" />
    <rect x="10" y="12" width="44" height="13" rx="2.2" fill="#d9a441" />
    <path d="M10 14.2A2.2 2.2 0 0 1 12.2 12h39.6a2.2 2.2 0 0 1 2.2 2.2V16H10z" fill="#000" opacity=".16" />
    <text aria-hidden x="32" y="22" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#2a1d04" letterSpacing=".4">
      Ch 16
    </text>
    <g fill="#121416">
      {[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4, 5].map((c) => <circle key={`${r}${c}`} cx={12 + c * 4} cy={34 + r * 4.6} r="1.35" />))}
    </g>
    <circle cx="46" cy="43.5" r="10" fill="#16191b" />
    <circle cx="46" cy="42.6" r="9" fill="#777f86" />
    <circle cx="46" cy="42.9" r="8" fill="#50575d" />
    <path d="M46 36v5" stroke="#f3f4f5" strokeWidth="1.8" strokeLinecap="round" transform="rotate(38 46 42.9)" />
  </DockTile>
);

const logbook = (
  <DockTile from="#e9e4da" to="#cfc7b8">
    <path d="M16 13h32a3 3 0 0 1 3 3v37H18a4 4 0 0 1-4-4V15z" fill="#000" opacity=".16" transform="translate(1.5 2)" />
    <path d="M17 47h32v6H17a3 3 0 0 1 0-6Z" fill="#fbf9f3" />
    <path d="M17 49h32M17 51h32" stroke="#c9c1b0" strokeWidth=".6" />
    <path d="M17 10h30a3 3 0 0 1 3 3v34H17a3 3 0 0 0-3 3V13a3 3 0 0 1 3-3Z" fill="#1f3d5c" />
    <path d="M14 13a3 3 0 0 1 3-3h3v37h-3a3 3 0 0 0-3 3z" fill="#162d45" />
    <path d="M17 10.5h30a2.5 2.5 0 0 1 2.5 2.5" fill="none" stroke="#fff" strokeOpacity=".3" />
    <rect x="25" y="17" width="20" height="13" rx="1" fill="#f2ead6" />
    <path d="M28 21.5h14M28 25.5h9" stroke="#54606b" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M41 47h4.5v11l-2.25-2.2L41 58z" fill="#b8301f" />
  </DockTile>
);

const barometer = (
  <DockTile from="#7d4b2c" to="#4f2c18">
    <circle cx="32" cy="32" r="25" fill="#3a1f10" />
    <circle cx="32" cy="31.4" r="24" fill="#c9cdd0" />
    <circle cx="32" cy="32" r="21.5" fill="#7c8388" />
    <circle cx="32" cy="32.5" r="20.8" fill="#1b2024" />
    <path d="M17.9 46.6A20 20 0 0 1 22 15.2" fill="none" stroke="#5f8fb4" strokeWidth="3" transform="rotate(0 32 32.5)" />
    <path d="M42 15.2a20 20 0 0 1 4.1 31.4" fill="none" stroke="#e0b04c" strokeWidth="3" />
    {Array.from({ length: 21 }, (_, i) => (
      <path key={i} d={i % 5 ? "M32 16.5v2" : "M32 16.5v4"} stroke="#eef0f1" strokeWidth={i % 5 ? 0.7 : 1.4} transform={`rotate(${-135 + i * 13.5} 32 32.5)`} />
    ))}
    <path d="m32 17.5 1.4 15h-2.8zM31 32h2l.6 7h-3.2z" fill="#f4f5f6" transform="rotate(-38 32 32.5)" />
    <path d="M32 21v11.5" stroke="#e0b04c" strokeWidth="1.3" transform="rotate(12 32 32.5)" />
    <circle cx="32" cy="32.5" r="2.6" fill="#e0b04c" />
    <path d="M13.5 26C17 17.5 24 13 32 13c-7 3-12 8-14 15z" fill="#fff" opacity=".16" />
  </DockTile>
);

const camera = (
  <DockTile from="#3b3f43" to="#17191b">
    <circle cx="32" cy="32" r="25" fill="#0c0d0e" />
    <circle cx="32" cy="31.3" r="24" fill="#4a4f54" />
    <circle cx="32" cy="32" r="22" fill="#1a1c1e" />
    {Array.from({ length: 40 }, (_, i) => (
      <path key={i} d="M32 8.2v2.2" stroke="#0c0d0e" strokeWidth="1.1" transform={`rotate(${i * 9} 32 32)`} />
    ))}
    <circle cx="32" cy="32" r="17" fill="#0a0b0c" stroke="#3d4247" strokeWidth=".8" />
    <circle cx="32" cy="32" r="13" fill="#131f2b" />
    <circle cx="32" cy="32" r="13" fill="none" stroke="#33566f" strokeWidth="1.2" />
    <circle cx="32" cy="32" r="8.5" fill="#0b1118" stroke="#25323d" strokeWidth=".8" />
    <circle cx="32" cy="32" r="4.2" fill="#020304" />
    <path d="M21.5 27.5a11.5 11.5 0 0 1 9-7.2c-1 3.5-4 7-9 7.2Z" fill="#cfe3ee" opacity=".75" />
    <path d="M40.5 39.5a11 11 0 0 1-6 3.5c.5-2.3 2.7-3.9 6-3.5Z" fill="#c78a5a" opacity=".7" />
    <circle cx="53" cy="11" r="2.2" fill="#c3331f" />
  </DockTile>
);

const locker = (
  <DockTile from="#d5dadd" to="#a5adb2">
    <rect x="13" y="7" width="38" height="50" rx="2.5" fill="#5b646a" />
    <rect x="14" y="7.8" width="36" height="48.2" rx="2" fill="#8d979d" />
    <rect x="14" y="7.8" width="36" height="1.2" rx=".6" fill="#fff" opacity=".6" />
    <path d="M22 16h20M22 20h20M22 24h20" stroke="#4a5257" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M22 17h20M22 21h20M22 25h20" stroke="#c5ccd0" strokeWidth=".6" strokeLinecap="round" />
    <rect x="40" y="33" width="5" height="11" rx="1.5" fill="#3c4347" />
    <rect x="40.8" y="33.5" width="3.4" height="9" rx="1.2" fill="#dfe3e5" />
    <rect x="20" y="33" width="14" height="7" rx=".8" fill="#f2ead6" stroke="#6b7378" strokeWidth=".7" />
    <path d="M22.5 36.5h7" stroke="#54606b" strokeWidth="1.2" strokeLinecap="round" />
  </DockTile>
);

const TOOLS = [
  { name: "Logbook", icon: logbook, line: "06:10", text: "Lamp out. Two trawlers heading north, one with no lights." },
  { name: "Sea chart", icon: chart, line: "4.2 miles", text: "From the pier to the bell buoy, passing west of the reef." },
  { name: "Compass", icon: compass, line: "028°", text: "Pointing north by north-east. Checked against the church tower in April." },
  { name: "Barometer", icon: barometer, line: "1009 hPa", text: "Down three since midnight. Rain is likely before supper." },
  { name: "Radio", icon: radio, line: "Channel 16", text: "Quiet since 05:40, when the ferry asked about the swell." },
  { name: "Camera", icon: camera, line: "12 pictures", text: "Mostly the same seal. It has found the slipway again." },
  { name: "Locker", icon: locker, line: "3 things", text: "A torch, a coil of rope, and somebody else's left glove." },
];

function DockDemo() {
  const [open, setOpen] = useState<string[]>(["Barometer"]);
  const top = TOOLS.find((t) => t.name === open[open.length - 1]);
  const bring = (n: string) => setOpen((o) => [...o.filter((x) => x !== n), n]);
  return (
    <div className={`${page} flex flex-col justify-end gap-9 px-3 pb-6 pt-5 sm:gap-16 sm:pb-10`}>
      <div className="flex min-h-0 flex-1 items-end justify-center">
        {top ? (
          <section aria-label={top.name} className="w-full max-w-[330px] rounded-[var(--ro-radius,10px)] bg-[var(--ro-surface,#ffffff)] shadow-[0_0_0_1px_var(--ro-line,#d9dcdf),0_1px_2px_rgba(12,14,16,0.06),0_14px_30px_-14px_rgba(12,14,16,0.28)]">
            <header className="flex items-center justify-between border-b border-[color:var(--ro-line,#d9dcdf)] pl-4 pr-1">
              <h3 className="m-0 text-sm font-medium">{top.name}</h3>
              <button type="button" aria-label={`Close ${top.name}`} className={`grid h-10 w-10 place-items-center rounded-lg ${muted} hover:text-[color:var(--ro-fg,#16181a)] ${ring}`} onClick={() => setOpen((o) => o.slice(0, -1))}>
                <svg aria-hidden width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <path d="m3 3 8 8M11 3l-8 8" />
                </svg>
              </button>
            </header>
            <div className="px-4 pb-4 pt-3">
              <p className="m-0 text-[28px] font-semibold leading-9 tracking-[-0.02em] tabular-nums">{top.line}</p>
              <p className={`m-0 mt-1 min-h-10 text-sm leading-5 ${muted}`}>{top.text}</p>
            </div>
          </section>
        ) : (
          <p className={`text-sm ${muted}`}>Nothing open. Pick something from the shelf.</p>
        )}
      </div>
      <Dock size={52} magnify={84} label="Lighthouse desk" className="gap-1.5 sm:gap-2.5">
        {TOOLS.slice(0, 6).map((t) => (
          <DockItem key={t.name} label={t.name} icon={t.icon} running={open.includes(t.name)} onClick={() => bring(t.name)} />
        ))}
        <DockSeparator />
        <DockItem label="Locker" icon={locker} running={open.includes("Locker")} onClick={() => bring("Locker")} />
      </Dock>
    </div>
  );
}

/* --------------------------------------------------------- image-compare -- */

function Boat({ x, y, tilt, hull, trim, s = 1 }: { x: number; y: number; tilt: number; hull: string; trim: string; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${s})`}>
      {/* keel and the part normally under water */}
      <path d="M-62-14C-52 12-34 20-6 21h40c18-1 26-14 30-33z" fill="#6e2a20" />
      <path d="M-62-14C-52 12-34 20-6 21h40c6 0 11-2 15-5-40 3-80-2-104-30z" fill="#541f18" />
      <path d="M-72-30C-66-14-60-6-52 1h108c5-8 9-18 11-31-46 9-96 9-139 0Z" fill={hull} />
      <path d="M-72-30C-66-14-60-6-52 1h16c-14-8-22-17-26-29z" fill="#fff" opacity=".14" />
      <path d="M-73-32c46 9 96 9 141 0l-1 5c-45 8-94 8-138 0z" fill={trim} />
      <path d="M-18-28v-24h34l6 25z" fill="#f1ede3" />
      <path d="M16-52l6 25h-9l-4-25z" fill="#cfc8b8" />
      <path d="M-22-55h41v4h-41z" fill={trim} />
      <path d="M-13-47h9v11h-9zM1-47h9l2 11H1z" fill="#3d4e58" />
      <path d="M-34-27v-62M-34-86 30-54M-34-80-70-32" stroke="#4d3a28" strokeWidth="2" fill="none" />
      <path d="M-34-89v8l14-4z" fill="#b8301f" />
      <circle cx="-44" cy="-20" r="4.5" fill="none" stroke="#e9e4d8" strokeWidth="2.2" />
    </g>
  );
}

function Harbour({ tide }: { tide: "low" | "high" }) {
  const id = useId().replace(/:/g, "");
  const high = tide === "high";
  const sea = 262;
  const u = (n: string) => `url(#${id}${n})`;
  // Deterministic scatter, the same on the server and in the browser.
  const r = (i: number, k: number) => {
    const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  return (
    <svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" role="img" aria-label={high ? "The harbour at high tide, boats floating near the top of the quay" : "The same harbour at low tide, boats resting on the mud"} className="block h-full w-full">
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={high ? "#8fb2c4" : "#b9c3c6"} />
          <stop offset="1" stopColor={high ? "#e3e6dc" : "#efe3cc"} />
        </linearGradient>
        <linearGradient id={`${id}sea`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={high ? "#7fa3aa" : "#a9b3ab"} />
          <stop offset=".35" stopColor={high ? "#4d7a85" : "#8b9992"} />
          <stop offset="1" stopColor={high ? "#24505c" : "#6d7c77"} />
        </linearGradient>
        <linearGradient id={`${id}mud`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#a39479" />
          <stop offset="1" stopColor="#6d5f49" />
        </linearGradient>
        <linearGradient id={`${id}wall`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#b5aea0" />
          <stop offset=".42" stopColor="#948d7f" />
          <stop offset=".52" stopColor="#5c6148" />
          <stop offset="1" stopColor="#3f4433" />
        </linearGradient>
        {[292, 330, 349].map((y) => (
          <clipPath key={y} id={`${id}w${y}`}>
            <rect width="800" height={y} />
          </clipPath>
        ))}
        <clipPath id={`${id}dry`}>
          <rect width="800" height={high ? sea : 500} />
        </clipPath>
      </defs>
      <rect width="800" height="300" fill={u("sky")} />
      <path d="M60 62c40-14 90-10 130 0s90 8 120-4c-20 20-60 26-110 24S90 76 60 62Zm380 40c50-10 100-8 150 2-40 14-110 14-150-2Z" fill="#fff" opacity=".26" />
      {/* far shore */}
      <path d="M0 214c60-26 110-30 170-18 50 10 90-14 150-10s90 26 150 24 110-10 180-4v46H0z" fill="#8c9c98" />
      <path d="M0 232c80-14 160-6 240-8s150-10 230 0 120 4 180 0v36H0z" fill="#73867d" />
      {/* village */}
      {Array.from({ length: 13 }, (_, i) => {
        const x = 96 + i * 27 + r(i, 1) * 8;
        const w = 19 + r(i, 2) * 8;
        const h = 14 + r(i, 3) * 12;
        const y = 238 - r(i, 4) * 6;
        return (
          <g key={i}>
            <path d={`M${x} ${y}v${-h}h${w}v${h}z`} fill={["#ece5d6", "#d9c7ab", "#e6dccb", "#c9b7a4", "#dfe0da"][i % 5]} />
            <path d={`M${x - 2} ${y - h}l${w / 2 + 2} -8 ${w / 2 + 2} 8z`} fill={["#7d4f41", "#59636a", "#8a5a48"][i % 3]} />
            <path d={`M${x + 4} ${y - h + 5}h3v4h-3zM${x + w - 8} ${y - h + 5}h3v4h-3z`} fill="#51606a" />
          </g>
        );
      })}
      <path d="M430 240v-34l5-9 5 9v34z" fill="#e6dccb" />
      <path d="M429 207l6-20 6 20z" fill="#59636a" />
      <rect y="238" width="800" height="262" fill={high ? u("sea") : "#8f9c94"} />
      {/* harbour floor */}
      {high ? null : (
        <>
          <rect y="238" width="800" height="26" fill="#93a09a" />
          <path d="M0 262c120-10 250 4 380-2s280-4 420 2v240H0z" fill={u("mud")} />
          {Array.from({ length: 34 }, (_, i) => {
            const y = 276 + Math.pow(i / 34, 1.5) * 220;
            const x = r(i, 5) * 640 - 40;
            const w = 60 + r(i, 6) * 150;
            return <path key={i} d={`M${x.toFixed(0)} ${y.toFixed(0)}q${(w / 4).toFixed(0)} -5 ${(w / 2).toFixed(0)} 0t${(w / 2).toFixed(0)} 0`} stroke={i % 2 ? "#5d503c" : "#c4b698"} strokeOpacity=".42" strokeWidth={(1 + i / 18).toFixed(1)} fill="none" />;
          })}
          {/* what is left of the channel */}
          <path d="M250 262c40 16-60 34-20 58s180 30 130 68-200 40-230 112h420c-20-50 70-80 60-124s-160-40-190-66 10-40-30-49z" fill={u("sea")} />
          <path d="M250 262c40 16-60 34-20 58s180 30 130 68-200 40-230 112" stroke="#d8cbb0" strokeOpacity=".6" strokeWidth="3" fill="none" />
          {Array.from({ length: 26 }, (_, i) => (
            <ellipse key={i} cx={(r(i, 7) * 780).toFixed(0)} cy={(400 + r(i, 8) * 92).toFixed(0)} rx={(4 + r(i, 9) * 9).toFixed(1)} ry={(2.5 + r(i, 9) * 4).toFixed(1)} fill={i % 3 ? "#4e4636" : "#59623f"} />
          ))}
        </>
      )}
      {/* light on the water */}
      {Array.from({ length: high ? 60 : 16 }, (_, i) => {
        const d = Math.pow(r(i, 10), 1.6);
        const y = high ? 252 + d * 240 : 392 + d * 100;
        const w = 12 + d * 70;
        const x = high ? r(i, 11) * 800 : 210 + r(i, 11) * 260;
        return <path key={i} d={`M${x.toFixed(0)} ${y.toFixed(0)}q${(w / 4).toFixed(0)} ${(-1.5 - d * 3).toFixed(1)} ${(w / 2).toFixed(0)} 0t${(w / 2).toFixed(0)} 0`} stroke={i % 3 ? "#e8f0ee" : "#173d48"} strokeOpacity={i % 3 ? 0.38 : 0.3} strokeWidth={(0.8 + d * 1.8).toFixed(1)} fill="none" strokeLinecap="round" />;
      })}
      {/* quay wall, wet below the high water mark */}
      {high ? <path d="M575 262h225v70c-60 12-130-6-196 8z" fill="#2c3d36" opacity=".34" /> : null}
      <g clipPath={u("dry")}>
      <path d="M560 206h240v294H640z" fill={u("wall")} />
      <g stroke="#2c2f26" strokeOpacity=".32" strokeWidth="1.5" fill="none">
        {[232, 258, 284, 310, 336, 362, 388, 414, 440, 466].map((y, i) => (
          <g key={y}>
            <path d={`M${(560 + ((y - 206) / 294) * 80).toFixed(0)} ${y}H800`} />
            {[0, 1, 2, 3, 4].map((k) => {
              const x = 600 + k * 48 + (i % 2) * 24;
              return x > 570 + ((y - 206) / 294) * 80 ? <path key={k} d={`M${x} ${y}v-26`} /> : null;
            })}
          </g>
        ))}
      </g>
      {Array.from({ length: 22 }, (_, i) => (
        <path key={i} d={`M${(612 + r(i, 12) * 186).toFixed(0)} ${(330 + r(i, 13) * 20).toFixed(0)}q3 ${(10 + r(i, 14) * 18).toFixed(0)} -2 ${(16 + r(i, 14) * 24).toFixed(0)}`} stroke="#6f7a3c" strokeOpacity=".7" strokeWidth="3" fill="none" strokeLinecap="round" />
      ))}
      <path d="M548 192h252v18H552z" fill="#cfc8b8" />
      <path d="M552 206h248v5H554z" fill="#7d7668" />
      {/* ladder */}
      <g stroke="#8b2f22" strokeWidth="4" fill="none" strokeLinecap="round">
        <path d="M700 184v268M724 184v268" />
        <path d="M700 214h24M700 236h24M700 258h24M700 280h24M700 302h24M700 324h24M700 346h24M700 368h24M700 390h24M700 412h24M700 434h24" strokeWidth="3" />
      </g>
      </g>
      {/* on the quay */}
      <path d="M598 194v-16c0-8 14-8 14 0v16z" fill="#2f3437" />
      <path d="M594 178h22v5h-22z" fill="#454c50" />
      <g>
        <path d="M756 192V96" stroke="#3a4044" strokeWidth="5" />
        <path d="M756 100c0-12-20-12-20 0" stroke="#3a4044" strokeWidth="4" fill="none" />
        <path d="M728 100h16l-3 10h-10z" fill="#e6c66a" />
      </g>
      <path d="M640 192v-20h34v20zM646 172v-14h24v14z" fill="#a9743f" />
      <path d="M640 182h34M646 165h24" stroke="#6d4724" strokeWidth="1.5" />
      {high ? <path d="M575 262h225" stroke="#e8f0ee" strokeOpacity=".6" strokeWidth="2" /> : null}
      {/* post with a tide mark */}
      <g clipPath={high ? u("w330") : undefined}>
      <path d="M84 470V206h14v264z" fill="#5b4a36" />
      <path d="M84 206h14v66H84z" fill="#8f7655" />
      <path d="M84 272h14v66H84z" fill="#58603a" />
      </g>
      {high ? <path d="M85 332c3 20-2 44 1 66 3 10 8 8 10 0 3-20-1-46 2-66z" fill="#173d48" opacity=".3" /> : <ellipse cx="91" cy="470" rx="20" ry="4" fill="#3f3728" opacity=".5" />}
      {high ? <ellipse cx="91" cy="330" rx="20" ry="2.5" fill="#e8f0ee" opacity=".45" /> : null}
      {/* mooring lines and boats */}
      {high ? (
        <>
          <ellipse cx="250" cy="296" rx="62" ry="6" fill="#143640" opacity=".35" />
          <g clipPath={u("w292")}>
            <Boat x={250} y={292} tilt={-1} hull="#e9e2d2" trim="#2f6b57" s={0.72} />
          </g>
          <path d="M206 304q14-3 28 0t28 0 28 0" stroke="#dfe4da" strokeOpacity=".45" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M194 292h112" stroke="#e8f0ee" strokeOpacity=".6" strokeWidth="2" />
          <path d="M604 186C560 240 520 268 494 300" stroke="#e9dfc8" strokeWidth="2.2" fill="none" />
          <path d="M346 348h152c2 12-14 22-30 24h-92c-18-4-28-13-30-24z" fill="#143640" opacity=".38" />
          <g clipPath={u("w349")}>
            <Boat x={424} y={346} tilt={1} hull="#28536b" trim="#e9e2d2" s={1.12} />
          </g>
          <path d="M352 350c30-4 60 2 84-1s50 2 64-1" stroke="#e8f0ee" strokeOpacity=".7" strokeWidth="2.5" fill="none" />
          <path d="M372 372q20-4 40 0t40 0 40 0M390 392q16-3 32 0t32 0" stroke="#28536b" strokeOpacity=".8" strokeWidth="4" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <ellipse cx="204" cy="346" rx="66" ry="6" fill="#3a3123" opacity=".5" />
          <Boat x={206} y={334} tilt={-11} hull="#e9e2d2" trim="#2f6b57" s={0.72} />
          <path d="M604 186C590 280 560 330 506 384" stroke="#e9dfc8" strokeWidth="2.2" fill="none" />
          <ellipse cx="486" cy="464" rx="92" ry="9" fill="#3a3123" opacity=".55" />
          <Boat x={474} y={438} tilt={9} hull="#28536b" trim="#e9e2d2" s={1.12} />
          <path d="M20 404c30-6 40 4 60 8" stroke="#5b4a36" strokeWidth="3" fill="none" />
          <path d="M112 432l18-14m-18 0 18 14m-9-18v22m-10-4c4 8 16 8 20 0" stroke="#3b3f41" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        </>
      )}
      {/* gulls */}
      <path d="M150 120q8-9 14 0 7-9 15 0M340 84q6-7 11 0 5-7 12 0M205 148q5-6 9 0 5-6 10 0" stroke="#3c4a50" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

function CompareDemo() {
  return (
    <div className={`${page} flex flex-col p-4 sm:p-6`}>
      <ImageCompare
        className="min-h-0 flex-1"
        before={<Harbour tide="low" />}
        after={<Harbour tide="high" />}
        beforeLabel="Low water, 05:48"
        afterLabel="High water, 12:03"
        label="Tide in the harbour"
        defaultValue={46}
      />
      <p className="m-0 mt-3 text-sm leading-5">
        The old harbour on 9 May. <span className={muted}>The water rises 4.6 metres in a little over six hours.</span>
      </p>
    </div>
  );
}

export const demos: Record<string, () => JSX.Element> = {
  toast: ToastDemo,
  sheet: SheetDemo,
  "hold-button": HoldDemo,
  "file-drop": FileDemo,
  dock: DockDemo,
  "image-compare": CompareDemo,
};

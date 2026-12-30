"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Combobox, type ComboboxOption } from "@/components/reactomega/combobox";
import { CommandKeys, CommandMenu, type CommandGroup, type CommandItem } from "@/components/reactomega/command-menu";
import { DateRange, type DateRangeValue } from "@/components/reactomega/date-range";
import { OtpInput, type OtpStatus } from "@/components/reactomega/otp-input";
import { Segmented } from "@/components/reactomega/segmented";

const page = "h-full w-full overflow-hidden bg-[var(--ro-bg,#ffffff)] text-[var(--ro-fg,#16181a)]";
const muted = "text-[var(--ro-muted,#62676d)]";
const button =
  "h-10 cursor-pointer rounded-[var(--ro-radius,10px)] bg-[var(--ro-accent,#16181a)] px-4 text-[14.5px] font-medium text-[var(--ro-accent-fg,#ffffff)] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_1px_2px_rgba(0,0,0,0.2)] active:translate-y-px active:shadow-none focus-visible:[outline:2px_solid_var(--ro-fg,#16181a)] focus-visible:[outline-offset:2px] disabled:cursor-not-allowed disabled:opacity-45";

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

/* ----------------------------------------------------------- a repair shop */

type Stage = "waiting" | "stand" | "parts" | "ready";
const JOBS: { bike: string; job: string; who: string; due: string; stage: Stage }[] = [
  { bike: "Green touring bike", job: "New bottom bracket, true the rear wheel", who: "Imke", due: "Today, 4 pm", stage: "stand" },
  { bike: "Child's 20 inch", job: "Brake cables and a puncture", who: "Tomas", due: "Today, 5.30 pm", stage: "stand" },
  { bike: "Dutch bike, black", job: "Coaster brake bites too early", who: "Imke", due: "Tomorrow, noon", stage: "stand" },
  { bike: "Folding bike, red", job: "Hinge clamp slips when ridden", who: "Imke", due: "Tomorrow", stage: "waiting" },
  { bike: "Steel road bike", job: "Full service before a long ride", who: "Nobody yet", due: "Friday", stage: "waiting" },
  { bike: "Cargo trike", job: "Creaks under load, front left", who: "Nobody yet", due: "Friday", stage: "waiting" },
  { bike: "Black city bike", job: "Hub gear shifter, second try", who: "Tomas", due: "Part lands Thursday", stage: "parts" },
  { bike: "Tandem", job: "Long rear cable", who: "Imke", due: "Part lands Monday", stage: "parts" },
  { bike: "Blue mountain bike", job: "Fork seals replaced", who: "Tomas", due: "Since yesterday", stage: "ready" },
  { bike: "Mixte, cream", job: "New saddle, chain and cassette", who: "Imke", due: "Since this morning", stage: "ready" },
  { bike: "Gravel bike", job: "Tubeless tyres fitted", who: "Tomas", due: "Since 11 am", stage: "ready" },
];

function SegmentedDemo() {
  const [stage, setStage] = useState<Stage>("stand");
  const [sort, setSort] = useState<"due" | "bike">("due");
  const jobs = useMemo(() => {
    const l = JOBS.filter((j) => j.stage === stage);
    return sort === "bike" ? [...l].sort((a, b) => a.bike.localeCompare(b.bike)) : l;
  }, [stage, sort]);
  const count = (s: Stage) => JOBS.filter((j) => j.stage === s).length;
  return (
    <div className={`${page} flex flex-col p-5 sm:p-7`}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h3 className="text-[19px] font-semibold tracking-[-0.01em]">Workshop</h3>
        <Segmented
          aria-label="Sort by"
          value={sort}
          onValueChange={setSort}
          options={[
            { value: "due", label: "Sort by day due", hideLabel: true, icon: <Icon d="M9 4.5V9l3 2M9 2.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13z" /> },
            { value: "bike", label: "Sort by name", hideLabel: true, icon: <Icon d="M2.5 13L5.5 5l3 8M3.6 10.2h3.8M11 5h4.5L11 13h4.5" /> },
          ]}
        />
      </div>
      <Segmented
        aria-label="Stage of the repair"
        stretch
        value={stage}
        onValueChange={setStage}
        options={[
          { value: "waiting", label: "Waiting", count: count("waiting") },
          { value: "stand", label: "On the stand", count: count("stand") },
          { value: "parts", label: "Parts on order", count: count("parts") },
          { value: "ready", label: "Ready to collect", count: count("ready") },
        ]}
      />
      <ul className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {jobs.map((j) => (
          <li key={j.bike} className="flex items-start justify-between gap-5 border-b border-[var(--ro-line,#d9dcdf)] py-3.5 last:border-b-0">
            <div className="min-w-0">
              <p className="truncate text-[15px] font-medium">{j.bike}</p>
              <p className={`truncate text-[14px] ${muted}`}>{j.job}</p>
            </div>
            <div className="shrink-0 text-end text-[14px]">
              <p>{j.due}</p>
              <p className={muted}>{j.who}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ----------------------------------------------------------- a seed library */

const SEEDS = [
  "Black Krim tomato", "Costoluto Fiorentino tomato", "Sungold tomato", "Tigerella tomato", "Moneymaker tomato",
  "Lazy Housewife bean", "Blauhilde bean", "Cherokee Trail of Tears bean", "Crimson-flowered broad bean",
  "Red Russian kale", "Cavolo nero", "Pentland Brig kale", "Painted Mountain maize", "Musquée de Provence squash",
  "Uchiki Kuri squash", "Crown Prince squash", "Bull's Blood beetroot", "Chioggia beetroot", "Rouge d'Hiver lettuce",
  "Winter Density lettuce", "Merveille de Quatre Saisons lettuce", "Telegraph Improved cucumber", "Crystal Lemon cucumber",
];
const leaf = <Icon d="M4 14c0-7 4-10.5 10.5-10.5C14.5 10 11 14 6 14M3 15.5C5 12 7.500 9.500 10.500 7.500" />;

function CommandDemo() {
  const [note, setNote] = useState("");
  const done = (s: string) => () => setNote(s);
  const groups: CommandGroup[] = [
    {
      heading: "At the desk",
      items: [
        {
          id: "lend",
          label: "Lend out seeds",
          description: "to a member",
          keywords: ["borrow", "give"],
          icon: <Icon d="M3 5.500h12v9H3zM3 5.500l2-2.500h8l2 2.500M9 8v4M7 10l2 2 2-2" />,
          shortcut: ["mod", "L"],
          page: {
            title: "Lend out seeds",
            placeholder: "Which variety?",
            groups: [
              {
                heading: "Asked for most this week",
                items: SEEDS.slice(0, 6).map((s) => ({ id: s, label: s, icon: leaf, verb: "Lend", onSelect: done(`${s} lent out`) })),
              },
            ],
          },
        },
        { id: "return", label: "Record a return", icon: <Icon d="M6 4L3 7l3 3M3.500 7H11a4 4 0 010 8H7" />, shortcut: ["mod", "R"], onSelect: done("Ready to record a return") },
        { id: "member", label: "Add a member", icon: <Icon d="M7.500 9a3 3 0 100-6 3 3 0 000 6zM2.500 15.500c.4-3 2.300-4.500 5-4.500 1 0 1.900.2 2.600.6M13.500 11v5M11 13.500h5" />, onSelect: done("New member form opened") },
      ],
    },
    {
      heading: "Collection",
      items: [
        { id: "labels", label: "Print packet labels", icon: <Icon d="M5 6.500V2.500h8v4M5 13H3V6.500h12V13h-2M5 10.500h8v5H5z" />, shortcut: ["mod", "P"], onSelect: done("Labels sent to the printer") },
        { id: "test", label: "Log a germination test", keywords: ["sprout"], icon: <Icon d="M9 15.500V8M9 9.500C9 6.500 7 5 3.500 5 3.500 8 5.500 9.500 9 9.500zM9 8c0-3 2-4.500 5.500-4.500C14.500 6.500 12.500 8 9 8z" />, onSelect: done("New germination test") },
        { id: "stock", label: "Varieties running low", icon: <Icon d="M4 3h10M4 15h10M5 3c0 3 2 4.500 4 6-2 1.500-4 3-4 6M13 3c0 3-2 4.500-4 6 2 1.500 4 3 4 6" />, onSelect: done("Four varieties are running low") },
      ],
    },
  ];
  const search = {
    heading: "Varieties",
    loadingText: "Looking through the seed register",
    run: (q: string, signal: AbortSignal) =>
      new Promise<CommandItem[]>((resolve, reject) => {
        const t = setTimeout(() => {
          const k = q.toLowerCase();
          resolve(
            SEEDS.filter((s) => s.toLowerCase().includes(k))
              .slice(0, 8)
              .map((s, i) => ({ id: s, label: s, description: `Drawer ${14 + ((i * 7) % 23)}`, icon: leaf, verb: "Open", onSelect: done(`${s} opened`) })),
          );
        }, 700);
        signal.addEventListener("abort", () => {
          clearTimeout(t);
          reject(new Error("stopped"));
        });
      }),
  };
  const shared = {
    groups,
    search,
    placeholder: "Search seeds, members and jobs",
    defaultRecent: ["test"],
    emptyActions: (q: string): CommandItem[] => [
      { id: "new", label: `Add “${q}” as a new variety`, icon: <Icon d="M9 4v10M4 9h10" />, verb: "Add", onSelect: done(`${q} added to the register`) },
      { id: "ask", label: "Ask the other seed libraries", icon: <Icon d="M3 4h12v8H8l-3.500 3V12H3z" />, verb: "Ask", onSelect: done("Question sent") },
    ],
  };
  return (
    <div className={`${page} flex flex-col p-3 sm:p-5`}>
      <CommandMenu inline {...shared} aria-label="Seed library" className="h-auto min-h-0 flex-1" />
      <CommandMenu {...shared} aria-label="Seed library" />
      <div className={`flex h-9 shrink-0 items-end justify-between gap-4 px-1 text-[13.5px] ${muted}`}>
        <span role="status" className="truncate">{note || "Try kale, lend or prl"}</span>
        <span className="hidden shrink-0 items-center gap-2 sm:flex">
          Open over the page <CommandKeys keys={["mod", "K"]} />
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ a museum loan */

const KINDS: [string, string][] = [
  ["Ship model", "Maritime room"], ["Pocket globe", "Map store"], ["Herring barrel stamp", "Trades store"], ["Tide clock", "Maritime room"],
  ["Lighthouse lens", "North hall"], ["Sail maker's palm", "Trades store"], ["Whalebone comb", "Cabinet 9"], ["Harbour ledger", "Paper archive"],
];
const TOWNS = ["Aldmouth", "Brackness", "Corrie", "Dunwick", "Eelholm", "Farrowby", "Garth", "Hythe End"];
const OBJECTS: ComboboxOption[] = KINDS.flatMap(([k, room]) =>
  Array.from({ length: 125 }, (_, i) => ({
    value: `${k}-${i}`,
    label: `${k}, ${TOWNS[i % 8]} ${1702 + i * 2}`,
    description: `No. ${1000 + KINDS.findIndex((x) => x[0] === k) * 125 + i}, ${room}`,
    group: k,
    disabled: i % 41 === 40,
  })),
);
const NEEDS: ComboboxOption[] = [
  "Two people to lift", "Keep upright", "Gloves", "Low light, 50 lux", "Humidity 45 to 55%", "Glazed case", "No flash photography",
  "Courier travels with it", "Condition report on arrival", "Alarmed plinth",
].map((l) => ({ value: l, label: l }));

function ComboboxDemo() {
  const [object, setObject] = useState<string | null>("Tide clock-31");
  const [needs, setNeeds] = useState<string[]>(["Gloves", "Two people to lift", "Keep upright", "Glazed case", "Low light, 50 lux", "Humidity 45 to 55%"]);
  const [sent, setSent] = useState(false);
  return (
    <div className={`${page} flex flex-col justify-center p-6 sm:px-16`}>
      <h3 className="text-[19px] font-semibold tracking-[-0.01em]">Ask for a loan</h3>
      <p className={`mt-1 text-[14.5px] leading-[21px] ${muted}`}>For “Salt and Rope”, open from May to September. The registrar replies within a week.</p>
      <label htmlFor="loan-object" className="mb-1.5 mt-5 text-[14px] font-medium">
        Object
      </label>
      <Combobox id="loan-object" options={OBJECTS} value={object} onValueChange={(v) => { setObject(v); setSent(false); }} placeholder="Search 1,000 objects" />
      <label htmlFor="loan-needs" className="mb-1.5 mt-4 text-[14px] font-medium">
        Handling needs
      </label>
      <Combobox
        id="loan-needs"
        multiple
        options={NEEDS}
        value={needs}
        onValueChange={(v) => { setNeeds(v); setSent(false); }}
        onCreate={(label) => ({ value: label, label })}
        placeholder="Add what it needs"
      />
      <div className="mt-6 flex items-center gap-4">
        <button type="button" className={button} disabled={!object} onClick={() => setSent(true)}>
          Send request
        </button>
        <span role="status" className={`text-[14px] ${muted}`}>
          {sent ? "Sent to the registrar." : ""}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- a small hut */

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return iso(new Date(y, m - 1, d + n));
};
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

function DateDemo() {
  const [today, setToday] = useState<string | null>(null);
  const [stay, setStay] = useState<DateRangeValue>({ start: null, end: null });
  useEffect(() => {
    const t = iso(new Date());
    setToday(t);
    setStay({ start: plus(t, 5), end: plus(t, 10) });
  }, []);
  const shared = {
    value: stay,
    onValueChange: setStay,
    min: 2,
    max: 14,
    minDate: today ?? undefined,
    maxDate: today ? plus(today, 300) : undefined,
    unavailable: (d: string) => {
      if (!today) return null;
      const n = gap(today, d);
      if (n >= 14 && n <= 16) return "Already booked";
      if (n === 23 || n === 24) return "The chimney is being swept";
      if (n >= 31 && n <= 36) return "Already booked";
      return null;
    },
    presets: [
      {
        label: "Next weekend",
        range: (t: string) => {
          const [y, m, d] = t.split("-").map(Number);
          const to = ((5 - new Date(y, m - 1, d).getDay() + 7) % 7) + 7;
          return { start: plus(t, to), end: plus(t, to + 2) };
        },
      },
      { label: "A week", range: (t: string) => ({ start: plus(t, 17), end: plus(t, 24) }) },
    ],
  };
  const nights = stay.start && stay.end ? gap(stay.start, stay.end) : 0;
  return (
    <div className={page}>
      <div className="hidden h-full items-center px-7 sm:flex">
        <DateRange inline {...shared} />
      </div>
      <div className="flex h-full flex-col justify-center px-6 sm:hidden">
        <h3 className="text-[19px] font-semibold tracking-[-0.01em]">Skerry Hut</h3>
        <p className={`mt-1 text-[14.5px] leading-[21px] ${muted}`}>One room, four bunks, a stove and a well. The boat goes over at ten.</p>
        <DateRange {...shared} className="mt-5" />
        <div className="mt-5 flex items-center justify-between">
          <p className="text-[15px] tabular-nums">
            {nights ? (
              <>
                £{nights * 38} <span className={muted}>for {nights} nights</span>
              </>
            ) : (
              <span className={muted}>£38 a night</span>
            )}
          </p>
          <button type="button" className={button} disabled={!nights}>
            Book
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- a bakery's account */

function OtpDemo() {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<OtpStatus>("idle");
  const [note, setNote] = useState<ReactNode>("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const check = (v: string) => {
    setStatus("checking");
    setNote("Checking the code");
    timer.current = setTimeout(() => {
      const ok = v === "240618";
      setStatus(ok ? "success" : "error");
      setNote(ok ? "That's right. Opening tomorrow's orders." : "That code does not match. Try again.");
    }, 800);
  };
  return (
    <div className={`${page} flex flex-col items-center justify-center px-5`}>
      <div className="w-full max-w-[330px]">
        <h3 className="text-[21px] font-semibold tracking-[-0.015em]">Check your phone</h3>
        <p className={`mb-5 mt-1.5 max-w-[330px] text-[15px] leading-[22px] ${muted}`}>
          We sent six digits to the number ending in 42, so only you can change the bakery&apos;s orders.
        </p>
        <OtpInput
          name="code"
          value={code}
          status={status}
          message={note}
          onValueChange={(v) => {
            setCode(v);
            setStatus("idle");
            setNote("");
          }}
          onComplete={check}
          resend={{ after: 30, onResend: () => setNote("A new code is on its way") }}
        />
        <p className={`mt-3 border-t border-[var(--ro-line,#d9dcdf)] pt-3 text-[13.5px] ${muted}`}>
          Trying this out? The code is <span className="select-all tabular-nums text-[var(--ro-fg,#16181a)]">240 618</span>
          {status === "success" ? (
            <button
              type="button"
              className="ms-3 cursor-pointer font-medium text-[var(--ro-fg,#16181a)] underline underline-offset-4"
              onClick={() => {
                setCode("");
                setStatus("idle");
                setNote("");
              }}
            >
              Start again
            </button>
          ) : null}
        </p>
      </div>
    </div>
  );
}

export const demos: Record<string, () => JSX.Element> = {
  segmented: SegmentedDemo,
  "command-menu": CommandDemo,
  combobox: ComboboxDemo,
  "date-range": DateDemo,
  "otp-input": OtpDemo,
};

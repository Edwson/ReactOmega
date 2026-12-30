"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CircularGallery } from "@/components/reactomega/circular-gallery";
import { Cloth } from "@/components/reactomega/cloth";
import { Dial } from "@/components/reactomega/dial";
import { NewtonsCradle, type NewtonsCradleHandle } from "@/components/reactomega/newtons-cradle";
import { TiltCard } from "@/components/reactomega/tilt-card";
import { WaterRipple } from "@/components/reactomega/water-ripple";

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';

/** True when the demo has less than 480px to itself. */
function useNarrow() {
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 480));
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, narrow] as const;
}

/* ------------------------------------------------------------------- cloth */

/** Artwork for the tea towel: one week of tides, set like the harbour board. */
function towelArt(ink: string) {
  const c = document.createElement("canvas");
  c.width = 1200;
  c.height = 1500;
  const x = c.getContext("2d")!;
  x.fillStyle = x.strokeStyle = ink;
  x.textAlign = "center";
  x.font = `600 104px ${SERIF}`;
  x.fillText("Penrow Harbour", 600, 235);
  x.font = `italic 50px ${SERIF}`;
  x.fillText("High water, first week of June", 600, 312);
  // The week's tide as one drawn curve, hatched below like an engraving.
  const base = 560;
  const y = (t: number) => base - 70 * Math.cos(t * Math.PI * 2 * 7) * (0.62 + 0.38 * Math.cos((t - 0.35) * Math.PI * 2));
  x.lineWidth = 7;
  x.beginPath();
  for (let i = 0; i <= 400; i++) x.lineTo(150 + (i / 400) * 900, y(i / 400));
  x.stroke();
  x.lineWidth = 3;
  for (let k = 1; k < 8; k++) {
    x.globalAlpha = 1 - k * 0.09;
    x.beginPath();
    for (let i = 0; i <= 400; i++) x.lineTo(150 + (i / 400) * 900, y(i / 400) + (650 - y(i / 400)) * (k / 8));
    x.stroke();
  }
  x.globalAlpha = 1;
  const rows = [
    ["Monday", "4.52", "17.18", "5.1"],
    ["Tuesday", "5.41", "18.04", "5.4"],
    ["Wednesday", "6.27", "18.49", "5.6"],
    ["Thursday", "7.12", "19.33", "5.6"],
    ["Friday", "7.57", "20.17", "5.4"],
    ["Saturday", "8.42", "21.03", "5.0"],
    ["Sunday", "9.31", "21.54", "4.6"],
  ];
  x.font = `italic 42px ${SERIF}`;
  x.textAlign = "right";
  x.fillText("morning", 660, 760);
  x.fillText("evening", 880, 760);
  x.fillText("metres", 1050, 760);
  x.lineWidth = 4;
  x.strokeRect(150, 785, 900, 0.1);
  rows.forEach((r, i) => {
    const yy = 860 + i * 78;
    x.font = `54px ${SERIF}`;
    x.textAlign = "left";
    x.fillText(r[0], 150, yy);
    x.textAlign = "right";
    x.fillText(r[1], 660, yy);
    x.fillText(r[2], 880, yy);
    x.fillText(r[3], 1050, yy);
  });
  return c;
}

const TOWELS = [
  { name: "Natural", yarn: "#e2d8c6", ink: "#27496b" },
  { name: "Chalk", yarn: "#f3f1ec", ink: "#a33c2a" },
  { name: "Sea grey", yarn: "#aebcbd", ink: "#1f3338" },
];

function ClothDemo() {
  const [pick, setPick] = useState(0);
  const [art, setArt] = useState<HTMLCanvasElement[]>();
  useEffect(() => setArt(TOWELS.map((t) => towelArt(t.ink))), []);
  const group = useId();
  const t = TOWELS[pick];
  return (
    <div className="flex h-full w-full flex-col sm:flex-row">
      <div className="min-h-0 flex-1">
        {art && <Cloth color={t.yarn} print={art[pick]} pins={3} label="Linen tea towel printed with a week of tide times" />}
      </div>
      <div className="flex shrink-0 items-end justify-between gap-4 px-1 pb-1 pt-3 sm:w-[190px] sm:flex-col sm:items-start sm:justify-end sm:pb-10">
        <div>
          <p className="text-[17px] font-semibold leading-snug">Tide table tea towel</p>
          <p className="mt-1 hidden text-[14px] leading-relaxed text-[var(--ro-muted,#62676d)] sm:block">
            Heavy linen, printed by hand in Penrow. Out of date after a week, useful for years.
          </p>
          <p className="mt-1 text-[14px] tabular-nums sm:mt-3">£14</p>
        </div>
        <fieldset className="flex sm:mt-1">
          <legend className="sr-only">Colour</legend>
          {TOWELS.map((o, i) => (
            <label key={o.name} className="relative grid h-11 w-11 cursor-pointer place-items-center first-of-type:-ml-1.5" title={o.name}>
              <input type="radio" name={group} checked={i === pick} onChange={() => setPick(i)} className="peer sr-only" />
              <span className="sr-only">{o.name}</span>
              <span
                aria-hidden
                className="h-7 w-7 rounded-[5px] outline outline-2 outline-offset-2 outline-transparent peer-checked:outline-[var(--ro-fg,#16181a)] peer-focus-visible:outline-offset-4 peer-focus-visible:outline-[var(--ro-fg,#16181a)]"
                style={{ background: `linear-gradient(135deg, ${o.yarn} 50%, ${o.ink} 50%)`, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.18)" }}
              />
            </label>
          ))}
        </fieldset>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- water */

/** The shallow end of a lido, laid tile by tile, with the depth set in blue. */
function poolFloor() {
  const size = 25;
  const nx = 64;
  const ny = 46;
  const plan = document.createElement("canvas");
  plan.width = nx;
  plan.height = ny;
  const p = plan.getContext("2d", { willReadFrequently: true })!;
  p.fillStyle = "#fff";
  p.fillRect(0, 0, nx, ny);
  // Letters on a tile grid: 1 = blue. Drawn by hand so they look set, not scaled.
  const glyph: Record<string, string[]> = {
    "1": ["0011", "0111", "1111", "0011", "0011", "0011", "0011", "0011", "0011", "1111", "1111"].map((r) => r + "0"),
    ".": ["00", "00", "00", "00", "00", "00", "00", "00", "00", "11", "11"],
    "2": ["0111110", "1111111", "1100011", "0000011", "0000111", "0001110", "0011100", "0111000", "1110000", "1111111", "1111111"],
    m: ["0000000000", "0000000000", "0000000000", "1101110110", "1111111111", "1110111011", "1100110011", "1100110011", "1100110011", "1100110011", "1100110011"],
  };
  p.fillStyle = "#000";
  let at = 18;
  for (const ch of "1.2 m") {
    if (ch === " ") {
      at += 3;
      continue;
    }
    glyph[ch].forEach((row, y) => [...row].forEach((v, x) => v === "1" && p.fillRect(at + x, 17 + y, 1, 1)));
    at += glyph[ch][0].length + (ch === "." ? 2 : 1);
  }
  p.fillRect(0, 34, nx, 3);
  const cells = p.getImageData(0, 0, nx, ny).data;
  const c = document.createElement("canvas");
  c.width = nx * size;
  c.height = ny * size;
  const x = c.getContext("2d")!;
  x.fillStyle = "#8d9a96";
  x.fillRect(0, 0, c.width, c.height);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const blue = cells[(j * nx + i) * 4] < 128;
      const l = rnd();
      x.fillStyle = blue ? `hsl(${208 + l * 8} ${58 + l * 10}% ${27 + l * 8}%)` : `hsl(${165 + l * 25} ${12 + l * 10}% ${84 + l * 9}%)`;
      x.fillRect(i * size + 1.4 + rnd(), j * size + 1.4 + rnd(), size - 3.4, size - 3.4);
    }
  return c;
}

function WaterDemo() {
  const [floor, setFloor] = useState<HTMLCanvasElement>();
  useEffect(() => setFloor(poolFloor()), []);
  return (
    <div className="flex h-full w-full flex-col">
      <div className="min-h-0 flex-1 overflow-hidden rounded-[4px] bg-[#9cc4c0]">
        {floor && <WaterRipple floor={floor} label="The shallow end of the lido, 1.2 metres deep" />}
      </div>
      <dl className="grid grid-cols-3 gap-4 pt-4 text-[14px]">
        {[
          ["Seafront lido", "Open until 8 this evening"],
          ["Water", "17.5 °C at noon"],
          ["Lanes", "2 of 6 free now"],
        ].map(([a, b]) => (
          <div key={a}>
            <dt className="font-semibold">{a}</dt>
            <dd className="mt-0.5 tabular-nums text-[var(--ro-muted,#62676d)]">{b}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* ------------------------------------------------------------------ cradle */

function CradleDemo() {
  const cradle = useRef<NewtonsCradleHandle>(null);
  const [sound, setSound] = useState(false);
  const [knocks, setKnocks] = useState(0);
  return (
    <div className="flex h-full w-full flex-col">
      <NewtonsCradle ref={cradle} sound={sound} onKnock={() => setKnocks((k) => k + 1)} className="min-h-0 flex-1" />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--ro-line,#d9dcdf)] pt-3 text-[14px]">
        <p className="basis-full leading-snug sm:max-w-[250px] sm:basis-auto">
          Lift as many as you like. The same number leaves the other side.
          <span className="mt-0.5 hidden tabular-nums text-[var(--ro-muted,#62676d)] sm:block">
            {knocks === 0 ? "No knocks yet" : knocks === 1 ? "1 knock so far" : `${knocks} knocks so far`}
          </span>
        </p>
        <div role="group" aria-label="Balls to lift" className="flex gap-1.5 sm:ml-auto">
          {[1, 2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={n === 1 ? "Lift 1 ball" : `Lift ${n} balls`}
              onClick={() => cradle.current?.lift(n)}
              className="h-10 w-10 rounded-[7px] border border-[color-mix(in_srgb,var(--ro-fg,#16181a)_42%,transparent)] bg-[var(--ro-surface,#ffffff)] tabular-nums shadow-[0_1px_1px_rgba(0,0,0,.06)] outline-none transition-[transform,box-shadow] duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ro-fg,#16181a)] active:translate-y-px active:shadow-none"
            >
              {n}
            </button>
          ))}
        </div>
        <label className="flex h-10 cursor-pointer items-center gap-2">
          <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} className="h-4 w-4 accent-[var(--ro-accent,#16181a)]" />
          Sound
        </label>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- dial */

const SPEEDS = [9.5, 19, 38];

function Screw({ className, turn }: { className: string; turn: number }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={`absolute h-[11px] w-[11px] ${className}`}>
      <circle cx="10" cy="10" r="9.5" fill="#b9bdc1" stroke="rgba(0,0,0,.45)" />
      <path d="M3.6 10h12.8" stroke="rgba(0,0,0,.6)" strokeWidth="2.6" transform={`rotate(${turn} 10 10)`} />
    </svg>
  );
}

/** A moving-coil meter: fixed scale, one needle. */
function LevelMeter({ level }: { level: number }) {
  const db = level <= 0 ? -40 : 20 * Math.log10(level / 7);
  const pos = Math.min(1.06, Math.max(0, Math.pow(10, db / 20) / 1.41));
  const pt = (t: number, r: number) => {
    const a = ((-46 + t * 92 - 90) * Math.PI) / 180;
    return [(100 + Math.cos(a) * r).toFixed(1), (118 + Math.sin(a) * r).toFixed(1)];
  };
  const marks: [number, string][] = [[-20, "20"], [-10, "10"], [-5, "5"], [-3, "3"], [0, "0"], [3, "+3"]];
  const of = (d: number) => Math.pow(10, d / 20) / 1.41;
  const arc = (a: number, b: number, r: number) => `M${pt(a, r)} A${r} ${r} 0 0 1 ${pt(b, r)}`;
  return (
    <svg viewBox="0 0 200 104" role="img" aria-label={`Meter reads ${db < -30 ? "nothing" : `${db.toFixed(0)} decibels`}`} className="block w-full">
      <path d={arc(0, of(0), 84)} fill="none" strokeWidth="1.5" className="stroke-[var(--ro-fg,#16181a)]" />
      <path d={arc(of(0), 1.02, 84)} fill="none" strokeWidth="5" className="stroke-[var(--ro-bad,#c2281d)]" />
      {marks.map(([d, l]) => (
        <g key={d} className={d > 0 ? "fill-[var(--ro-bad,#c2281d)]" : "fill-[var(--ro-fg,#16181a)]"}>
          <path d={`M${pt(of(d), 84)}L${pt(of(d), 91)}`} strokeWidth="1.5" className="stroke-[var(--ro-fg,#16181a)]" />
          <text x={pt(of(d), 101)[0]} y={pt(of(d), 101)[1]} dy="3" textAnchor="middle" fontSize="11">
            {l}
          </text>
        </g>
      ))}
      <g style={{ transform: `rotate(${-46 + pos * 92}deg)`, transformOrigin: "100px 118px", transition: "transform 260ms cubic-bezier(.3,1.25,.5,1)" }}>
        <path d="M100 118V30" strokeWidth="1.6" className="stroke-[var(--ro-fg,#16181a)]" />
      </g>
    </svg>
  );
}

function DialDemo() {
  const [level, setLevel] = useState(6.2);
  const [speed, setSpeed] = useState(1);
  const minutes = Math.round((360 * 100) / SPEEDS[speed] / 60);
  const a = useId();
  const b = useId();
  const [room, narrow] = useNarrow();
  return (
    <div ref={room} className="grid h-full w-full place-items-center">
      <div
        className="relative w-full rounded-[8px] border border-[var(--ro-line,#d9dcdf)] bg-[color-mix(in_srgb,var(--ro-surface,#ffffff)_55%,var(--ro-sunken,#f1f2f3))] px-5 py-5 sm:px-8 sm:py-7"
        style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,.1), 0 1px 2px rgba(0,0,0,.12), 0 10px 22px -14px rgba(0,0,0,.35)" }}
      >
        <Screw className="left-2.5 top-2.5" turn={24} />
        <Screw className="right-2.5 top-2.5" turn={-52} />
        <Screw className="bottom-2.5 left-2.5" turn={81} />
        <Screw className="bottom-2.5 right-2.5" turn={8} />
        <div className="grid grid-cols-2 items-end gap-x-2 gap-y-3 sm:grid-cols-[auto_1fr] sm:gap-x-10">
          <div className="row-span-2 flex flex-col items-center sm:row-span-2">
            <Dial
              aria-labelledby={a}
              value={level}
              onValueChange={setLevel}
              defaultValue={5}
              min={0}
              max={10}
              step={0.1}
              fineStep={0.02}
              ticks={narrow ? 20 : 50}
              size={narrow ? 94 : 148}
              marks={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => ({ value: v, label: narrow && v % 2 ? undefined : String(v) }))}
              formatValue={(v) => v.toFixed(1)}
              className="max-sm:-mx-4 max-sm:-mt-2"
            />
            <p id={a} className="mt-1 text-[14px] font-medium">
              Microphone level
            </p>
          </div>
          <div className="w-full max-w-[250px] justify-self-center self-center overflow-hidden rounded-[4px] bg-[var(--ro-surface,#ffffff)] px-2 pt-2 shadow-[inset_0_1px_3px_rgba(0,0,0,.28),inset_0_0_0_1px_rgba(0,0,0,.12)]">
            <LevelMeter level={level} />
          </div>
          <div className="flex items-center justify-center gap-6 sm:justify-start">
            <div className="flex flex-col items-center">
              <Dial
                aria-labelledby={b}
                value={speed}
                onValueChange={setSpeed}
                defaultValue={1}
                min={0}
                max={2}
                detents
                sweep={100}
                ticks={0}
                size={narrow ? 66 : 76}
                finish="black"
                marks={SPEEDS.map((s, i) => ({ value: i, label: String(s) }))}
                formatValue={(v) => `${SPEEDS[v]} centimetres a second`}
                className="-mb-6 max-sm:-mx-4 max-sm:-mt-3"
              />
              <p id={b} className="text-[14px] font-medium">
                Tape speed, cm/s
              </p>
            </div>
            <p className="hidden pt-6 text-[14px] leading-snug text-[var(--ro-muted,#62676d)] sm:block" aria-live="polite">
              <span className="block text-[26px] font-medium tabular-nums leading-none text-[var(--ro-fg,#16181a)]">{minutes} min</span>
              <span className="mt-1.5 block">left on this reel</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- tilt card */

/** Stamping die for the ticket: an ammonite and a double frame. */
function ticketDie() {
  const W = 1400;
  const H = 670;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  x.strokeStyle = x.fillStyle = "#000";
  x.lineCap = "round";
  x.translate(236, 322);
  x.rotate(-0.5);
  const b = 0.163;
  const r = (t: number) => 10.5 * Math.exp(b * t);
  const end = 17.1;
  const turn = Math.PI * 2;
  // The coil itself.
  x.beginPath();
  for (let t = 0; t <= end; t += 0.04) x.lineTo(Math.cos(t) * r(t), Math.sin(t) * r(t));
  x.lineWidth = 6;
  x.stroke();
  // Ribs: each leaves the inner whorl, leans forward, and thickens outwards.
  for (let i = 0, t = 3.2; t < end - 0.1; i++) {
    const outer = r(t) - 5;
    const inner = Math.max(6, r(t - turn) + 5);
    const w = (outer - inner) * 0.15;
    x.beginPath();
    for (let k = 0; k <= 12; k++) {
      const f = k / 12;
      const rr = inner + (outer - inner) * f;
      const a = t - 0.16 + 0.22 * f * f - 0.05 * Math.sin(f * Math.PI);
      x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    x.lineWidth = Math.max(2.4, w * 0.62);
    x.stroke();
    t += 0.15 + 0.05 * (1 - t / end);
  }
  // The mouth of the shell.
  x.beginPath();
  x.lineWidth = 6;
  for (let f = 0; f <= 1.001; f += 0.1) {
    const rr = r(end - turn) + (r(end) - r(end - turn)) * f;
    const a = end + 0.1 * Math.sin(f * Math.PI);
    x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  x.stroke();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.lineWidth = 3;
  x.strokeRect(30, 30, W - 60, H - 60);
  return c;
}

const BARS = [3, 1, 1, 2, 1, 3, 2, 1, 1, 1, 3, 1, 2, 2, 1, 1, 3, 1, 1, 2, 3, 1, 1, 1, 2, 1, 2, 3, 1, 1, 3, 2, 1, 1, 2, 1, 1, 3];

function TicketDemo() {
  const [die, setDie] = useState<HTMLCanvasElement>();
  useEffect(() => setDie(ticketDie()), []);
  let run = 0;
  return (
    <div className="grid h-full w-full place-items-center text-[11.6px] sm:text-[18.5px]">
      <TiltCard
        relief={die}
        foil="#cf9d55"
        edge="#d9cfba"
        thickness={2.4}
        className="h-[13.4em] w-[28em] bg-[#f5f0e4] text-[#1d2b33]"
        style={{ fontFamily: SERIF }}
      >
        <div className="absolute inset-y-[1.9em] left-[8.5em] right-[7.4em] flex flex-col">
          <p className="text-[0.78em] leading-none">Museum of the Estuary</p>
          <p className="mt-[0.62em] text-[1.72em] font-semibold leading-[1.02]">The Shell Room after dark</p>
          <p className="mt-auto text-[0.92em] leading-[1.35]">
            Thursday 14 May
            <br />
            Doors at half past seven
          </p>
        </div>
        <div className="absolute inset-y-[0.75em] right-[6.35em] w-[3px]" style={{ background: "radial-gradient(circle, rgba(60,48,30,.62) 1.1px, transparent 1.5px) 0 0 / 3px 7px" }} />
        <div className="absolute inset-y-[1.9em] right-[1.5em] flex w-[4em] flex-col items-center justify-between">
          <p className="text-center text-[1.02em] leading-[1.05]">
            Admit
            <br />
            one
          </p>
          <svg aria-hidden viewBox="0 0 64 80" className="w-[2.9em]">
            {BARS.map((b, i) => {
              const y = run;
              run += b * 0.78 + 0.62;
              return i % 2 ? null : <rect key={i} x="0" y={y * 1.5} width="64" height={b * 0.9} fill="#1d2b33" />;
            })}
          </svg>
          <p className="text-[0.74em] tabular-nums leading-none">004172</p>
        </div>
      </TiltCard>
    </div>
  );
}

/* ----------------------------------------------------------------- gallery */

const INK = "#26332c";
const f1 = (v: number) => v.toFixed(1);

/** A leaf from (x, y) at an angle in degrees, with midrib and side veins. */
function leaf(x: number, y: number, deg: number, len: number, wide: number, fill: string, veins = 6) {
  const v = Array.from({ length: veins }, (_, i) => {
    const t = 0.14 + (i / veins) * 0.7;
    const h = wide * Math.sin(Math.PI * Math.pow(t + 0.12, 0.85)) * 0.8;
    return `M${f1(len * t)} 0Q${f1(len * (t + 0.08))} ${f1(-h * 0.5)} ${f1(len * (t + 0.17))} ${f1(-h)}M${f1(len * t)} 0Q${f1(len * (t + 0.08))} ${f1(h * 0.5)} ${f1(len * (t + 0.17))} ${f1(h)}`;
  }).join("");
  return `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(deg)})"><path d="M0 0C${f1(len * 0.25)} ${f1(-wide * 1.25)} ${f1(len * 0.7)} ${f1(-wide * 1.1)} ${f1(len)} 0C${f1(len * 0.7)} ${f1(wide * 1.1)} ${f1(len * 0.25)} ${f1(wide * 1.25)} 0 0Z" fill="${fill}"/><path d="M0 0H${f1(len * 0.96)}${v}" fill="none" stroke="${INK}" stroke-opacity=".55" stroke-width=".7"/></g>`;
}
const stem = (d: string, w = 2.4, c = "#5f7a4c") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const around = (n: number, f: (deg: number, i: number) => string, from = 0, sweep = 360) => Array.from({ length: n }, (_, i) => f(from + (i * sweep) / n, i)).join("");

const PLATES: { name: string; latin: string; ground: string; art: () => string }[] = [
  {
    name: "Field poppy",
    latin: "Papaver rhoeas",
    ground: "#f1eadb",
    art: () =>
      stem("M150 345C146 280 158 220 150 140") +
      stem("M150 270C190 250 214 214 216 170", 1.8) +
      leaf(150, 318, -152, 72, 9, "#7d9563") +
      leaf(151, 292, -34, 66, 8, "#7d9563") +
      `<path d="M216 172c-13-4-13-28 0-32 13 4 13 28 0 32Z" fill="#8da172"/><path d="M203 141h26M216 141v-5M208 141l-3-5M224 141l3-5M212 146v20M220 146v20" stroke="${INK}" stroke-width="1" fill="none"/>` +
      `<path d="M150 128C96 132 78 86 104 62c16-14 40-6 46 14 8-22 36-28 52-10 22 26 0 64-52 62Z" fill="#c8412c"/><path d="M150 130c-34 20-66 4-62-26 26 0 44 8 62 26 16-20 40-28 66-22 2 32-36 44-66 22Z" fill="#d9573f"/>` +
      around(26, (d) => `<path d="M150 112L${f1(150 + Math.cos((d * Math.PI) / 180) * 44)} ${f1(106 + Math.sin((d * Math.PI) / 180) * 32)}" stroke="#8c2415" stroke-opacity=".45" stroke-width=".8"/>`) +
      around(22, (d) => `<g transform="rotate(${d} 150 112)"><path d="M150 112V95" stroke="#241a18"/><circle cx="150" cy="94" r="1.9" fill="#241a18"/></g>`) +
      `<circle cx="150" cy="112" r="8.5" fill="#8da172" stroke="#241a18"/>${around(8, (d) => `<path transform="rotate(${d} 150 112)" d="M150 112v-7" stroke="#241a18" stroke-width=".9"/>`)}`,
  },
  {
    name: "Male fern",
    latin: "Dryopteris filix-mas",
    ground: "#e9ecdf",
    art: () => {
      let s = stem("M158 350C150 260 142 160 178 58", 2.2, "#6b5a3c");
      for (let i = 0; i < 25; i++) {
        const t = i / 25;
        const y = 318 - t * 256;
        const x = 154 - 12 * Math.sin(t * 2.6) + 34 * t ** 3;
        const l = 78 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8)) ** 0.8 + 5;
        s += leaf(x, y, -18 - t * 26, l, 5.6 - t * 2, i % 2 ? "#56774c" : "#64865a", 7);
        s += leaf(x, y - 4, 198 + t * 4 + t * 10, l, 5.6 - t * 2, i % 2 ? "#64865a" : "#56774c", 7);
      }
      return s;
    },
  },
  {
    name: "Maidenhair tree",
    latin: "Ginkgo biloba",
    ground: "#efe8d4",
    art: () => {
      const fan = (x: number, y: number, deg: number, r: number, c: string) =>
        `<g transform="translate(${x} ${y}) rotate(${deg}) scale(${r / 60})"><path d="M0 44Q3 20 0 0" fill="none" stroke="#a08a3a" stroke-width="2.6"/><path d="M0 0C-16-8-46-14-58-30c4-16 20-28 30-24 8-10 20-10 25-2l3 20 3-20c6-8 18-8 25 2 12-4 26 8 30 24C46-14 16-8 0 0Z" fill="${c}"/>${around(19, (d) => `<path d="M0 0L${f1(Math.sin(((d - 76) * Math.PI) / 180) * 50)} ${f1(-Math.cos(((d - 76) * Math.PI) / 180) * 50 - 2)}" stroke="#7b6420" stroke-opacity=".5" stroke-width=".7"/>`, 0, 160)}</g>`;
      return (
        stem("M92 352C120 270 150 190 214 62", 4, "#6e5b45") +
        fan(120, 262, -62, 58, "#d9b23f") +
        fan(166, 226, 58, 64, "#e2bf52") +
        fan(152, 168, -48, 60, "#cfa636") +
        fan(206, 146, 64, 50, "#d9b23f") +
        fan(196, 92, -20, 56, "#e2bf52")
      );
    },
  },
  {
    name: "Bread wheat",
    latin: "Triticum aestivum",
    ground: "#f3ecd9",
    art: () => {
      const ear = (x: number, y: number, deg: number) => {
        let s = `<g transform="translate(${x} ${y}) rotate(${deg})">`;
        for (let i = 11; i >= 0; i--)
          for (const k of [-1, 1]) {
            const yy = -i * 10.5 - (k > 0 ? 5 : 0);
            s += `<path d="M${k * 5} ${f1(yy - 12)}L${f1(k * (13 + i * 0.6))} ${f1(yy - 58)}" stroke="#a37c2c" stroke-width=".8"/><path d="M0 ${f1(yy)}C${k * 13} ${f1(yy - 1)} ${k * 14} ${f1(yy - 14)} ${k * 6} ${f1(yy - 21)}C${k * 1} ${f1(yy - 14)} 0 ${f1(yy - 6)} 0 ${f1(yy)}Z" fill="${i % 2 ? "#d8ae52" : "#cc9f40"}" stroke="${INK}" stroke-opacity=".5" stroke-width=".7"/>`;
          }
        return s + "</g>";
      };
      return (
        stem("M150 352C150 300 152 250 146 190M150 352C160 300 188 262 206 222M150 352C140 306 110 280 92 236", 2.2, "#b08d3e") +
        `<path d="M150 306C176 292 216 296 244 330C214 306 180 304 150 312Z" fill="#c3a455"/>` +
        ear(206, 224, 20) +
        ear(92, 238, -20) +
        ear(146, 194, -2)
      );
    },
  },
  {
    name: "Garden pea",
    latin: "Pisum sativum",
    ground: "#e7ebe0",
    art: () =>
      stem("M140 352C150 270 128 200 150 60") +
      stem("M150 62C156 34 186 40 178 58C172 70 160 60 168 52", 1.4) +
      stem("M143 262C176 252 196 260 204 244", 1.6) +
      leaf(140, 236, -160, 62, 20, "#7fa06b") +
      leaf(141, 160, -30, 66, 21, "#8bab75") +
      leaf(140, 164, -150, 60, 19, "#7fa06b") +
      leaf(146, 104, -28, 48, 15, "#98b684") +
      leaf(145, 108, 206, 46, 14, "#8bab75") +
      `<g transform="translate(206 250) rotate(68)"><path d="M0 0C20-22 86-26 112 0C86 24 20 22 0 0Z" fill="#6d9156"/><path d="M8 0C28-13 82-15 104 0C82 13 28 12 8 0Z" fill="#cfe0b4"/>${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${22 + i * 14.5}" cy="0" r="${[6, 7.5, 8, 8, 7.2, 5.6][i]}" fill="#8fb45f" stroke="${INK}" stroke-opacity=".5" stroke-width=".8"/><path d="M${18 + i * 14.5}-3q3-3 6-1.5" stroke="#dcebc0" fill="none"/>`).join("")}</g>` +
      `<path d="M96 300c-20-4-30-26-14-38 10 4 16 12 16 22 8-10 20-12 28-6-2 18-16 26-30 22Z" fill="#f7f3ea" stroke="${INK}" stroke-opacity=".6" stroke-width=".8"/><path d="M97 299q-6-18-13-34M98 298q10-12 26-19" stroke="${INK}" stroke-opacity=".35" stroke-width=".7" fill="none"/>`,
  },
  {
    name: "Dandelion",
    latin: "Taraxacum officinale",
    ground: "#dfe5e4",
    art: () => {
      const tooth = (deg: number, l: number) =>
        `<path transform="translate(150 348) rotate(${deg})" d="M0 0L${l * 0.2}-6L${l * 0.24}-15L${l * 0.36}-6L${l * 0.42}-19L${l * 0.56}-7L${l * 0.62}-22L${l * 0.78}-9L${l}0L${l * 0.78} 9L${l * 0.62} 22L${l * 0.56} 7L${l * 0.42} 19L${l * 0.36} 6L${l * 0.24} 15L${l * 0.2} 6Z" fill="#6f8f5a" stroke="${INK}" stroke-opacity=".4" stroke-width=".7"/>`;
      return (
        tooth(-158, 100) + tooth(-24, 104) + tooth(-128, 84) + tooth(-52, 82) +
        stem("M150 348C146 280 154 220 150 140", 3.2, "#8a9a6a") +
        `<circle cx="150" cy="130" r="72" fill="#fbfbf8" fill-opacity=".55"/>` +
        around(46, (d, i) => {
          const r = 40 + ((i * 17) % 23);
          return `<g transform="translate(150 130) rotate(${f1(d * 1.0 + (i % 3) * 2)})"><path d="M0-8V${-r}" stroke="#5d6458" stroke-width=".7"/><path d="M0-7v-6" stroke="#6b5130" stroke-width="2.2"/><path d="M0 ${-r}l-9-10M0 ${-r}l-5-13M0 ${-r}v-14M0 ${-r}l5-13M0 ${-r}l9-10" stroke="#5d6458" stroke-width=".55"/></g>`;
        }) +
        `<circle cx="150" cy="130" r="9" fill="#a8966e" stroke="${INK}" stroke-width=".7"/>`
      );
    },
  },
  {
    name: "Tulip, with bulb",
    latin: "Tulipa gesneriana",
    ground: "#f2e9df",
    art: () =>
      `<g fill="none" stroke="#9b8a6c" stroke-width="1">${around(9, (d) => `<path d="M150 336q${f1((d - 45) * 0.35)} 12 ${f1((d - 40) * 0.6)} ${f1(26 - Math.abs(d - 40) * 0.12)}"/>`, 0, 90)}</g>` +
      `<path d="M150 276C124 288 116 322 150 338C184 322 176 288 150 276Z" fill="#a8683a"/><path d="M150 276C138 296 138 322 150 338M150 276C162 296 162 322 150 338M150 276C126 296 126 318 144 336M150 276C174 296 174 318 156 336" fill="none" stroke="${INK}" stroke-opacity=".5" stroke-width=".8"/>` +
      stem("M150 280C152 230 146 190 150 134", 4, "#7d9a66") +
      `<path d="M148 274C108 250 84 200 78 132C104 176 138 214 150 268Z" fill="#7b9a77"/><path d="M152 272C186 250 214 214 226 160C196 190 160 220 152 262Z" fill="#8caa86"/><path d="M146 262C122 230 98 190 84 146M154 258C176 230 202 200 220 172M142 250C126 226 108 196 96 170M160 250C178 230 196 212 208 194" fill="none" stroke="${INK}" stroke-opacity=".4" stroke-width=".7"/>` +
      `<path d="M150 138C108 134 104 92 118 50C132 60 142 70 150 84C158 70 168 60 182 50C196 92 192 134 150 138Z" fill="#b8456a"/><path d="M150 138C126 126 126 76 150 44C174 76 174 126 150 138Z" fill="#d06a88"/><path d="M150 136V60M144 132Q136 98 146 66M156 132Q164 98 154 66M138 130Q122 104 122 66M162 130Q178 104 178 66M130 126Q114 100 118 62M170 126Q186 100 182 62" fill="none" stroke="#701f3c" stroke-opacity=".5" stroke-width=".8"/>`,
  },
  {
    name: "Sunflower",
    latin: "Helianthus annuus",
    ground: "#e8e6d6",
    art: () => {
      const petal = (d: number, r: number, c: string) => `<path transform="rotate(${f1(d)} 150 128)" d="M142 92C138 70 142 ${f1(128 - r + 10)} 150 ${f1(128 - r)}C158 ${f1(128 - r + 10)} 162 70 158 92Z" fill="${c}" stroke="${INK}" stroke-opacity=".35" stroke-width=".7"/>`;
      let seeds = "";
      for (let i = 1; i < 190; i++) {
        const a = i * 2.39996;
        const r = 3.15 * Math.sqrt(i);
        seeds += `<circle cx="${f1(150 + Math.cos(a) * r)}" cy="${f1(128 + Math.sin(a) * r)}" r="${i < 60 ? 1.1 : 1.6}" fill="${i < 60 ? "#93a052" : i % 3 ? "#3a2716" : "#7a4f22"}"/>`;
      }
      return (
        stem("M150 352C152 300 146 250 150 180", 4.5) +
        leaf(150, 300, -28, 88, 27, "#7b9860", 7) +
        leaf(150, 268, 206, 86, 26, "#6c8a54", 7) +
        around(22, (d) => petal(d + 8, 82, "#cf9322")) +
        around(22, (d) => petal(d, 78, "#e8b233")) +
        `<circle cx="150" cy="128" r="45" fill="#573a1c"/>${seeds}`
      );
    },
  },
];

function plateSvg(p: (typeof PLATES)[number]) {
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" width="600" height="800"><rect width="300" height="400" fill="${p.ground}"/><rect x="13" y="13" width="274" height="374" fill="none" stroke="${INK}" stroke-opacity=".55"/><g transform="translate(9 4) scale(.94)">${p.art()}</g><text x="150" y="${374}" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="13" fill="${INK}">${p.latin}</text></svg>`,
  )}`;
}
const LOAN: Record<string, string> = {
  "Field poppy": "240 packets left",
  "Male fern": "Spores, by request",
  "Maidenhair tree": "12 packets left",
  "Bread wheat": "600 packets left",
  "Garden pea": "88 packets left",
  Dandelion: "Help yourself",
  "Tulip, with bulb": "Bulbs in September",
  Sunflower: "154 packets left",
};

function GalleryDemo() {
  const items = useMemo(() => PLATES.map((p) => ({ src: plateSvg(p), alt: "", label: p.name, detail: LOAN[p.name] })), []);
  const [room, narrow] = useNarrow();
  return (
    <div ref={room} className="h-full w-full">
      <CircularGallery items={items} aria-label="Seed library, plates to browse" radius={120} itemWidth={narrow ? 126 : 180} itemHeight={narrow ? 168 : 240} className="h-full" />
    </div>
  );
}

export const demos: Record<string, () => JSX.Element> = {
  cloth: ClothDemo,
  "newtons-cradle": CradleDemo,
  "circular-gallery": GalleryDemo,
  dial: DialDemo,
  "tilt-card": TicketDemo,
  "water-ripple": WaterDemo,
};

"use client";

import { useState, type CSSProperties } from "react";
import { DateRange, type DateRangeValue } from "@/components/reactomega/date-range";
import { Dial } from "@/components/reactomega/dial";
import { RangeSlider } from "@/components/reactomega/range-slider";
import { Segmented } from "@/components/reactomega/segmented";
import { Code } from "./copy";

const INKS = [
  ["Ink", "#16181a"], ["Forest", "#0b5d3b"], ["Brick", "#a63a1e"], ["Harbour", "#1b4f8a"], ["Plum", "#74305c"],
] as const;

/** The same three controls, restyled by two variables. */
export function ThemeLab() {
  const [ink, setInk] = useState<string>("#0b5d3b");
  const [r, setR] = useState(10);
  const [beds, setBeds] = useState("2");
  const [price, setPrice] = useState([140]);
  const [when, setWhen] = useState<DateRangeValue>({ start: "2027-05-14", end: "2027-05-17" });
  return (
    <div className="grid items-start gap-x-16 gap-y-12 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <div className="grid gap-7 [&>*]:min-w-0">
        <div className="flex flex-wrap items-center gap-x-9 gap-y-6">
          <div className="grid justify-items-center gap-2"><Dial aria-label="Corner radius" min={0} max={24} step={1} value={r} onValueChange={setR} formatValue={(v) => `${v} px`} /><span className="text-[15px] font-medium">Corners, {r} px</span></div>
          <div role="group" aria-label="Accent colour" className="grid gap-1">
            {INKS.map(([n, c]) => (
              <button key={c} type="button" aria-pressed={ink === c} onClick={() => setInk(c)} className="flex items-center gap-3 rounded-[6px] py-1.5 pl-1.5 pr-4 text-left font-medium aria-pressed:bg-[var(--ro-sunken)]">
                <i className="h-7 w-7 rounded-[4px]" style={{ background: c }} />{n}
              </button>
            ))}
          </div>
        </div>
        <Code>{`:root {\n  --ro-accent: ${ink};\n  --ro-radius: ${r}px;\n}`}</Code>
      </div>
      <div className="lab grid gap-7 border border-[var(--ro-line)] bg-[var(--ro-surface)] p-5 sm:p-8" style={{ "--ro-accent": ink, "--ro-accent-fg": "#ffffff", "--ro-radius": `${r}px`, borderRadius: r * 1.4 } as CSSProperties}>
        <DateRange inline defaultMonth="2027-05" value={when} onValueChange={setWhen} />
        <div className="grid gap-7 sm:grid-cols-2">
          <div><p className="mb-2.5 text-[15px] font-medium">Beds</p><Segmented aria-label="Beds" stretch value={beds} onValueChange={setBeds} options={["1", "2", "3", "4+"].map((v) => ({ value: v, label: v }))} /></div>
          <RangeSlider label="Most you’d pay a night" min={40} max={300} step={5} value={price} onValueChange={setPrice} formatValue={(v) => `£${v}`} />
        </div>
      </div>
    </div>
  );
}

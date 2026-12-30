"use client";

import { useMemo, useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/reactomega/data-table";
import { LineChart } from "@/components/reactomega/line-chart";
import { NumberFlow } from "@/components/reactomega/number-flow";
import { RangeSlider } from "@/components/reactomega/range-slider";
import { SplitText } from "@/components/reactomega/split-text";
import { TextReveal } from "@/components/reactomega/text-reveal";
import { VariableProximity } from "@/components/reactomega/variable-proximity";

const FRAME = "h-full w-full text-[var(--ro-fg,#16181a)]";
const RING =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ro-fg,#16181a)]";
const QUIET = `h-10 shrink-0 rounded-[7px] border border-[var(--ro-muted,#62676d)] bg-[var(--ro-surface,#ffffff)] px-3.5 text-[14px] font-medium transition-transform duration-100 active:translate-y-px disabled:opacity-50 ${RING}`;

/* A quote for letterpress cards. */
const RUNS = [50, 100, 250, 1000, 5000];
function PrintQuote() {
  const [i, setI] = useState(1);
  const [colours, setColours] = useState(1);
  const run = RUNS[i];
  const each = (2.4 + colours * 0.85) * Math.pow(run / 50, -0.32);
  const total = 85 * colours + each * run;
  const saved = 1 - each / (2.4 + colours * 0.85);
  const kilos = run * 0.0186;
  return (
    <div className={`${FRAME} flex flex-col justify-center px-1 sm:px-10`}>
      <p className="m-0 text-[15px] text-[var(--ro-muted,#62676d)]">Folded cards, 300 gram cotton paper</p>
      <NumberFlow
        announce
        value={total}
        format={{ style: "currency", currency: "GBP" }}
        className="mt-1 self-start text-[52px] font-semibold leading-[1.1] tracking-[-0.035em] sm:text-[76px]"
      />
      <dl className="m-0 mt-4 grid grid-cols-3 border-y border-[var(--ro-line,#d9dcdf)] py-3 text-[14px]">
        {[
          ["Each card", <NumberFlow key="a" value={each} format={{ style: "currency", currency: "GBP" }} />],
          ["Less per card", <NumberFlow key="b" value={saved} format={{ style: "percent" }} />],
          ["Parcel", <NumberFlow key="c" value={kilos} format={{ style: "unit", unit: "kilogram", maximumFractionDigits: 1 }} />],
        ].map(([k, v]) => (
          <div key={k as string}>
            <dt className="text-[13px] text-[var(--ro-muted,#62676d)]">{k}</dt>
            <dd className="m-0 mt-0.5 text-[17px] font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-4">
        <div role="group" aria-label="Cards" className="flex items-center gap-1">
          <button type="button" aria-label="Fewer cards" className={`${QUIET} w-10 px-0 text-[18px]`} disabled={i === 0} onClick={() => setI(i - 1)}>
            −
          </button>
          <span className="w-[104px] text-center text-[15px]">
            <NumberFlow value={run} suffix=" cards" />
          </span>
          <button type="button" aria-label="More cards" className={`${QUIET} w-10 px-0 text-[18px]`} disabled={i === RUNS.length - 1} onClick={() => setI(i + 1)}>
            +
          </button>
        </div>
        <label className="flex h-10 cursor-pointer items-center gap-2.5 text-[15px]">
          <input
            type="checkbox"
            checked={colours === 2}
            onChange={(e) => setColours(e.target.checked ? 2 : 1)}
            className={`h-[18px] w-[18px] accent-[var(--ro-accent,#16181a)] ${RING}`}
          />
          Second ink colour
        </label>
      </div>
    </div>
  );
}

/* A seed library, filtered by how long you can wait. */
const SEEDS: [string, number, number][] = [
  ["Cherry Belle radish", 24, -2], ["Garden cress", 14, 2], ["Rocket", 38, -3], ["Baby spinach", 40, -7], ["Pak choi", 45, -2],
  ["Little Gem lettuce", 52, -2], ["French Breakfast radish", 28, -2], ["Dwarf bean Purple Teepee", 60, 5], ["Turnip Milan", 48, -4],
  ["Courgette Romanesco", 58, 6], ["Beetroot Chioggia", 64, -3], ["Early Nantes carrot", 72, -4], ["Sugar snap pea", 68, -4],
  ["Swiss chard", 56, -5], ["Kohlrabi Azur", 62, -3], ["Cucumber Marketmore", 66, 8], ["Broad bean Aquadulce", 98, -10],
  ["Tomato Gardener's Delight", 82, 7], ["Leek Musselburgh", 128, -12], ["Kale Nero", 78, -11], ["Sweetcorn Swift", 88, 6],
  ["Aubergine Violetta", 94, 10], ["Butternut squash", 112, 7], ["Celeriac Monarch", 136, -4], ["Parsnip Tender and True", 140, -14],
  ["Brussels sprout Seven Hills", 132, -12], ["Runner bean Painted Lady", 74, 5], ["Spring onion White Lisbon", 60, -6],
  ["Pepper Hungarian Hot Wax", 86, 9], ["Mizuna", 36, -5], ["Chervil", 42, -4], ["Coriander", 50, -2], ["Dill", 55, 0],
];
const BUCKETS = Array.from({ length: 28 }, (_, b) => SEEDS.filter(([, d]) => Math.min(27, Math.floor((d - 10) / 5)) === b).length);
function SeedFinder() {
  const [days, setDays] = useState([40, 75]);
  const [cold, setCold] = useState([-5]);
  const found = SEEDS.filter(([, d, c]) => d >= days[0] && d <= days[1] && c <= cold[0]).sort((a, b) => a[1] - b[1]);
  return (
    <div className={`${FRAME} flex flex-col px-1 sm:px-8 sm:pt-3`}>
      <RangeSlider
        label="Days until you can pick"
        min={10}
        max={150}
        minGap={5}
        value={days}
        onValueChange={setDays}
        histogram={BUCKETS}
        fields
        formatValue={(n) => `${n} days`}
      />
      <RangeSlider
        className="mt-1 sm:mt-6"
        label="Coldest night in your garden"
        min={-15}
        max={10}
        value={cold}
        onValueChange={setCold}
        snapToMarks
        marks={[
          { value: -15, label: "Hard frost" },
          { value: -10 },
          { value: -5, label: "Frost" },
          { value: 0, label: "0 °C" },
          { value: 5 },
          { value: 10, label: "Mild" },
        ]}
        formatValue={(n) => `${n < 0 ? "\u2212" : ""}${Math.abs(n)} °C`}
      />
      <p className="m-0 mt-2 border-t border-[var(--ro-line,#d9dcdf)] pt-3 text-[14px] leading-6 sm:mt-6 sm:text-[15px]" aria-live="polite">
        {found.length ? (
          <>
            <span className="font-medium tabular-nums">
              {found.length} {found.length === 1 ? "variety" : "varieties"} to borrow.
            </span>{" "}
            <span className="text-[var(--ro-muted,#62676d)]">
              {found.slice(0, 3).map((s) => s[0]).join(", ")}
              {found.length > 3 ? ` and ${found.length - 3} more` : ""}
            </span>
          </>
        ) : (
          <span className="text-[var(--ro-muted,#62676d)]">Nothing survives that. Try more days, or a milder night.</span>
        )}
      </p>
    </div>
  );
}

/* Museum loans. */
export interface Loan {
  id: string;
  object: string;
  borrower: string;
  due: Date;
  value: number;
  crate: number | null;
  condition: string;
  note: string;
}
const d = (s: string) => new Date(`${s}T00:00:00Z`);
export const LOANS: Loan[] = [
  { id: "L204", object: "Brass orrery", borrower: "Tarn Valley Museum", due: d("2027-03-14"), value: 48000, crate: 61.5, condition: "Stable", note: "Travels with its own key. The Saturn arm is pinned; do not wind it past eight turns." },
  { id: "L187", object: "Whaling log, 1841", borrower: "Harbour House", due: d("2027-01-22"), value: 9200, crate: 2.8, condition: "Fragile", note: "Open at one page only, turned every six weeks. Light below 50 lux." },
  { id: "L219", object: "Quilt with paper stars", borrower: "Linden Textile Rooms", due: d("2027-06-02"), value: 15500, crate: 12.4, condition: "Good", note: "Rolled, not folded. The courier unrolls it with two of their staff." },
  { id: "L176", object: "Plaster ear, teaching model", borrower: "Fenwick Medical Collection", due: d("2027-01-09"), value: 1350, crate: 8.1, condition: "Chipped", note: "Chip on the lobe was there when it left us. See photo 3 in the report." },
  { id: "L223", object: "Bicycle, wooden wheels", borrower: "Tarn Valley Museum", due: d("2027-09-18"), value: 27400, crate: 84, condition: "Good", note: "Stand is on loan too and must come back with it." },
  { id: "L198", object: "Bird skins, tray of 24", borrower: "Eastmoor Field Station", due: d("2027-02-28"), value: 6100, crate: null, condition: "Stable", note: "Old arsenic treatment. Gloves for everyone who opens the tray." },
  { id: "L211", object: "Tide clock", borrower: "Harbour House", due: d("2027-04-30"), value: 11800, crate: 19.7, condition: "Good", note: "Runs four minutes slow a week. That is normal for it." },
  { id: "L230", object: "Map of the lower fens", borrower: "County Record Office", due: d("2027-11-05"), value: 33000, crate: 5.2, condition: "Fragile", note: "Framed behind acrylic. Hang away from the radiator wall." },
  { id: "L165", object: "Glass sea anemone", borrower: "Eastmoor Field Station", due: d("2027-01-15"), value: 72500, crate: 14.9, condition: "Fragile", note: "Two people carry the crate. It never goes on a trolley." },
];
export const LOAN_COLUMNS: DataTableColumn<Loan>[] = [
  { id: "object", header: "Object", value: (r) => r.object, width: 212, minWidth: 120, narrow: "title" },
  { id: "borrower", header: "Lent to", value: (r) => r.borrower, width: 180, narrow: "meta" },
  { id: "due", header: "Back by", value: (r) => r.due, cell: (r) => r.due.toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }), width: 116, narrow: "meta" },
  {
    id: "value",
    header: "Insured for",
    value: (r) => r.value,
    cell: (r) => r.value.toLocaleString("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }),
    align: "end",
    sortFirst: "desc",
    width: 116,
    narrow: "figure",
  },
  {
    id: "crate",
    header: "Crate",
    value: (r) => r.crate,
    cell: (r) => (r.crate === null ? <span className="text-[var(--ro-muted,#62676d)]">Not weighed</span> : `${r.crate.toFixed(1)} kg`),
    align: "end",
    width: 118,
    narrow: "detail",
  },
  { id: "condition", header: "Condition", value: (r) => r.condition, width: 110, narrow: "detail" },
];
const BULK =
  "h-10 rounded-[6px] px-3 text-[14px] font-medium outline-none hover:bg-[color-mix(in_srgb,currentColor_14%,transparent)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[color:currentColor]";
function Loans() {
  const [rows, setRows] = useState(LOANS);
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? rows.filter((r) => `${r.object} ${r.borrower} ${r.condition}`.toLowerCase().includes(s)) : rows;
  }, [rows, q]);
  return (
    <div className={`${FRAME} pt-1`}>
      <DataTable
        title="Out on loan"
        columns={LOAN_COLUMNS}
        rows={shown}
        getRowId={(r) => r.id}
        getRowLabel={(r) => r.object}
        defaultSort={{ column: "due", direction: "asc" }}
        selectable
        maxHeight={346}
        renderDetail={(r) => (
          <p className="m-0 max-w-[52ch] text-[14px] leading-[21px] text-[var(--ro-muted,#62676d)]">{r.note}</p>
        )}
        bulkActions={(ids, clear) => (
          <button
            type="button"
            className={BULK}
            onClick={() => {
              setRows((all) => all.map((r) => (ids.includes(r.id) ? { ...r, due: new Date(r.due.getTime() + 30 * 864e5) } : r)));
              setNote(`${ids.length} loans extended by 30 days`);
              clear();
            }}
          >
            Extend 30 days
          </button>
        )}
        toolbar={
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Find a loan"
            placeholder="Find a loan"
            className={`h-10 w-[150px] rounded-[7px] border border-[var(--ro-muted,#62676d)] bg-[var(--ro-surface,#ffffff)] px-3 text-[16px] text-[var(--ro-fg,#16181a)] placeholder:text-[var(--ro-muted,#62676d)] sm:h-9 sm:w-[190px] sm:text-[14px] [&::-webkit-search-cancel-button]:appearance-none ${RING}`}
          />
        }
        empty={
          <>
            <p className="m-0">No loans match “{q}”.</p>
            <button type="button" className={`${QUIET} mt-4 text-[var(--ro-fg,#16181a)]`} onClick={() => setQ("")}>
              Show all loans
            </button>
          </>
        }
      />
      <span role="status" className="sr-only">
        {note}
      </span>
    </div>
  );
}

/* Tide gauge: two tides a day, a surge on the second night, and a flat battery. */
const START = Date.UTC(2026, 9, 6);
export const TIDE_X = Array.from({ length: 145 }, (_, i) => new Date(START + i * 30 * 60000));
const tide = (h: number) => 3.1 + 1.75 * Math.cos(((h - 4.2) / 12.42) * 2 * Math.PI) + 0.42 * Math.cos(((h - 4.2) / 12) * 2 * Math.PI);
export const TIDE = [
  {
    id: "gauge",
    label: "Measured",
    values: TIDE_X.map((_, i) => {
      const h = i / 2;
      if (h > 50 && h < 55) return null;
      const surge = 0.68 * Math.exp(-(((h - 30) / 7) ** 2));
      const chop = 0.05 * Math.sin(i * 1.9) + 0.04 * Math.sin(i * 3.7 + 1);
      return Math.round((tide(h) + surge + chop) * 100) / 100;
    }),
  },
  { id: "table", label: "Tide table", values: TIDE_X.map((_, i) => Math.round(tide(i / 2) * 100) / 100) },
];
function Tides() {
  return (
    <div className={`${FRAME} flex flex-col justify-center px-1 sm:px-6`}>
      <h3 className="m-0 mb-1 text-[16px] font-semibold leading-6">Water level at Skerry Pier</h3>
      <LineChart
        label="Water level at Skerry Pier, half-hourly over three days"
        x={TIDE_X}
        series={TIDE}
        areaUnder="gauge"
        curve="smooth"
        height={244}
        yDomain={[0, 6]}
        locale="en-GB"
        format={{ style: "unit", unit: "meter", minimumFractionDigits: 2, maximumFractionDigits: 2 }}
      />
    </div>
  );
}

/* A wall text for an exhibition. */
function WallText() {
  const [n, setN] = useState(0);
  return (
    <div className={`${FRAME} flex flex-col justify-between px-1 py-5 sm:px-8 sm:py-9`}>
      <div key={n}>
        <SplitText
          as="h3"
          text="Objects people could not bring themselves to throw away"
          className="m-0 max-w-[13em] text-balance text-[37px] font-semibold leading-[1.06] tracking-[-0.035em] sm:text-[56px]"
        />
        <SplitText
          by="lines"
          text="Forty keys without doors, a kettle mended nine times, and the last page of a letter. Lent by their owners, who would like them back."
          className="m-0 mt-5 max-w-[46ch] text-[16px] leading-[1.55] text-[var(--ro-muted,#62676d)] sm:text-[17px]"
        />
      </div>
      <button type="button" onClick={() => setN(n + 1)} className={`${QUIET} self-start`}>
        Play again
      </button>
    </div>
  );
}

/* Session notes, in their own scroll area. */
function SessionNotes() {
  return (
    <div
      role="region"
      aria-label="Session notes"
      tabIndex={0}
      className={`${FRAME} overflow-y-auto overscroll-contain px-1 sm:px-10 ${RING} focus-visible:-outline-offset-2`}
    >
      <p className="m-0 pb-6 pt-8 text-[15px] text-[var(--ro-muted,#62676d)]">Notes from the piano session, Tuesday night</p>
      <TextReveal
        className="m-0 max-w-[24em] text-[25px] font-medium leading-[1.42] tracking-[-0.018em] sm:text-[30px]"
        text="We moved the microphones back until the room was part of the instrument. You can hear the pedal, the bench, a van outside at the end of the second verse. Someone asked if we should do it again without the van. We listened twice. The take after it was cleaner and nobody in the room looked up. So the van stays, and so does the breath before the last chord, because that is the moment she decided to play it slower than we had agreed."
      />
      <p className="m-0 pb-10 pt-8 text-[15px] text-[var(--ro-muted,#62676d)]">Take 4, kept as played</p>
    </div>
  );
}

/* Rooms at a recording studio. */
const ROOMS = [
  ["Stone hall", "Strings, choirs", "£420 a day"],
  ["Low ceiling", "Drums, amps", "£260 a day"],
  ["The cupboard", "One voice", "£90 a day"],
];
function Rooms() {
  const [picked, setPicked] = useState(0);
  return (
    <div className={`${FRAME} flex flex-col justify-center px-0 sm:px-6`}>
      <p className="m-0 mb-3 px-2 text-[15px] text-[var(--ro-muted,#62676d)]">Choose a room to record in</p>
      <ul className="m-0 list-none border-t border-[var(--ro-line,#d9dcdf)] p-0">
        {ROOMS.map(([name, use, price], i) => (
          <li key={name} className="border-b border-[var(--ro-line,#d9dcdf)]">
            <button
              type="button"
              aria-pressed={picked === i}
              onClick={() => setPicked(i)}
              className={`flex w-full flex-wrap items-baseline justify-between gap-x-6 rounded-[4px] px-2 py-3 text-start sm:py-4 ${RING} focus-visible:-outline-offset-2`}
            >
              <VariableProximity
                text={name}
                radius={110}
                fromFontVariationSettings="'wght' 380"
                toFontVariationSettings="'wght' 860"
                className="text-[40px] leading-[1.15] tracking-[-0.03em] sm:text-[58px]"
              />
              <span className="text-[14px] leading-5 text-[var(--ro-muted,#62676d)] sm:text-end">
                <span className="me-3 sm:me-0 sm:block">{use}</span>
                <span className={picked === i ? "tabular-nums text-[var(--ro-fg,#16181a)]" : "tabular-nums"}>{picked === i ? `${price}, chosen` : price}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const demos: Record<string, () => JSX.Element> = {
  "number-flow": () => <PrintQuote />,
  "range-slider": () => <SeedFinder />,
  "data-table": () => <Loans />,
  "line-chart": () => <Tides />,
  "split-text": () => <WallText />,
  "text-reveal": () => <SessionNotes />,
  "variable-proximity": () => <Rooms />,
};

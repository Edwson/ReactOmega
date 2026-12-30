import type { Metadata } from "next";
import { Cell, Row } from "@/components/site/cell";
import { gut } from "@/components/site/gut";
import { Materials } from "@/components/site/materials-strip";
import { CATEGORIES, CURRENT } from "@/lib/site";

export const metadata: Metadata = { title: "All components" };

// Who sits next to whom. Wide things get the wide side.
const ROWS: Record<string, [string, number][][]> = {
  input: [[["command-menu", 6], ["date-range", 6]], [["combobox", 5], ["range-slider", 7]], [["segmented", 4], ["otp-input", 4], ["file-drop", 4]]],
  feedback: [[["toast", 4], ["hold-button", 4], ["sheet", 4]]],
  data: [[["data-table", 7], ["number-flow", 5]], [["line-chart", 6], ["image-compare", 6]]],
  type: [[["split-text", 6], ["text-reveal", 6]], [["variable-proximity", 12]]],
  object: [[["cloth", 6], ["water-ripple", 6]], [["newtons-cradle", 7], ["dock", 5]], [["dial", 4], ["tilt-card", 4], ["circular-gallery", 4]]],
};

export default function Components() {
  const placed = Object.values(ROWS).flat(2).map(([n]) => n as string);
  const missing = CURRENT.filter((c) => c.category !== "shader" && !placed.includes(c.name));
  if (missing.length) throw new Error(`Not on the components page: ${missing.map((c) => c.name).join(", ")}`);
  return (
    <main>
      <div className={`${gut} pb-16 pt-8`}>
        <h1 className="wide text-[clamp(40px,5.2vw,80px)]">{CURRENT.length} components</h1>
        <nav aria-label="Groups" className="mt-7 flex flex-wrap gap-x-7 gap-y-1 text-[18px]">
          {Object.entries(CATEGORIES).map(([k, t]) => <a key={k} className="lnk py-1.5 font-medium" href={`#${k}`}>{t}</a>)}
        </nav>
      </div>
      {Object.entries(CATEGORIES).map(([k, t]) => (
        <section key={k} id={k} className="border-t border-[var(--ro-line)] pt-12">
          <div className={`${gut} grid gap-12 ${k === "shader" ? "pb-10" : "pb-24"}`}>
            <h2 className="wide text-[clamp(30px,3.4vw,50px)]">{t}</h2>
            {ROWS[k]?.map((r, i) => <Row key={i}>{r.map(([n, w]) => <Cell key={n} name={n} span={w} />)}</Row>)}
          </div>
          {k === "shader" ? <Materials /> : null}
        </section>
      ))}
    </main>
  );
}

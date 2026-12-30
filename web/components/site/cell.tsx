import Link from "next/link";
import { ALL } from "@/lib/site";
import { Stage } from "./stage";

const COLS: Record<number, string> = { 4: "lg:col-span-6 xl:col-span-4", 5: "lg:col-span-5", 6: "lg:col-span-6", 7: "lg:col-span-7", 12: "lg:col-span-12" };

/** One component at work, with its name and what it does underneath. */
export function Cell({ name, span = 6 }: { name: string; span?: number }) {
  const c = ALL.find((x) => x.name === name)!;
  return (
    <article className={`min-w-0 ${COLS[span]}`}>
      <Stage name={name} className={name === "data-table" ? "h-[500px] sm:h-[430px]" : "h-[400px] sm:h-[430px]"} />
      <h3 className="mt-4 text-[19px] font-bold"><Link className="lnk" href={`/components/${name}`}>{c.title}</Link></h3>
      <p className="mt-1 max-w-[36em] text-[16px] text-[var(--ro-muted)]">{c.description.split(/(?<=\.) /)[0]}</p>
    </article>
  );
}
export const Row = ({ children }: { children: React.ReactNode }) => (
  <div className="grid gap-x-14 gap-y-14 lg:grid-cols-12">{children}</div>
);

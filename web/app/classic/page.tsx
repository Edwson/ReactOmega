import type { Metadata } from "next";
import Link from "next/link";
import { Classic } from "@/components/site/classic";
import { gut } from "@/components/site/gut";
import { CLASSIC } from "@/lib/site";

export const metadata: Metadata = { title: "Classic components" };

export default function Page() {
  return (
    <main className={gut}>
      <div className="grid gap-x-14 gap-y-4 pb-14 pt-8 lg:grid-cols-2">
        <h1 className="wide text-[clamp(38px,5vw,76px)]">Classic components</h1>
        <p className="max-w-[36em] self-end">Version 2 replaced or outgrew these {CLASSIC.length}. They’re still here, and still install, so nothing that uses them breaks. I won’t be adding to them.</p>
      </div>
      <ul className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {CLASSIC.map((c) => (
          <li key={c.name} className="min-w-0">
            <Classic name={c.name} />
            <h2 className="mt-3 text-[18px] font-bold"><Link className="lnk" href={`/components/${c.name}`}>{c.title}</Link></h2>
          </li>
        ))}
      </ul>
    </main>
  );
}

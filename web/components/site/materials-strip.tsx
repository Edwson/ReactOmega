import Link from "next/link";
import { CURRENT } from "@/lib/site";
import { Stage } from "./stage";

/** All twelve, edge to edge, like a sample board. */
export function Materials({ names }: { names?: string[] }) {
  const list = CURRENT.filter((c) => c.category === "shader" && (!names || names.includes(c.name)));
  return (
    <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
      {list.map((c) => (
        <li key={c.name}>
          <Link href={`/components/${c.name}`} className="group block">
            <Stage name={c.name} className="h-[210px] overflow-hidden lg:h-[320px]" />
            <span className="block px-4 pb-5 pt-2.5 text-[16px] font-medium underline-offset-4 group-hover:underline">{c.title}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

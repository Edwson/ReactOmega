"use client";

import { useEffect, useRef, useState } from "react";
import { DEMOS } from "./classic-demos";

/** The older demos were drawn for a dark page, so they keep one. */
export function Classic({ name, big }: { name: string; big?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  const d = DEMOS.find((x) => x.name === name);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: "200px 0px" });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  if (!d) return null;
  const h = d.tall ? "h-[480px] overflow-y-auto" : big ? "h-[420px] overflow-hidden" : "h-[240px] overflow-hidden";
  return <div ref={ref} style={{ colorScheme: "dark" }} className={`relative rounded-[8px] bg-[#101214] text-neutral-100 ${h}`}>{on ? d.node : null}</div>;
}

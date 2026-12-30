"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ComponentType } from "react";

type Demos = Record<string, ComponentType>;
const pick = (load: () => Promise<{ demos: Demos }>, name: string) =>
  dynamic(() => load().then((m) => m.demos[name]), { ssr: false });

const inputs = () => import("./v2/inputs") as Promise<{ demos: Demos }>;
const feedback = () => import("./v2/feedback") as Promise<{ demos: Demos }>;
const data = () => import("./v2/data") as Promise<{ demos: Demos }>;
const objects = () => import("./v2/objects") as Promise<{ demos: Demos }>;
const materials = () => import("./v2/materials") as Promise<{ demos: Demos }>;

const WHERE: [() => Promise<{ demos: Demos }>, string][] = [
  [inputs, "segmented command-menu combobox date-range otp-input"],
  [feedback, "toast sheet hold-button file-drop dock image-compare"],
  [data, "number-flow range-slider data-table line-chart split-text text-reveal variable-proximity"],
  [objects, "cloth water-ripple newtons-cradle tilt-card circular-gallery dial"],
  [materials, "liquid-metal thin-film caustics halftone-gradient volumetric-rays curl-flow refracted-glass brushed-metal moire-weave velvet-sheen translucent-wax diffraction-grating"],
];
const DEMO: Demos = Object.fromEntries(
  WHERE.flatMap(([load, names]) => names.split(" ").map((n) => [n, pick(load, n)] as const)),
);
const GL = new Set([...WHERE[4][1].split(" "), "cloth", "water-ripple", "newtons-cradle"]);

/** Mounts a demo when it comes near. The WebGL ones leave again, because a browser only keeps about sixteen contexts. */
export function Stage({ name, className = "" }: { name: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn((was) => e.isIntersecting || (was && !GL.has(name))), { rootMargin: "350px 0px" });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, [name]);
  const D = DEMO[name];
  return <div ref={ref} data-demo={name} className={`relative ${className}`}>{on && D ? <D /> : null}</div>;
}

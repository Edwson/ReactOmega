"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { REPO, VERSION } from "@/lib/site";

import { gut } from "./gut";

const LINKS = [["/components", "Components"], ["/how-to-use", "How to use"]] as const;

export function Header() {
  const path = usePathname();
  const [dark, setDark] = useState<boolean | null>(null);
  useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);
  const flip = () => {
    const d = document.documentElement.dataset.theme !== "dark";
    if (d) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem("ro-theme", d ? "dark" : "light"); } catch {}
    setDark(d);
  };
  return (
    <header className={`${gut} flex flex-wrap items-center gap-x-4 gap-y-1 py-4 sm:gap-x-7 text-[16px]`}>
      <Link href="/" className="wide mr-auto py-2 text-[21px] max-sm:w-full">ReactOmega</Link>
      {LINKS.map(([h, t]) => (
        <Link key={h} href={h} aria-current={path.startsWith(h) ? "page" : undefined} className="py-2 font-medium decoration-2 underline-offset-[6px] hover:underline aria-[current]:underline">{t}</Link>
      ))}
      <a href={REPO} className="py-2 font-medium underline-offset-[6px] hover:underline">GitHub</a>
      <button type="button" onClick={flip} className="py-2 sm:min-w-[3.2em] text-left font-medium underline-offset-[6px] hover:underline">{dark ? "Light" : "Dark"}</button>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-24 border-t border-[var(--ro-line)]">
      <div className={`${gut} flex flex-wrap gap-x-8 gap-y-2 py-10 text-[16px] text-[var(--ro-muted)]`}>
        <span className="mr-auto">Designed and built by <a className="lnk text-[var(--ro-fg)]" href="https://edwson.com">Ed Chen</a>. MIT licence, version {VERSION}.</span>
        <Link className="lnk" href="/classic">Classic components</Link>
        <a className="lnk" href={`${REPO}/blob/main/CHANGELOG.md`}>What changed</a>
        <a className="lnk" href="https://edwson.github.io/GalaxyJS/">GalaxyJS</a>
      </div>
    </footer>
  );
}

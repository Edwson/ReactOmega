import Link from "next/link";
import { Cell, Row } from "@/components/site/cell";
import { Code } from "@/components/site/copy";
import { Materials } from "@/components/site/materials-strip";
import { gut } from "@/components/site/gut";
import { Stage } from "@/components/site/stage";
import { ThemeLab } from "@/components/site/theme-lab";
import { CURRENT } from "@/lib/site";

const H = ({ children }: { children: React.ReactNode }) => <h2 className="wide text-[clamp(32px,4.2vw,62px)]">{children}</h2>;

export default function Home() {
  return (
    <main>
      <section className={`${gut} grid items-center gap-x-12 gap-y-6 pb-20 pt-8 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] lg:pb-28 lg:pt-4`}>
        <div>
          <h1 className="wide text-[clamp(44px,6.1vw,98px)]">React components you keep</h1>
          <p className="mt-6 max-w-[32em] text-[19px] leading-[1.5]">
            {CURRENT.length} of them, for forms, tables, feedback and the odd steel ball. Each one is a single file that gets copied into your project. After that it’s your code, and nothing updates behind your back.
          </p>
          <div className="mt-7 max-w-[560px]"><Code>npx -y github:Edwson/ReactOmega add date-range</Code></div>
          <p className="mt-5"><Link className="lnk font-medium" href="/components">See all {CURRENT.length} components</Link></p>
        </div>
        <Stage name="newtons-cradle" className="h-[440px] lg:h-[600px]" />
      </section>

      <section className={`${gut} grid gap-14 pb-28`}>
        <div className="grid gap-4 lg:grid-cols-2 lg:gap-14"><H>The ones people use all day</H><p className="max-w-[34em] self-end">These are working examples from a seed library, a guest house, a museum and a bakery. Use the keyboard, or try to break them. Empty, failed and half-finished states are part of each component.</p></div>
        <Row><Cell name="command-menu" /><Cell name="date-range" /></Row>
        <Row><Cell name="data-table" span={7} /><Cell name="toast" span={5} /></Row>
        <Row><Cell name="hold-button" span={5} /><Cell name="image-compare" span={7} /></Row>
      </section>

      <section className="border-t border-[var(--ro-line)] pt-20">
        <div className={`${gut} grid gap-14 pb-28`}>
          <div className="grid gap-4 lg:grid-cols-2 lg:gap-14"><H>The ones with some weight</H><p className="max-w-[34em] self-end">Pull the towel, turn the knob, spin the prints. They’re made with cloth simulation, ray tracing and plain canvas, and none of them needs an animation library.</p></div>
          <Row><Cell name="cloth" /><Cell name="dial" /></Row>
          <Row><Cell name="circular-gallery" span={5} /><Cell name="tilt-card" span={7} /></Row>
        </div>
      </section>

      <section>
        <Materials />
        <div className={`${gut} grid gap-4 pb-28 pt-8 lg:grid-cols-2 lg:gap-14`}><H>Twelve materials</H><p className="max-w-[34em] self-end">Backgrounds that behave like glass, wax, velvet or brushed metal. They stop drawing when they’re off screen, and hold one still frame for people who’ve asked for less motion.</p></div>
      </section>

      <section className="border-t border-[var(--ro-line)] pt-20">
        <div className={`${gut} grid gap-12 pb-28`}>
          <div className="grid gap-4 lg:grid-cols-2 lg:gap-14"><H>Make them look like yours</H><p className="max-w-[34em] self-end">Eleven CSS variables carry the colours and the corners. Set them once and every component follows, in light and dark.</p></div>
          <ThemeLab />
        </div>
      </section>

      <section className="border-t border-[var(--ro-line)] pt-20">
        <div className={`${gut} grid gap-x-14 gap-y-8 pb-10 [&>*]:min-w-0 lg:grid-cols-2`}>
          <div className="grid content-start gap-5 [&>*]:min-w-0">
            <H>An AI agent can install them too</H>
            <p className="max-w-[34em]">Add the server once. Then ask in your own words, and the agent looks up what exists and gets the exact files, including the small helpers a component needs. It doesn’t have to guess from a web page.</p>
            <p><Link className="lnk font-medium" href="/how-to-use">Set it up in Claude Code, Claude Desktop or Cursor</Link></p>
          </div>
          <div className="grid content-start gap-3 [&>*]:min-w-0">
            <p className="text-[19px]">“Add a date range picker to the booking page.”</p>
            <Code>{`{
  "name": "date-range",
  "npmInstall": "npm install clsx tailwind-merge",
  "files": [
    "lib/utils.ts",
    "hooks/use-prefers-reduced-motion.ts",
    "components/reactomega/date-range.tsx"
  ]
}`}</Code>
            <p className="text-[15px] text-[var(--ro-muted)]">What the server sends back, shortened. The real answer includes the contents of each file.</p>
          </div>
        </div>
      </section>
    </main>
  );
}

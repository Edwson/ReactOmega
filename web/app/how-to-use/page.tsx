import type { Metadata } from "next";
import Link from "next/link";
import { Code } from "@/components/site/copy";
import { gut } from "@/components/site/gut";
import { VERSION } from "@/lib/site";

export const metadata: Metadata = { title: "How to use it" };

const MCP = `{
  "mcpServers": {
    "reactomega": {
      "command": "npx",
      "args": ["-y", "github:Edwson/ReactOmega", "reactomega-mcp"]
    }
  }
}`;

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-x-14 gap-y-5 border-t border-[var(--ro-line)] py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <h2 className="text-[28px] font-bold leading-[1.15] tracking-[-0.015em]">{title}</h2>
      <div className="grid min-w-0 gap-4 [&>*]:min-w-0 [&>p]:max-w-[40em]">{children}</div>
    </section>
  );
}
const Table = ({ rows }: { rows: [string, string][] }) => (
  <dl className="border-t border-[var(--ro-line)]">
    {rows.map(([k, v]) => <div key={k} className="grid gap-x-8 gap-y-1 border-b border-[var(--ro-line)] py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]"><dt className="font-semibold">{k}</dt><dd>{v}</dd></div>)}
  </dl>
);

export default function HowToUse() {
  return (
    <main className={gut}>
      <h1 className="wide max-w-[13em] pb-14 pt-8 text-[clamp(38px,5vw,76px)]">Get a component into your project</h1>

      <Part title="Before you start">
        <Table rows={[
          ["React 18 or 19", "Each component is a client component."],
          ["Tailwind CSS 3 or 4", "Tailwind has to scan components/reactomega."],
          ["The @/* path alias", "create-next-app sets this up. Otherwise add it to tsconfig.json."],
          ["clsx and tailwind-merge", "The installer prints the npm command if you need it."],
        ]} />
      </Part>

      <Part title="Ask your AI agent">
        <p>Add this once. It goes in <b>.mcp.json</b> for Claude Code, <b>claude_desktop_config.json</b> for Claude Desktop, or the MCP settings in Cursor. Then restart the app.</p>
        <Code>{MCP}</Code>
        <p>Now you can say “add a date range picker to the booking page” or “which ReactOmega component is good for a long list of options?”</p>
        <Table rows={[
          ["list_components", "Search the catalogue by group or by words."],
          ["get_component", "Everything about one component, with its source."],
          ["add_component", "Every file to write, with the helpers it needs and the npm command."],
        ]} />
      </Part>

      <Part title="Use the command line">
        <Code>npx -y github:Edwson/ReactOmega add date-range toast</Code>
        <p>To look around first, or see what would be written without writing it:</p>
        <Code>{`npx -y github:Edwson/ReactOmega list --category input\nnpx -y github:Edwson/ReactOmega add toast --dry`}</Code>
      </Part>

      <Part title="Use shadcn">
        <Code>npx shadcn@latest add https://cdn.jsdelivr.net/gh/Edwson/ReactOmega@main/public/r/date-range.json</Code>
        <p>Replace <b>@main</b> with a release tag to stay on one version. This page describes {VERSION}.</p>
      </Part>

      <Part title="Put it on a page">
        <Code>{`import { DateRange } from "@/components/reactomega/date-range";

export function Booking() {
  return <DateRange name="stay" min={2} presets={[]} />;
}`}</Code>
        <p>Materials and objects fill their parent, so give the parent a height.</p>
      </Part>

      <Part title="Match your colours">
        <p>Set any of these on <b>:root</b>, or on one part of a page. Leave them out and you get the light defaults.</p>
        <Code>{`:root {
  --ro-bg: #ffffff;        --ro-surface: #ffffff;   --ro-sunken: #f1f2f3;
  --ro-fg: #16181a;        --ro-muted: #62676d;     --ro-line: #d9dcdf;
  --ro-accent: #16181a;    --ro-accent-fg: #ffffff;
  --ro-good: #0b7a4b;      --ro-bad: #c2281d;       --ro-radius: 10px;
}`}</Code>
        <p>There’s a live version of this on <Link className="lnk" href="/">the front page</Link>.</p>
      </Part>

      <Part title="When something’s wrong">
        <Table rows={[
          ["Cannot find module ‘@/lib/utils’", "The @/* alias is missing from tsconfig.json."],
          ["It shows up without styles", "Tailwind isn’t scanning components/reactomega. Add the folder to its content."],
          ["A material is a flat gradient", "The browser has no WebGL2. That’s the fallback."],
          ["Nothing moves", "Reduced motion is on in the system settings, or the parent has no height."],
        ]} />
      </Part>
    </main>
  );
}

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { Classic } from "@/components/site/classic";
import { Code } from "@/components/site/copy";
import { gut } from "@/components/site/gut";
import { Stage } from "@/components/site/stage";
import { ALL, CATEGORIES, CURRENT, REPO, itemUrl } from "@/lib/site";

type Params = { params: Promise<{ name: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => ALL.map((c) => ({ name: c.name }));
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { name } = await params;
  const { title, description } = ALL.find((x) => x.name === name)!;
  return { title, description };
}

const H = ({ children }: { children: React.ReactNode }) => <h2 className="text-[24px] font-bold tracking-[-0.01em]">{children}</h2>;

export default async function Page({ params }: Params) {
  const { name } = await params;
  const c = ALL.find((x) => x.name === name)!;
  const classic = c.shelf === "classic";
  const source = readFileSync(join(process.cwd(), "components/reactomega", `${name}.tsx`), "utf8");
  const near = CURRENT.filter((x) => x.category === c.category && x.name !== name);
  const material = c.category === "shader";
  return (
    <main>
      <div className={`${gut} grid gap-x-14 gap-y-3 pb-9 pt-8 lg:grid-cols-2`}>
        <h1 className="wide text-[clamp(38px,5vw,76px)]">{c.title}</h1>
        <p className="max-w-[38em] self-end">{c.description}</p>
      </div>
      <h2 className="sr-only">Example</h2>
      {classic ? (
        <div className={gut}><p className="mb-5 max-w-[42em]">This one is kept so older projects keep working. For new work, look at <Link className="lnk" href="/components">the current components</Link> first.</p><Classic name={name} big /></div>
      ) : material ? (
        <Stage name={name} className="h-[420px] overflow-hidden lg:h-[620px]" />
      ) : (
        <div className="border-y border-[var(--ro-line)] py-5"><Stage name={name} className={`mx-auto ${name === "data-table" ? "h-[480px]" : "h-[420px]"} max-w-[1000px] px-5 sm:h-[520px]`} /></div>
      )}

      <div className={`${gut} grid gap-x-14 gap-y-14 pt-14 lg:grid-cols-2`}>
        <section className="grid min-w-0 content-start gap-4 [&>*]:min-w-0">
          <H>Install it</H>
          <Code>{`npx -y github:Edwson/ReactOmega add ${name}`}</Code>
          <p>Or with shadcn:</p>
          <Code>{`npx shadcn@latest add ${itemUrl(name)}`}</Code>
          <p>If your AI agent has the <Link className="lnk" href="/how-to-use">ReactOmega server</Link>, just ask for “{c.title.toLowerCase()}”.</p>
        </section>
        <section className="grid min-w-0 content-start gap-4 [&>*]:min-w-0">
          <H>{c.keyboard ? "Keyboard" : "Motion"}</H>
          {c.keyboard ? <p className="max-w-[38em]">{c.keyboard.replace(/([^.])$/, "$1.")}</p> : null}
          <p className="max-w-[38em]">{material ? "It pauses off screen. With reduced motion turned on, it draws one frame and stops. Without WebGL2 you get a gradient in the same colours." : "If someone has reduced motion turned on, it still does its job without the movement."}</p>
        </section>
      </div>

      {c.props.length ? (
        <section className={`${gut} pt-16`}>
          <H>Props</H>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-[16px]">
              <thead><tr className="border-b border-[var(--ro-fg)]">{["Name", "Type", "Default", "What it does"].map((t) => <th key={t} scope="col" className="py-2.5 pr-6 font-semibold">{t}</th>)}</tr></thead>
              <tbody>
                {c.props.map((p) => (
                  <tr key={p.name} className="border-b border-[var(--ro-line)] align-top">
                    <th scope="row" className="py-3 pr-6 font-semibold">{p.name}</th>
                    <td className="max-w-[300px] break-words py-3 pr-6 font-mono text-[14px]">{p.type}</td>
                    <td className="py-3 pr-6 font-mono text-[14px]">{p.required ? <span className="font-sans text-[16px]">Required</span> : p.default}</td>
                    <td className="py-3">{p.doc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className={`${gut} pt-16`}>
        <details>
          <summary className="cursor-pointer text-[24px] font-bold tracking-[-0.01em]">Source, {source.trim().split("\n").length} lines</summary>
          <div className="mt-5"><Code max={640}>{source}</Code></div>
          <p className="mt-4"><a className="lnk" href={`${REPO}/blob/main/registry/reactomega/ui/${name}.tsx`}>Open it on GitHub</a></p>
        </details>
      </section>

      {!classic && near.length ? (
        <nav aria-label="Related components" className={`${gut} pt-16`}>
          <H>More in {CATEGORIES[c.category].toLowerCase()}</H>
          <p className="mt-4 flex flex-wrap gap-x-7 gap-y-1 text-[18px]">{near.map((x) => <Link key={x.name} className="lnk py-1.5" href={`/components/${x.name}`}>{x.title}</Link>)}</p>
        </nav>
      ) : null}
    </main>
  );
}

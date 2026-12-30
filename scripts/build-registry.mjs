#!/usr/bin/env node
/**
 * build-registry.mjs — generate the ReactOmega registry from source.
 *
 * Single source of truth: registry/meta.json + the component files. This emits
 *   - public/r/<name>.json   shadcn-compatible registry items (with inlined content)
 *   - registry.json          the browsable index (also a shadcn registry)
 *   - llms.txt               a token-efficient guide AI agents read directly
 *
 * Deterministic: stable key order, no timestamps — so CI can `git diff --exit-code`.
 * Run: node scripts/build-registry.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const meta = JSON.parse(read("registry/meta.json"));
const VERSION = meta.version;

// Where registryDependencies point + where the CLI/shadcn fetch items from.
const BASE =
  process.env.REACTOMEGA_REGISTRY_BASE ||
  "https://cdn.jsdelivr.net/gh/Edwson/ReactOmega@main/public/r";

const HOMEPAGE = "https://github.com/Edwson/ReactOmega";
const COMPONENT_TARGET = (name) => `components/reactomega/${name}.tsx`;

// ----- collect primitives (utils, hook) -----
const primitiveItems = {};
for (const [name, p] of Object.entries(meta.primitives)) {
  primitiveItems[name] = {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name,
    type: p.type,
    title: p.title,
    description: p.description,
    dependencies: p.dependencies,
    registryDependencies: p.uses.map((u) => `${BASE}/${u}.json`),
    files: [{ path: p.target, type: p.type, target: p.target, content: read(p.source) }],
  };
}

// ----- collect components -----
const componentItems = {};
for (const [name, c] of Object.entries(meta.components)) {
  const source = read(`registry/reactomega/ui/${name}.tsx`);
  componentItems[name] = {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name,
    type: "registry:component",
    title: c.title,
    description: c.description,
    dependencies: c.dependencies,
    registryDependencies: c.uses.map((u) => `${BASE}/${u}.json`),
    files: [
      {
        path: COMPONENT_TARGET(name),
        type: "registry:component",
        target: COMPONENT_TARGET(name),
        content: source,
      },
    ],
    meta: { category: c.category, shelf: c.shelf || "current", tags: c.tags },
  };
}

// ----- write per-item JSON -----
mkdirSync(join(root, "public/r"), { recursive: true });
const allItems = { ...primitiveItems, ...componentItems };
for (const [name, item] of Object.entries(allItems)) {
  writeFileSync(join(root, `public/r/${name}.json`), JSON.stringify(item, null, 2) + "\n");
}

// ----- registry index (lightweight, no inlined content) -----
const indexItem = (name, item, c) => ({
  name,
  type: item.type,
  title: item.title,
  description: item.description,
  ...(c ? { category: c.category, shelf: c.shelf || "current", tags: c.tags } : {}),
  dependencies: item.dependencies,
  registryDependencies: item.registryDependencies,
  files: item.files.map((f) => ({ path: f.path, type: f.type, target: f.target })),
});

const registry = {
  $schema: "https://ui.shadcn.com/schema/registry.json",
  name: "reactomega",
  version: VERSION,
  homepage: HOMEPAGE,
  base: BASE,
  items: [
    ...Object.keys(meta.primitives).map((n) => indexItem(n, primitiveItems[n], null)),
    ...Object.keys(meta.components).map((n) => indexItem(n, componentItems[n], meta.components[n])),
  ],
};
writeFileSync(join(root, "registry.json"), JSON.stringify(registry, null, 2) + "\n");

// ----- web/lib/catalog.json: what the site knows about each component -----
// Props come from meta.json when they are written there, otherwise from the
// TypeScript interface and its JSDoc. test-registry.mjs checks that every prop
// named in meta.json exists in the source.
function propsOf(src, name) {
  const pascal = name.split("-").map((p) => p[0].toUpperCase() + p.slice(1)).join("");
  const start = src.search(new RegExp(`export (?:interface|type) ${pascal}Props\\b`));
  if (start < 0) return [];
  const open = src.indexOf("{", start);
  let depth = 0, end = open;
  for (; end < src.length; end++) {
    if (src[end] === "{") depth++;
    if (src[end] === "}" && --depth === 0) break;
  }
  const body = src.slice(open + 1, end);
  const out = [];
  const re = /(?:\/\*\*([\s\S]*?)\*\/\s*)?^ {2}(?:readonly )?(["\w-]+)(\?)?:\s*([\s\S]*?);\s*$/gm;
  for (let m; (m = re.exec(body)); ) {
    const doc = (m[1] || "").replace(/^\s*\* ?/gm, "").replace(/\s+/g, " ").trim();
    const def = /@default\s+(.+?)\s*$/.exec(doc);
    out.push({
      name: m[2].replace(/"/g, ""),
      required: !m[3],
      type: m[4].replace(/\s+/g, " ").trim(),
      default: def ? def[1].replace(/`/g, "") : "",
      doc: doc.replace(/@default\s+.+$/, "").replace(/`/g, "").trim(),
    });
  }
  return out;
}
const catalog = {
  version: VERSION,
  categories: meta.categories,
  components: Object.entries(meta.components).map(([name, c]) => ({
    name,
    title: c.title,
    category: c.category,
    shelf: c.shelf || "current",
    description: c.description,
    keyboard: c.keyboard || "",
    uses: c.uses,
    props: c.props || propsOf(read(`registry/reactomega/ui/${name}.tsx`), name),
  })),
};
writeFileSync(join(root, "web/lib/catalog.json"), JSON.stringify(catalog, null, 1) + "\n");

// ----- llms.txt -----
const all = Object.entries(meta.components);
const current = all.filter(([, c]) => c.shelf !== "classic");
const classic = all.filter(([, c]) => c.shelf === "classic");
const lines = [];
lines.push("# ReactOmega");
lines.push("");
lines.push(`> React components you copy into your project and own: controls, feedback, data, type, objects and WebGL materials. v${VERSION}. Install one with the ReactOmega CLI, shadcn or an MCP server. Source of truth: /registry.json.`);
lines.push("");
lines.push("## Install a component");
lines.push("```");
lines.push("npx -y github:Edwson/ReactOmega add <name>            # the ReactOmega CLI");
lines.push(`npx shadcn@latest add ${BASE}/<name>.json   # shadcn`);
lines.push("```");
lines.push("Each component is one file. It needs React 18 or 19, Tailwind CSS 3 or 4, the @/* path alias and a small cn() helper that is installed with it. Every component respects prefers-reduced-motion.");
lines.push("");
lines.push("Colours come from CSS variables with built-in light defaults: --ro-bg, --ro-surface, --ro-sunken, --ro-fg, --ro-muted, --ro-line, --ro-accent, --ro-accent-fg, --ro-good, --ro-bad, --ro-radius. Set them on :root to match your product.");
lines.push("");
for (const [cat, label] of Object.entries(meta.categories)) {
  const inCat = current.filter(([, c]) => c.category === cat);
  if (!inCat.length) continue;
  lines.push(`## ${label}`);
  for (const [n, c] of inCat) lines.push(`- \`${n}\`: ${c.description}`);
  lines.push("");
}
lines.push("## Classic");
lines.push("Kept so existing installs and links keep working. For new work, prefer the components above.");
for (const [n, c] of classic) lines.push(`- \`${n}\`: ${c.description}`);
lines.push("");
lines.push("## Primitives (added automatically as dependencies)");
for (const [n, p] of Object.entries(meta.primitives)) lines.push(`- \`${n}\`: ${p.description}`);
lines.push("");
lines.push("## Machine-readable files and MCP");
lines.push(`- Registry index: [/registry.json](registry.json), with dependencies and file targets.`);
lines.push(`- One component with its source: ${BASE}/<name>.json`);
lines.push(`- MCP server: \`npx -y github:Edwson/ReactOmega reactomega-mcp\`. Tools: list_components, get_component, add_component.`);
lines.push("");
lines.push("MIT © Ed Chen (https://edwson.com).");
writeFileSync(join(root, "llms.txt"), lines.join("\n") + "\n");

const counts = {
  components: Object.keys(meta.components).length,
  primitives: Object.keys(meta.primitives).length,
};
console.log(`registry built: ${counts.components} components + ${counts.primitives} primitives → public/r/*.json, registry.json, llms.txt`);

# Getting started

You need React 18 or 19, TypeScript and Tailwind CSS 3 or 4.

## 1. Add a component

```bash
npx -y github:Edwson/ReactOmega add date-range toast
```

The files land in `components/reactomega/`, with `lib/utils.ts` and `hooks/use-prefers-reduced-motion.ts` next to them. Materials also bring `hooks/use-shader.ts`.

To look around first:

```bash
npx -y github:Edwson/ReactOmega list
npx -y github:Edwson/ReactOmega list --category input
npx -y github:Edwson/ReactOmega add toast --dry
```

## 2. Install the two packages

```bash
npm install clsx tailwind-merge
```

## 3. Check the `@/*` alias

`create-next-app` sets it up. Otherwise, in `tsconfig.json`:

```jsonc
{ "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["./*"] } } }
```

## 4. Use it

```tsx
import { DateRange } from "@/components/reactomega/date-range";

export function Booking() {
  return <DateRange name="stay" min={2} />;
}
```

## 5. Match your colours

```css
:root {
  --ro-accent: #0b5d3b;
  --ro-radius: 6px;
}
```

The others are `--ro-bg`, `--ro-surface`, `--ro-sunken`, `--ro-fg`, `--ro-muted`, `--ro-line`, `--ro-accent-fg`, `--ro-good` and `--ro-bad`.

## If something is wrong

| What you see | Why |
| --- | --- |
| `Cannot find module '@/lib/utils'` | The `@/*` alias is missing. |
| It shows up without styles | Tailwind isn't scanning `components/reactomega`. |
| A material is a flat gradient | The browser has no WebGL2. That is the fallback. |
| Nothing moves | Reduced motion is on, or the parent has no height. |

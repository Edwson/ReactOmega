# ReactOmega

36 React components you copy into your project and own: controls, feedback, data, type, objects and WebGL materials.

**See them work: https://edwson.github.io/ReactOmega/**

Each component is one file. It needs React 18 or 19, Tailwind CSS 3 or 4, and two small packages for class names. There is no animation library and no 3D library behind any of them.

## Install one

With the command line:

```bash
npx -y github:Edwson/ReactOmega add date-range
```

With shadcn:

```bash
npx shadcn@latest add https://cdn.jsdelivr.net/gh/Edwson/ReactOmega@main/public/r/date-range.json
```

With an AI agent, add this server to Claude Code, Claude Desktop or Cursor, then ask for what you need:

```json
{ "mcpServers": { "reactomega": { "command": "npx", "args": ["-y", "github:Edwson/ReactOmega", "reactomega-mcp"] } } }
```

[Getting started](GETTING_STARTED.md) covers the `@/*` alias, theming and what to do when something doesn't show up.

## What every component does

- Works from the keyboard where there is something to operate. Each page on the site lists the keys.
- Respects `prefers-reduced-motion`. Materials draw one still frame and stop.
- Takes its colours and corners from CSS variables (`--ro-accent`, `--ro-radius` and nine more), with light defaults built in.

## Components

### Input

- `command-menu`: Find anything and do it from the keyboard: fuzzy search with marked letters, nested pages, recent items, slow results without jumping, and an empty state that offers a next step.
- `date-range`: Two dates by pointer, keyboard or typing.
- `combobox`: Searchable select for one value or several.
- `range-slider`: One or two thumbs, with the shape of the data behind the track, ticks, snapping, value bubbles that never overlap and linked number fields.
- `segmented`: A switch between a few choices.
- `otp-input`: Boxes for a one-time code that act like a single field.
- `file-drop`: An upload field that states its rules first.

### Feedback

- `toast`: Short messages that pile up neatly in a corner and leave when they’ve been read.
- `sheet`: A bottom sheet on phones that becomes a side panel on wide screens.
- `hold-button`: Press and hold for something that is hard to take back.

### Data

- `number-flow`: A number whose digits roll one by one to a new value.
- `data-table`: A typed table with sorting, column resizing, a sticky header and first column, row selection with a bulk bar, expandable rows, and loading, empty and error states.
- `line-chart`: A time series you read by moving over it.
- `image-compare`: Two versions of a picture and a divider to pull across them.

### Type

- `split-text`: A headline that rises into place from behind each line.
- `text-reveal`: A passage that darkens word by word in step with scrolling, one line of travel for one line of text.
- `variable-proximity`: Letters gain weight near the pointer while the line keeps its exact length.

### Objects

- `cloth`: A hemmed piece of linen pinned to the wall.
- `water-ripple`: Shallow water over tiles, stone or your own picture.
- `newtons-cradle`: Ray-traced steel balls on thin wires over a walnut base.
- `dial`: A machined knob with a printed scale.
- `tilt-card`: A printed card with real tooth, thickness and foil.
- `circular-gallery`: Prints standing on a turntable.
- `dock`: A row of icons that swells under the pointer.

### Materials

- `liquid-metal`: A molten chrome surface that flows, catches light and dents away from the pointer.
- `thin-film`: Iridescent soap-film sheen computed from real thin-film interference: phase is evaluated at three representative RGB wavelengths over a wobbling thickness field, so the fringe order is physical rather than a hue rotation.
- `caustics`: Underwater light caustics: a coordinate folded back on itself several times, each pass accumulating reciprocal distance, then gamma-crushed so only the focus filaments survive.
- `halftone-gradient`: A drifting multi-stop gradient rendered through a print screen — either angled per-channel dots with radius proportional to the square root of tone, or a computed 4x4 ordered Bayer matrix.
- `volumetric-rays`: God rays from a pointer-driven light source, integrated the classic way: march back toward the light sampling a drifting haze field and attenuating each step, with decay normalised by sample count so quality and brightness stay independent.
- `curl-flow`: Silk-like flowing bands from a curl-noise field.
- `refracted-glass`: A thick bevelled glass panel over a procedural backdrop.
- `brushed-metal`: Machined metal, still and precise — the opposite register to liquid-metal's flow.
- `moire-weave`: Two rigid lattices at a small relative angle, beating against each other at their true difference frequency.
- `velvet-sheen`: Soft fabric: an Ashikhmin velvet lobe gated by an inverted Fresnel, so the cloth is brightest at grazing angles and dark facing the viewer.
- `translucent-wax`: Light travelling through a solid rather than off it: a back-lit slab of banded stone.
- `diffraction-grating`: The optics behind a CD surface: the grating equation places spectral orders by solving d·sinθ = mλ for wavelength per order, giving sharp rainbow lines rather than broad fringes.

### Classic

Version 2 kept 36 older components so nothing that uses them breaks. They still install by name. They are on [their own page](https://edwson.github.io/ReactOmega/classic/), and `list --all` shows them.

## For AI tools

- [`registry.json`](registry.json): every component with its dependencies and file targets.
- [`public/r/<name>.json`](public/r): one component with its source, in shadcn's format.
- [`llms.txt`](llms.txt): a short guide in plain text.
- [`mcp/`](mcp): the MCP server, with `list_components`, `get_component` and `add_component`.

All of them are generated from `registry/meta.json` and the component files by `scripts/build-registry.mjs`. CI fails if they are out of date.

## Work on it

```bash
node scripts/build-registry.mjs     # regenerate the registry, llms.txt and the site catalogue
node scripts/test-registry.mjs      # check it
node mcp/test-mcp.mjs               # test the MCP server (run npm install first)
cd web && npm install && npm run dev
```

To add a component, write `registry/reactomega/ui/<name>.tsx`, copy it to `web/components/reactomega/`, describe it in `registry/meta.json` and add a demo in `web/components/site/v2/`.

## Not tested yet

Checked in desktop Chrome, at phone and desktop sizes. Not yet on real phones, in Safari or Firefox, or with a screen reader running.

MIT © [Ed Chen](https://edwson.com)

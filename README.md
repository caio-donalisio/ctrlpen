# CtrlPen

Press Ctrl+P, get pen on paper. CtrlPen adds your pen plotter to the Windows print dialog: print
from Word, a browser, or any other app, and the page is drawn in ink.

- **Print from any Windows app.** The [print helper](print-helper/README.md) turns each page into
  pen strokes, keeps the layout, and opens it in the app, ready to plot. Text becomes single
  lines and photos become hatching.
- **Several plotters.** Each one is its own printer in Windows, with its own
  [machine profile](docs/machines.md).
- **Automatic plotting**, if you want it: a countdown starts the plot, and you are asked for a new
  sheet between pages.
- **Made for real paper.** Trace the outline of the sheet with the pen raised to check its
  position, see where the pen is while it draws, pause, and resume a plot that was cut short.
- **Draw your own pages.** Text, shapes, freehand, SVG and DXF files, and photos in
  ten line styles, with hatch fills and effects.

Plots live over USB on GRBL 0.9 or 1.1 and AxiDraw-style machines, in Edge or Chrome. For anything
else, download the G-code. Your documents stay on your computer.

So far, printing has been tried on one real plotter, an AX4 with GRBL 0.9.

## Install

You need Windows, [uv](https://docs.astral.sh/uv/), Node.js, and Rust with the
`wasm32-unknown-unknown` target and `wasm-pack`.

```bash
npm install
npm run build
```

Then follow the [print helper's instructions](print-helper/README.md) to add your plotter.

The [docs](docs/) cover [the editor](docs/editor.md), [elements](docs/elements.md),
[effects](docs/effects.md), [plotting](docs/plotting.md), [machines](docs/machines.md), the
[`.kgz` file format](docs/file-format.md), and the [browser API](docs/browser-api.md).

## Development

```bash
npm run dev        # builds the wasm crate, then starts Vite
npm run build:wasm # after a change in crate/
npm test
cargo test --manifest-path crate/Cargo.toml
```

The app is client-only React. The geometry is Rust compiled to WebAssembly (`crate/`). The print
helper is Python and talks to the app only over a local web address and `.kgz` files.

## Credits and license

CtrlPen is a modified version of [Kurvengefahr](https://github.com/tibordp/kurvengefahr) by Tibor
Djurica Potpara, based on commit `2561bb3` and changed since 2026-12-24. The editor, the geometry,
and the plotting pipeline are Kurvengefahr's. CtrlPen adds printing, and leaves out
handwriting synthesis, share links, Logo programs, 3D models, generative patterns, and the Prusa presets.

Licensed under the [GNU GPL v2.0](LICENSE) (GPL-2.0-only), except the
[print helper](print-helper/LICENSE), which is MIT.

# CtrlPen

**Press Ctrl+P, get pen on paper.** CtrlPen turns a pen plotter into a printer for Windows and Linux: print from
Word, a browser, or any other app, and the page is drawn in ink.

![A printed page in CtrlPen: single-line text, flowers and a hatched bar chart, split between four pens](docs/images/editor.png)

<img src="docs/images/print-dialog.png" width="300" align="right" alt="The Windows print dialog with AX4 Plotter chosen as the printer, highlighted in red">

Choose the plotter in the print dialog, like any other printer:

1. Press Ctrl+P in your app and pick the plotter.
2. The page opens in CtrlPen as pen strokes.
3. Check it, put the paper in place, and press **Print**.

<br clear="right">

[Get started](docs/getting-started.md) | [User guide](docs/README.md) |
[Troubleshooting](docs/troubleshooting.md) | [Contributing](CONTRIBUTING.md)

## What it does

- **Prints from any app.** Each plotter appears in the print dialog. Text becomes single pen
  lines, filled areas become hatching, and scanned line drawings such as sheet music are traced.
- **Splits colors between pens.** Choose how many pens to use, and CtrlPen suggests which ones and
  stops for each change.
- **Checks the paper first.** The raised pen traces the edge of the sheet, so you can straighten it
  before any ink goes down.
- **Finds room for magnets.** It suggests where magnets can hold the paper out of the pen's way, and points at each
  place with the pen.
- **Calibrates itself with you.** Four small test drawings on one sheet find the best speed, correct the size,
  measure how thick your pen draws and cut the time it takes to lift.
- **Shows the pen as it draws.** Follow the position and time left, pause, and resume a print that was
  cut short.
- **Handles several pages and plotters.** It asks for a new sheet between pages, and each plotter has
  its own printer and settings.
- **Lets you change the page.** Crop, move, scale, add text, import SVG, DXF and images, and choose the
  fill pattern.

Your documents stay on your computer: everything runs locally, in Edge or Chrome.

| Preview the pen's path | Follow the print |
| --- | --- |
| ![The preview, with a timeline showing how much of the page is drawn](docs/images/preview.png) | ![A print in progress, with a cross at the pen's position](docs/images/printing.png) |

*The screenshots use a simulated plotter.*

## Will it work with my plotter?

| Plotter | How it prints | Tried on a real one? |
| --- | --- | --- |
| GRBL 0.9 or 1.1 (AX4, EleksDraw, 4xiDraw, homemade) | Live over USB, or as a G-code file | Yes: one AX4 with GRBL 0.9 |
| AxiDraw and iDraw (EBB board) | Live over USB | Not with CtrlPen |
| Other G-code machines, such as a 3D printer holding a pen | As a G-code file | Not with CtrlPen |

CtrlPen is young. Stay beside the plotter for the first prints, ready to switch it off. Reports from
other machines are very welcome.

## Quick start

You need Edge or Chrome, and Windows 10 or 11 or a Linux desktop that prints with CUPS, as most do.

**On Linux**, which is new and has not been tried with a real plotter yet, see
[Install on Linux](docs/linux.md). **On Windows:**

1. Download **CtrlPen-Setup** from the [releases page](https://github.com/caio-donalisio/ctrlpen/releases).
2. Open it. It isn't signed, so Windows warns you first: choose **More info**, then **Run anyway**. There is also
   a [ZIP with a readable script](docs/getting-started.md#install-from-the-zip).

Setup also gets [uv](https://docs.astral.sh/uv/), a free tool the print helper runs on, if you don't have it. It
asks for your plotter's name and type, and Windows asks for administrator approval to
add the printer. Then print something to it: the page opens in CtrlPen, a tab in your browser, and nothing
moves until you press **Print**. To open CtrlPen without printing, find it in the Start menu.

[Getting started](docs/getting-started.md) goes through it step by step, up to the first drawing.

## How it works

```mermaid
flowchart LR
  A[Any app] -->|Ctrl+P| B[Printer on your computer]
  B -->|PDF| C[Print helper]
  C -->|pen strokes| D[CtrlPen in the browser]
  D -->|USB| E[Plotter]
```

| Folder | What is in it |
| --- | --- |
| `src/` | The app: React and TypeScript |
| `crate/` | The geometry: Rust compiled to WebAssembly |
| `print-helper/` | The printer and PDF conversion: Python, with PowerShell for Windows and shell scripts for Linux |
| `docs/` | The user guide |

## Development

```bash
npm run dev         # builds the geometry, then starts the app
npm run build:wasm  # after a change in crate/
npm test
cargo test --manifest-path crate/Cargo.toml
cd print-helper && uv run pytest
```

See [Contributing](CONTRIBUTING.md) before you open a pull request.

## Credits and license

CtrlPen is a modified version of [Kurvengefahr](https://github.com/tibordp/kurvengefahr) by Tibor
Djurica Potpara, based on commit `2561bb3` and changed since 2026-12-24. The editor, the geometry,
and the plotting pipeline are Kurvengefahr's. CtrlPen adds printing, and leaves out
handwriting synthesis, share links, Logo programs, 3D models, generative patterns, and the Prusa presets.

Licensed under the [GNU GPL v2.0](LICENSE) (GPL-2.0-only), except the
[print helper](print-helper/LICENSE), which is MIT. The outline fonts are
[DejaVu](crate/fonts/LICENSE-DejaVu.txt), and the single-line fonts are the Hershey fonts.

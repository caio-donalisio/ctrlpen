# Print helper

Adds a printer to Windows or Linux for each pen plotter. This page is about Windows; for Linux, see
[Install on Linux](../docs/linux.md). Print to it from any app, and the page opens in
CtrlPen as strokes, ready to check and plot. Nothing is plotted until you press Print.

It is a separate program from the app and is licensed under the [MIT license](LICENSE).

## Install

For the whole setup, step by step, see [Getting started](../docs/getting-started.md).

You need Windows 10 or 11, and Edge or Chrome. The installer offers to install
[uv](https://docs.astral.sh/uv/) if it is missing. From the
[downloads](https://github.com/caio-donalisio/ctrlpen/releases), open the setup file, or run `Install.cmd` from
the ZIP. From the source, build the
app with `npm run build`, then in PowerShell, from the `windows` folder:

    powershell -ExecutionPolicy Bypass -File .\install.ps1

It asks for your plotter's name and preset, and Windows asks for administrator approval to add the
printer. It also adds CtrlPen to the Start menu. The helper starts with Windows and only accepts connections from your own computer. Run
the installer again to update. To remove everything, use Windows' list of installed apps or, after installing without
the setup file, run `uninstall.ps1` in
`%LOCALAPPDATA%\PenPrinter\windows`.

## Print without a click

In the app's side panel, turn on **Print automatically**. A print then opens, connects and
starts after a countdown with **Cancel** and **Now** buttons. Set the countdown to 0 to start at
once. The plotter can't tell whether paper is there, so leave a sheet in place and the pen on its
starting corner.

It doesn't start by itself if the plotter can't be reached or is already plotting, if the page is
too large, or if something on the page couldn't be converted. Connect once with **Connect
plotter...** first, so the browser knows the port.

## More than one plotter

    .\add-plotter.ps1 -Id studio -Name 'Studio Plotter' -Preset axidraw-v3
    .\remove-plotter.ps1 -Id studio

Each plotter is its own printer. Its pages open with the machine profile you saved under the same
name or, until you save one, with the preset. The printer starts on A4; add `-Paper Letter`,
`-Paper A3`, or `-Paper A5` for another size.

Two plotters with the same USB chip look alike in the browser's port list, so check that you pick
the right one.

## What to expect

- Text from apps that print real text, such as Word, uses a single-line font at the original size.
- Browsers print letters as shapes. Those are drawn along the middle of each letter.
- Colors are kept, so the app can split a page between several pens. Photos are drawn with one pen.
- Scanned line drawings, such as sheet music, are traced: lines become single pen lines. Scans with
  photos or shading in them are drawn as photos.
- Photos and solid areas are hatched. Fills thicker than 1.5 mm count as solid.
- White text and characters the font lacks are left out, and the app says so.
- A new print opens in the tab you already have. If the plotter is busy, it waits for it to finish.
- Move between pages with the arrows in the toolbar. When a page is finished, the app asks for a new sheet and goes
  on with the next one.

If a print doesn't open, look in `%LOCALAPPDATA%\PenPrinter\helper.log`. Converted prints are deleted
after 7 days.

# Getting started

From nothing to the first drawing. You need a pen plotter with a USB cable, a Windows 10 or 11
computer, and Edge or Chrome.

## Before you begin

- **What kind of plotter is it?** If it came with, or works with, Candle, LaserGRBL or Universal Gcode Sender,
  it is a GRBL plotter. If it works with the AxiDraw software, choose the AxiDraw preset. This guide follows a
  GRBL plotter.
- **Pen:** a 0.3 mm fineliner is a good first pen. Gel pens and ballpoints work too, with less even lines.
- **Paper:** ordinary A4 printer paper is fine. Have tape ready to hold it flat.
- **Time:** drawing is much slower than printing. A few lines of text take minutes, and a full page can take half an hour
  or more. The time is shown beside the Print button.

## 1. Download

1. Get the newest `ctrlpen-...zip` from the
   [releases page](https://github.com/caio-donalisio/ctrlpen/releases).
2. Unzip it: right-click the file and choose **Extract All**.

To be sure of what you got, you can [check the download](#check-the-download) first.

## 2. Install

Open the unzipped folder and double-click **Install.cmd**. CtrlPen isn't signed, so Windows may warn that
it comes from an unknown publisher. The installer is a plain script: open
`print-helper\windows\install.ps1` in Notepad to see what it does.

If you don't have [uv](https://docs.astral.sh/uv/), a free tool that runs the print helper, the installer offers to
get it with winget, Microsoft's own installer. Press Enter to accept.

Then it asks two things:

- **Name**: what the print dialog will show, such as `AX4 Plotter`.
- **Machine preset**: the type of plotter.

| Preset | For |
| --- | --- |
| `ax4` | AX4 |
| `4xidraw` | 4xiDraw |
| `eleksdraw` | EleksDraw |
| `grbl-plotter` | Any other GRBL plotter |
| `axidraw-v3` | AxiDraw V3 and compatible |

Windows then asks for administrator approval, only to add the printer. The print helper starts with
Windows from now on.

## 3. Print a page

Start small, with a few words in large letters. Open any document, press Ctrl+P, choose your plotter, and print. After a few seconds the page opens in
CtrlPen, which is a browser tab: in Edge, or in Chrome if you don't have Edge. Nothing moves yet.

<img src="images/print-dialog.png" width="300" alt="The Windows print dialog with AX4 Plotter chosen as the printer, highlighted in red">

### Open CtrlPen yourself

CtrlPen runs in your browser, from your own computer, and works without internet. Every print opens it, or uses
the tab that is already open. To open it without printing, choose **CtrlPen** in the Start menu.

You can also go to **http://127.0.0.1:8737**. Use this exact address in the same browser that your prints open in,
because your pages and settings are kept there. If it doesn't open, see
[Nothing opens after I print](troubleshooting.md#nothing-opens-after-i-print).

### Read the page upright

An A4 page is turned to fit the plotter. Click the small page icon with a green arrow, beside the zoom,
to read it upright. This changes only the view.

## 4. Connect

Close any other program that uses the plotter, such as Candle. In the side panel, press **Connect
plotter...** and pick the port. It is often listed as "USB Serial". A green dot and the
firmware's name appear when it works. If no port is listed, see
[The plotter doesn't connect](troubleshooting.md#the-plotter-doesnt-connect).

## 5. Test the pen

Open **Plotter settings...** and use the pen test to raise and lower the pen. If it moves the wrong way
or not far enough, change **Up** and **Down** and test again. Then clamp the pen so that it is clear of the
paper when up, and touches it when down.

![Plotter settings, with bed size, speeds and pen heights](images/settings.png)

Check that **Bed W** and **Bed H** match how far your plotter can really travel. They are what stops a
drawing from running into the frame.

## 6. Place the paper

For an AxiDraw, push the carriage to its home corner, put the paper's corner with the black dot under the pen,
and go on to step 7.

Most small GRBL plotters can't find out where the pen is, so you show them:

1. Tape the sheet down, square to the plotter.
2. Move the pen by hand to just above the paper's starting corner, the one with the black dot on the
   screen.
3. Press **Set corner**.
4. Press **Trace paper outline**. The raised pen goes around the edge of the sheet and comes back.

![The question asked before the outline is traced, saying how far the pen will go](images/outline.png)

If the pen doesn't follow the edge, straighten the sheet and trace again.

## 7. Print

Press **Print**, and stay beside the plotter the first time. You can pause or stop from the bar at the
bottom. If anything sounds or looks wrong, press the stop button, or switch the plotter off. After the last line of a page, CtrlPen asks for a new sheet if there are more.

![A print in progress](images/printing.png)

## Next

- [Calibrate the plotter](plotting.md#calibrate-grbl), for its best speed and true sizes
- [Get better lines](troubleshooting.md#the-lines-are-not-sharp)
- [Print in several colors](plotting.md#pens-and-pressure)
- [Print without a click, and add more plotters](../print-helper/README.md)
- [Update or remove CtrlPen](../print-helper/README.md#install)

## Check the download

GitHub builds each release from the public source code and signs a record of it. With the
[GitHub CLI](https://cli.github.com/) installed, run this in the folder with the ZIP, using its real name:

```powershell
gh attestation verify .\ctrlpen-0.1.0-beta.3.zip --repo caio-donalisio/ctrlpen
```

It confirms where the file was built, not that the program is free of bugs.

## Build it yourself

Instead of downloading, you can build CtrlPen from the source. Install the tools in PowerShell:

```powershell
winget install -e --id Git.Git
winget install -e --id OpenJS.NodeJS.LTS
winget install -e --id Rustlang.Rustup
winget install -e --id astral-sh.uv
```

Rust on Windows also needs Microsoft's C++ Build Tools. If you don't have them, get them from
[Microsoft](https://visualstudio.microsoft.com/visual-cpp-build-tools/) and choose **Desktop
development with C++**. Then open a new PowerShell window and run:

```powershell
rustup target add wasm32-unknown-unknown
npm install -g wasm-pack
```

Do you use WSL? You can build there instead, and run only the installer from Windows. That is how
CtrlPen is developed; building directly on Windows has not been tried yet.

Then build and install:

```powershell
git clone https://github.com/caio-donalisio/ctrlpen.git
cd ctrlpen
npm install
npm run build
powershell -ExecutionPolicy Bypass -File .\print-helper\windows\install.ps1
```

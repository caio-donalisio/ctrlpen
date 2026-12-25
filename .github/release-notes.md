Turns a pen plotter into a printer for Windows and Linux: press Ctrl+P in any app and the page is drawn in ink.

**Early version.** So far it has been tried on one real plotter, an AX4 with GRBL 0.9. Stay beside the plotter for the first prints.

## Install on Windows

1. Download the **CtrlPen-Setup** file below and open it.
2. It isn't signed, so Windows warns you first. If you trust it, choose **More info**, then **Run anyway**.
3. Choose your plotter and a name for the printer.

It also gets [uv](https://docs.astral.sh/uv/), which the print helper needs, if you don't have it. If you'd rather not run an unsigned program, the ZIP has the same files with an installer script that you can read first.

## Install on Linux

New, and not tried with a real plotter yet. Unpack the `-linux.tar.gz` file and run `./install.sh` in a terminal. [More about Linux](https://github.com/caio-donalisio/ctrlpen/blob/main/docs/linux.md)

[Getting started](https://github.com/caio-donalisio/ctrlpen/blob/main/docs/getting-started.md) has the whole setup, and shows how to check that a file was built by GitHub from this source code.

# Install on Linux

This is new. It is tested automatically on Ubuntu, but it has not been tried with a real plotter yet, so stay beside
yours. [Reports](https://github.com/caio-donalisio/ctrlpen/issues) are very welcome.

You need a desktop that prints with CUPS, as most do, and Chrome, Edge or Chromium. Firefox can show the app but
may not reach the plotter.

## Install

1. Get the newest `ctrlpen-...-linux.tar.gz` from the
   [releases page](https://github.com/caio-donalisio/ctrlpen/releases).
2. Unpack it, open a terminal in the folder, and run:

   ```sh
   ./install.sh
   ```

3. Answer its questions: a name for the printer, and the [type of plotter](getting-started.md#install-from-the-zip).

It installs for your user only. If you don't have [uv](https://docs.astral.sh/uv/), a free tool that runs the print
helper, it offers to download it. It asks for your password only if your user may not add printers.

Then go on with [step 3 of Getting started](getting-started.md#3-print-a-page). In the print dialog, spaces in
the name appear as underscores: `AX4_Plotter`.

## Let the browser use the USB port

On most systems your user must be in a group before programs can open the port. The installer tells you if so. On
Ubuntu, Debian and Fedora:

```sh
sudo usermod -aG dialout $USER
```

On Arch the group is `uucp`. Log out and in again afterwards.

A browser installed as a Snap or Flatpak may not see the port even then. Use the package from the browser's own website
instead.

## Manage it

| Command | Does |
| --- | --- |
| `ctrlpen` | Opens the app. It is also in the applications menu |
| `ctrlpen add --name 'Studio Plotter' --preset axidraw-v3` | Adds another plotter. `--paper Letter` starts it on another size |
| `ctrlpen remove --name 'Studio Plotter'` | Removes one |
| `ctrlpen list` | Shows the plotters |
| `ctrlpen stop`, `ctrlpen start` | Stops or starts the print helper |
| `ctrlpen uninstall` | Removes CtrlPen and its printers |

If the command isn't found, use `~/.local/share/ctrlpen/ctrlpen`. To update, run `./install.sh` from a newer download.

## How it prints

CtrlPen acts as a network printer that only your own computer can reach, at 127.0.0.1, so there is no driver.
CUPS sends each page there as a PDF. The print helper starts when you log in. Prints made while it isn't running wait
in the queue.

Only the user who installed it can print to it. Still, on a computer that you share with people you don't trust, don't
use it for private documents: while your print helper isn't running, another user's program could take its place
and receive what is waiting.

If nothing opens after you print, look in `~/.local/share/ctrlpen/helper.log`, and check that `lpstat -t` shows the
printer as enabled.

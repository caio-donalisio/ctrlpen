# Troubleshooting

## Nothing opens after I print

Look in `%LOCALAPPDATA%\PenPrinter\helper.log` (on Linux, `~/.local/share/ctrlpen/helper.log`). If the print helper isn't running, choose **CtrlPen**
in the Start menu, which starts it, or run the installer again.

## The plotter doesn't connect

- Close other programs that use it, such as Candle. Only one can hold the port.
- Use Edge or Chrome. Other browsers may not be able to reach USB serial devices.
- If the port isn't listed, try another cable: some only carry power. Cheap boards may need a CH340
  driver: search for "CH340 driver" on your plotter maker's website.

## The drawing starts in the wrong place, or hits the frame

The plotter counts from where the pen was when the job started. Put the pen on the starting corner,
press **Set corner**, and trace the outline before printing. Do it again after switching the plotter off
or moving the pen by hand. Check **Bed W** and **Bed H** in Plotter settings too.

## The print stops in the middle

CtrlPen says why it stopped. The usual causes:

- **"The plotter restarted by itself"**: its power dipped, often when the pen motor moves. Use the plotter's
  own power supply, not only USB, and check that its plug sits firmly. Keep the USB cable away from the motors.
- **"Data was lost" or "stopped answering"**: try a short, good USB cable, plugged into the computer
  and not into a hub.
- **"Disconnected"**: the cable came loose, or the computer went to sleep.

To go on, leave the sheet where it is. Move the pen back to the paper's starting corner with the plotter
switched off, switch it on, connect, press **Set corner**, and then **Resume**.

## The lines are not sharp

Try these in order, with a small test drawing:

1. **Use a finer pen.** A line can't be thinner than the tip. For small text or sheet music use a 0.2 to
   0.3 mm fineliner; a gel pen spreads and leaves blobs where it stops.
2. **Fix the pen firmly.** If you can wiggle its tip, the lines will wiggle too. Tape the paper flat.
3. **Print larger.** Fine detail needs room.
4. **Slow down.** Lower **Draw** in Plotter settings, for example to 500 mm/min.

## Lines are joined that shouldn't be

The pen is still touching the paper as it moves to the next line. In Plotter settings, raise **Raise
(ms)**, for example from 300 to 500, so it has time to lift. If that isn't enough, clamp the pen a
little higher. If **Preview** shows the same joins, the problem is in the page, not the plotter.

## Sheet music or another scan looks shaded

Clean scans of line drawings are traced as lines. Grey, shaded or stained scans are treated as photos and
hatched. A PDF made by notation software prints much better than a scan. A page printed with an older
version of CtrlPen keeps its old conversion: print it again.

## Some text is missing

White text and characters the pen font lacks are left out, and the app says so when the page opens.

## "No room to save this page"

The browser gives CtrlPen a fixed amount of space, enough for dozens of scanned pages and many more of text. Delete
documents you no longer need in the menu beside the document's name, then print the page again. Versions up to
0.1.0-beta.6 had room for only about five scanned pages and did not say when it ran out: if a page of an older
print is missing, print it again.

## Something else

[Open an issue](https://github.com/caio-donalisio/ctrlpen/issues) with your plotter, its firmware, and
what you printed. Remove anything private from logs and files first.

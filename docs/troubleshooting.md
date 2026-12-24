# Troubleshooting

## Nothing opens after I print

Look in `%LOCALAPPDATA%\PenPrinter\helper.log`. If the print helper isn't running, sign out of Windows
and in again, or run the installer again.

## The plotter doesn't connect

- Close other programs that use it, such as Candle. Only one can hold the port.
- Use Edge or Chrome. Other browsers may not be able to reach USB serial devices.
- If the port isn't listed, try another cable: some only carry power. Cheap boards may need a CH340
  driver.

## The drawing starts in the wrong place, or hits the frame

The plotter counts from where the pen was when the job started. Put the pen on the starting corner,
press **Set corner**, and trace the outline before printing. Do it again after switching the plotter off
or moving the pen by hand. Check **Bed W** and **Bed H** in Plotter settings too.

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

## Something else

[Open an issue](https://github.com/caio-donalisio/ctrlpen/issues) with your plotter, its firmware, and
what you printed. Remove anything private from logs and files first.

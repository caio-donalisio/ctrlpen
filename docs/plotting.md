# Plotting and export

Everything on the canvas reduces to pen strokes in millimeters, and the same strokes drive the
screen, the preview, and every output - what you see is what plots. The
[machine profile](machines.md) decides how those strokes become motion; this page covers the
parts you use day to day.

## Pens and pressure

The machine profile carries a pen palette. Colors are display-only (the plotter draws with
whatever you clamp into it) - what matters is that **palette order is plot order**: the job
draws everything for the first pen, pauses so you can swap, then continues with the next. Each
element picks its pen in the inspector.

A printed page with colors shows a **Colors** section in the side panel. Choose how many pens to
use; each suggestion shows its pens. They can match the page's own colors, or come from a common set
(4-color pen, 8 or 12 markers) or from **My pens**, a list you edit. Each part of the page goes to
the closest pen, grays go to black, and tints become a looser fill of the full color. Light pens
draw first, so dark ink isn't dragged into them. The choice is kept for the next prints. Photos are
drawn with the darkest pen. Before the first line the app says which pen to start with, and it stops
for each change: put every pen in at the same height and position, or the colors will be shifted.

Pressure (0 to 1) is an element's line weight. On screen it renders as stroke width; on machines
set up for it - a spring-loaded holder with a light-touch Z configured, see
[machines](machines.md) - it plots as actual pen force, interpolated along the stroke. Some
elements modulate pressure per point (the pressure-hatch tracing method, taper), and the element's own pressure knob scales on top of that.

## Stroke order

Within each pen, a travel optimizer reorders (and, where safe, reverses) strokes to minimize
pen-up travel. Locked groups of strokes keep their drawing
order.

The reachable area is the bed intersected with what the pen can actually reach (on machines with
a pen offset the two differ); anything outside is greyed out in the editor and clipped from the
job, never silently moved.

## The fiducial

Documents made elsewhere can carry a registration point; new ones can't be placed here. A job begins by traveling there and pausing
with the pen up, so you can line the paper up against a known point before the first stroke -
essential for plotting onto pre-printed stock or adding a second layer. It is a document
property, not an element: it makes motion but no mark.

## Preview

![The preview with its timeline](images/preview.png)

Preview (the toolbar's play button) shows the exact toolpath: every stroke in plot order, travels
included, with a scrubbable timeline and a moving pen playhead. It is
the same geometry and the same ordering the machine will get, so surprises show up here, not on
paper.

## Getting it on paper

Every job counts from where the pen is when it starts. If one was cut off, the app asks for the pen to
be put back before the next. The estimated time is shown beside Print, for this
page and, for a print with several, for all of them. By machine kind (from the toolbar, G-code from its `...` menu):

- **G-code plotters** - Generate G-code downloads the job for any sender or
  printer. With a PrusaLink printer bound in the profile, Print sends it straight to the printer
  through the companion Bridge browser extension.
- **AxiDraw / EBB** - Print streams the job live over Web Serial (the app does the motion
  planning), with pause and resume that land exactly, a live playhead, and a walk home at the
  end. There is no file in between.
- **GRBL** - both: download GRBL-flavored G-code, or stream the byte-for-byte same moves live
  over Web Serial while the board's own position reports drive the progress display.

### Set the corner (GRBL without homing)

Such a plotter has no way to find out where its pen is: it only counts its own steps. Move the pen by
hand above the paper's starting corner (the black dot on the screen) and press **Set corner**. Until you disconnect, every print,
outline and Resume first brings the raised pen back there, also after one was cut off. Set it again
after moving the pen by hand, switching the plotter off, or reloading the page. An alarm or a restart
of the board also clears it. Without a set corner, a job starts from where the pen is.

### Check the paper first (GRBL)

Put the pen above the paper's starting corner and press **Trace paper outline**. The raised pen
moves slowly around the edge of the sheet and returns. If it doesn't follow the paper, straighten
the sheet, put the pen back on the corner, and trace again. When it does, press Print without moving
the pen or the paper. The outline has the size of the printed page, or A4 for other documents.

### Hold the paper with magnets (GRBL)

On a steel base, small disk magnets hold the sheet flat. **Place magnets**, in the **...** menu, shows on the page where
they can go: numbered gray disks, true to size, with a dashed ring for the space the pen holder needs.

1. Enter the **Magnet radius**, the **Gap for the pen holder** (from the pen's tip to the farthest side of its holder,
   plus a little) and how many magnets you have, up to 14.
   Adding one leaves the others where they are.
2. Put the pen above the paper's starting corner and press **Set corner**.
3. Click a disk, on the page or by its number. The raised pen goes there and waits. Mark the place, press **Send the pen
   back**, and put the magnet down once the pen is gone. Start with the farthest ones, so that none is in the pen's way
   to the next.

The magnets may be tall: the pen passes over none of them, not even raised, and neither do Stop and Resume. The places
suit all pages of the print, but only as they are now, so look again after changing one. If there are too few, use
smaller magnets or a wider margin; 15 mm is usually enough for three or four. The corner the pen starts from always stays free.

Only the pen and its holder are taken into account, not the arm that carries them: check that it clears your magnets.
Take the magnets off before **Trace paper outline**, which follows the edge, and before **Calibrate**.

### Calibrate (GRBL)

**Calibrate**, in the **...** menu, draws four tests and sets the plotter up from what you see on the
paper. Each has its own place on one A4 sheet, so lay the sheet as the window says, put the pen above its starting
corner, press **Set corner**, and leave the sheet there for all four. A bed too small for that needs a sheet for each.

1. **Speed** draws six numbered strips, each faster than the one before. Choose the highest number that
   still looks good, and the draw speed is set a little below it.
2. **Size** draws a 100 mm square twice. If the two don't lie exactly on each other, something slipped: tape
   the paper down, and check the pen holder and the belts. If they do, measure sides A and B, and sizes are
   corrected to match.
3. **Line thickness** draws pairs of lines and filled blocks. The closest pair that stays apart is the finest detail
   your pen can show, and the last solid block tells how thick its line is. The page on screen then shows
   lines that thick, and filled areas don't get lines closer than that. Do this one again for another pen.
4. **Pen lift** draws two groups of dashes with shorter and shorter waits for the pen. Dashes that lose their start need a
   longer wait after lowering, and lines dragged through the gaps a longer one after raising. Pages with many
   short lines spend much of their time on these waits. Only for pens lifted by a servo.

The result is saved in the profile with your plotter's name, for this page and new prints. Pages that were already open
keep their settings. You can change it all in **Plotter settings**, under **Draw**, **Size along W / H** (100% is
no correction), **Line**, and **Raise** and **Lower**. Nothing is changed in the plotter itself.

### Go on after a stop (GRBL)

If a plot is stopped, or the page is reloaded or loses the plotter, **Resume** appears beside Print
for that document. Leave the sheet where it is. After Stop, the pen is already on its corner. If the
print was cut off in another way, put the pen back exactly on the corner and press **Set corner** first. Then
press Resume: it draws the last few millimetres again and goes on. You can change speed or pen
heights first, but not the drawing. If the last lines
came out wrong, choose an earlier point yourself: open **Preview**, drag the slider to the last good line, and
press **Resume from here**. To give the print up instead, press the **X** beside Resume; Print then
starts from the beginning.

Machine-specific behavior - homing, pen actuation, pausing semantics - is covered in
[machines](machines.md).

## Vector and raster export

Export (in the document menu) renders what would plot:

- **SVG** - vector, real millimeters, grouped for editing elsewhere: one group per element in
  document order (named as in the Elements tree), each carrying its pen's color and name (an
  element that draws with several pens gets a group per pen inside). Where an element has a natural
  split, it gets one sub-group per part: outline and fill for hatch-filled shapes and text, one per
  tone band for tonal hatching, one per iso level for contour maps.
- **PDF** - vector, one page at exactly the bed size.
- **PNG** - transparent raster at a resolution you choose.

Print, in the document menu, prints the page at true physical scale - a paper proof you can lay on the
bed before committing ink.

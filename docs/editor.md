# The editor

![The editor with a printed page](images/editor.png)

The canvas is the machine's bed at true scale: one canvas unit is one millimeter, and the page
outline is exactly the plottable area of the selected [machine profile](machines.md). What you
compose is what plots - the same geometry drives the screen, the preview, and the output.

## Documents

Documents autosave continuously to your browser (the dot next to the document icon fades once a
change is saved). The document menu in the toolbar holds the document commands: create, rename,
duplicate, delete, switch between recent documents, and save/open as a [`.kgz` file](file-format.md)
for backup or moving between machines. Several tabs can hold different documents of the same
library; edits sync across tabs.

Undo covers everything - geometry, params, machine settings - and the history
survives a page reload.

## Tools

The toolbar has four: **Select**, **Text** (then click the page), **Crop**, and **Import** for an
image, SVG, or DXF file. To draw something new, use a drawing program and print or import it.

## Pages

A print with several pages opens at the first. The arrows in the toolbar go to the previous and next
one; each has its own elements. They are locked while plotting.

To draw several pages on one sheet, press the layers button beside the arrows. Every page then appears
in the element list as its own group ("Page 1", "Page 2"...), and the arrows are switched off. Hide the
pages you don't want on the sheet, or crop and edit any part. The other pages come as copies: their own
documents don't change. Press the button again to go back to one page at a time, which drops the copies.
Pages drawn this way are skipped when the plot goes on to the next sheet.

## Cropping

Choose **Crop** and drag a rectangle around what to keep. It crops what is selected, or the whole
page when nothing is. The rest is only hidden: select the crop and choose **Remove crop** to get it
back.

## Selecting and arranging

Click selects, drag on empty canvas rubber-bands, `Shift`-click adds and removes,
and Select all is in the `...` menu. The selection handles resize and rotate; the inspector's Transform
section gives exact numbers, plus flip and alignment for multiple elements. Right-click
for copy, cut, and paste, which work across documents, tabs, and windows.

Elements snap to the grid while moving and resizing (hold `Alt` to bypass); the grid toggle and
spacing live in the status bar. Stroke order on paper is the optimizer's business, not a visual
stacking order - see [plotting](plotting.md#stroke-order).

The button beside the zoom, also in the `...` menu, turns the view a quarter to the left, so a page that
was turned to fit the plotter can be read upright. Only the screen changes: the print, the positions in
the status bar and the plotter's corner (the black dot) stay the same.

The elements panel lists everything in the document: click to select, and each row has hide,
properties, and delete. The filter box narrows long documents by name or type.

## The inspector

The pencil beside an element (or a double-click on its name) opens its **Properties**, where every
change shows on the page at once. Drag it by its title bar if it covers something.
**Restore default** puts the element back as it was when it first appeared, position and title included. It has the title, the pen, pressure (line
weight), dash pattern, the [effect stack](effects.md), and the exact transform; below that come
the selected type's own controls - text and font settings, tracing method, and
so on, covered per type in [elements](elements.md). With several elements selected the panel offers
alignment, boolean operations, and combine/weld - see [paths](elements.md#shapes-and-paths).

The **Page fill options** button changes every filled area of the page at once - pattern, darkness, angle, outline -
and is remembered for the next prints. Dark areas stay denser than light ones. To change a single
area, use the Fill section in its properties; page fill options then leave it alone. Photos have their own drawing methods, shown when one
is selected.

Number fields have small up and down buttons: click for one step, hold to keep going. The arrow keys do the
same while typing.

Above the selection sit the plotter's profile, its connection and automatic plotting. The
**Plotter settings** button, at the bottom, opens the rest of the machine profile
([machines](machines.md)). Changes there take effect with Apply or OK.

## Editing paths

Any path (and any shape after a boolean) is node-editable in place: with the element selected,
click a node to grab it, drag midpoints to insert nodes, right-click removes, double-click toggles
corner/smooth, and `Alt`-dragging a handle breaks its symmetry. Right-click
a node for the rest. Editing an element that has effects shows the pre-effect source as a ghost outline,
so you always manipulate the real geometry.

A lone selected path shows its control points; click the path body again to switch to the
whole-path bounding box, so you can resize or rotate it as a unit, and click once more to return
to the control points. Dragging the body just moves the path and never switches modes.

## The ... menu

The `...` button at the right end of the toolbar holds Generate G-code, fit to view, select all, and
**Paper and background**, which sets the colors of the paper and of what lies behind it. They only
change the screen, for example to see how a page looks on colored paper.

## On a phone

The same app adapts below tablet width: the inspector becomes a drawer (toggle it from the
toolbar, or double-tap any element), the document menu collapses to a single button with rename
inside. Live plotting over USB works wherever the browser
offers Web Serial.

Touch stands in for the mouse and keyboard like this:

- Long-press an element or the empty page for the context menu - duplicate, copy, cut, paste,
  delete, flip, group, pen assignment. Right-click does the same with a mouse.
- Two fingers pan; pinch zooms.
- Editing a path: tap a node to select it, drag to move it, double-tap to switch it between
  corner and smooth, and tap a segment midpoint to insert a node. Long-press a node or a midpoint
  for the same actions as a menu (insert, make smooth or corner, delete, transform the whole
  path) - right-click does the same on desktop.

Modifier-key gestures (Shift to constrain a shape or rotation, Alt to bypass snapping or break a
handle, Shift-click to extend a selection) have no touch equivalent yet; turn off the grid in the
status bar to move freely, and drag a marquee to select several elements.

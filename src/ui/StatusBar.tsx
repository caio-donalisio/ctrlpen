// Status bar under the canvas: live cursor position and zoom, in MACHINE coordinates so the
// readout's origin follows the profile's `origin` setting (e.g. bottom-left → Y measured from
// the bottom). Pen = the pen's machine position; Nozzle = pen − offset = the literal commanded
// G-code, shown only when the pen is offset from the nozzle in X/Y.
// While a plot runs, its progress takes the place of the readouts, in the same row.
import { useCursor, useViewport } from '../store/viewport'
import { useDoc } from '../store/document'
import { useSnap } from '../store/snap'
import { usePlotSession } from '../store/plotSession'
import { usePreview } from '../store/preview'
import { useViewTurn } from '../store/viewTurn'
import { TurnView } from './icons'
import { PlotHUD } from './PlotHUD'
import { IconButton } from './primitives'
import { SpinButtons } from './SpinButtons'
import { stepped } from './spin'
import { toMachine } from '../core/pipeline/toMachine'
import { penOffsetOf } from '../core/types'

const fmt = (v: number) => v.toFixed(1)

export function StatusBar() {
  const plotting = usePlotSession((s) => s.phase !== 'idle')
  // A preview has its own bar, with the pen's position.
  const previewing = usePreview((s) => s.active && !s.driven)
  if (previewing && !plotting) return null
  return (
    // Fixed height: starting a plot must not resize the page above.
    <div data-ui="statusbar" className="flex h-10 min-w-0 shrink-0 items-center gap-3 border-t border-border bg-surface px-3 text-xs text-muted">
      {plotting ? (
        <PlotHUD />
      ) : (
        <>
          <CursorPosition />
          <span className="flex-1" />
        </>
      )}
      <SnapControl />
      <TurnButton />
      <ZoomLevel />
    </div>
  )
}

function CursorPosition() {
  const x = useCursor((s) => s.x)
  const y = useCursor((s) => s.y)
  const inside = useCursor((s) => s.inside)
  const profile = useDoc((s) => s.profile)
  const offset = penOffsetOf(profile)

  const hasOffset = offset.x !== 0 || offset.y !== 0
  const pen = toMachine({ x, y }, profile) // page → machine (origin-aware)
  const coords = (cx: number, cy: number) =>
    inside ? `X ${fmt(cx)}  Y ${fmt(cy)} mm` : 'X —  Y —'

  return (
    <>
      <span>
        <strong className="mr-1.5 font-semibold text-text">Pen</strong>
        <span className="font-mono tabular-nums">{coords(pen.x, pen.y)}</span>
      </span>
      {hasOffset && (
        <>
          <span className="h-3.5 w-px bg-border" aria-hidden />
          <span>
            <strong className="mr-1.5 font-semibold text-text">Nozzle</strong>
            <span className="font-mono tabular-nums">
              {coords(pen.x - offset.x, pen.y - offset.y)}
            </span>
          </span>
        </>
      )}
    </>
  )
}

function TurnButton() {
  const turnLeft = useViewTurn((s) => s.turnLeft)
  return (
    <IconButton onClick={turnLeft} aria-label="Turn the view" title="Turn the view a quarter to the left. The print stays the same">
      <TurnView />
    </IconButton>
  )
}

function ZoomLevel() {
  const scale = useViewport((s) => s.scale)
  const fit = useViewport((s) => s.fit)
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap" title="Zoom level" aria-label="Zoom level">
      <Magnifier />
      <span className="font-mono tabular-nums">{Math.round((scale / fit) * 100)}%</span>
    </span>
  )
}

/** Drawn pixel by pixel, like the icons of the time. */
function Magnifier() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" shapeRendering="crispEdges" aria-hidden>
      <path d="M4 2h4v1h1v1h1v4h-1v1h-1v1h-4v-1h-1v-1h-1v-4h1v-1h1z" fill="#000" />
      <path d="M4 3h4v1h1v4h-1v1h-4v-1h-1v-4h1z" fill="#c8f4ff" />
      <path d="M4 4h2v1h-1v1h-1z" fill="#fff" />
      <path d="M9 9h2v1h1v1h1v1h1v2h-2v-1h-1v-1h-1v-1h-1z" fill="#000" />
      <path d="M10 10h1v1h1v1h1v1h-1v-1h-1v-1h-1z" fill="#ffe000" />
    </svg>
  )
}

function SnapControl() {
  const grid = useSnap((s) => s.grid)
  const gridSize = useSnap((s) => s.gridSize)
  const s = useSnap.getState()
  return (
    <span className="flex items-center gap-2 max-sm:hidden" title="Snap to grid — hold Alt to bypass">
      <label className="flex items-center gap-1">
        <input type="checkbox" className="h-3.5 w-3.5" checked={grid} onChange={(e) => s.setGrid(e.target.checked)} />
        Grid
      </label>
      <span className="flex items-center">
      <input
        type="number"
        value={gridSize}
        min={0.5}
        step={0.5}
        onChange={(e) => s.setGridSize(parseFloat(e.target.value) || 1)}
        className="w-12 rounded border border-border bg-surface px-1 py-0.5 text-xs tabular-nums"
        title="Grid size (mm)"
        aria-label="Grid size in millimetres"
      />
      <SpinButtons label="grid size" onStep={(dir) => s.setGridSize(stepped(gridSize, dir, 0.5, 0.5))} />
      </span>
    </span>
  )
}
